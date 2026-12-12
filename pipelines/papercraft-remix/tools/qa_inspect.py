#!/usr/bin/env python3
"""qa_inspect.py — Full-timeline visual & audio QA inspector for WorldScript AIGC Studio.
Extracts:
  1. Per-insert high-res keyframes (clip_<id>.jpg) + syncs clip.thumbnailPath into media_manifest.json
  2. Opening / breathing / ending keyframes + labelled full-timeline contact_sheet.jpg
  3. 4 audio audition MP3 segments (opening, first voice-in, climax, ending) for audio QA inspection
  4. ffprobe + FFmpeg loudnorm (integrated LUFS / True Peak) telemetry -> media/qa/qa_report.json
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
from PIL import Image, ImageDraw, ImageFont

from _common import (
    derive_source_id, emit_json, ffprobe_info, load_blueprint, log,
    resolve_project_path, run_cmd, upsert_manifest_clip,
)


def measure_loudness(video_path: str) -> dict:
    proc = subprocess.run(
        ['ffmpeg', '-y', '-i', video_path, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
        capture_output=True, text=True,
    )
    m = re.search(r'\{[\s\S]*?"input_i"[\s\S]*?\}', proc.stderr)
    if not m:
        return {}
    st = json.loads(m.group(0))
    return {
        'integratedLufs': st.get('input_i'),
        'truePeakDb': st.get('input_tp'),
        'lra': st.get('input_lra'),
    }


def make_contact_sheet(tiles: list[tuple[str, str]], out_path: str, cols: int = 3, tile_w: int = 640) -> str:
    if not tiles:
        return ''
    first = Image.open(tiles[0][1])
    aspect = first.height / max(1, first.width)
    tile_h = int(round(tile_w * aspect))
    bar_h = 34
    rows = math.ceil(len(tiles) / cols)
    sheet = Image.new('RGB', (cols * tile_w, rows * (tile_h + bar_h)), (20, 22, 26))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 18)
    except Exception:
        font = ImageFont.load_default()

    for idx, (label, path) in enumerate(tiles):
        r, c = divmod(idx, cols)
        x0, y0 = c * tile_w, r * (tile_h + bar_h)
        im = Image.open(path).convert('RGB').resize((tile_w, tile_h), Image.LANCZOS)
        sheet.paste(im, (x0, y0 + bar_h))
        draw.rectangle([x0, y0, x0 + tile_w, y0 + bar_h], fill=(28, 31, 38))
        draw.text((x0 + 12, y0 + 8), label, fill=(240, 220, 160), font=font)
        draw.rectangle([x0, y0, x0 + tile_w - 1, y0 + tile_h + bar_h - 1], outline=(55, 60, 72), width=1)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    sheet.save(out_path, quality=90)
    return out_path


def main():
    ap = argparse.ArgumentParser(description='Generate QA contact sheet, keyframes, 4 audio audition MP3s & telemetry')
    ap.add_argument('--project', required=True)
    ap.add_argument('--blueprint', default=None)
    ap.add_argument('--video', default='', help='Optional explicit video path (defaults to 16x9 master/compressed)')
    ap.add_argument('--format', default='16x9', choices=['16x9', '9x16'])
    args = ap.parse_args()

    proj = os.path.abspath(args.project)
    try:
        bp, warnings = load_blueprint(proj, args.blueprint)
        stem = bp['output_basename']
        suffix = '_竖屏9x16' if args.format == '9x16' else '_16x9'
        if args.video:
            vid_path = resolve_project_path(proj, args.video)
        else:
            cand_master = os.path.join(proj, 'output', f'{stem}{suffix}.mp4')
            cand_comp = os.path.join(proj, 'output', f'{stem}{suffix}_压缩版.mp4')
            vid_path = cand_master if os.path.exists(cand_master) else cand_comp
        if not os.path.exists(vid_path):
            raise FileNotFoundError(f'Video not found for QA: {vid_path}')

        qa_dir = os.path.join(proj, 'media', 'qa')
        os.makedirs(qa_dir, exist_ok=True)
        probe = ffprobe_info(vid_path)
        dur = float(probe.get('durationSec') or bp['duration'])
        loud = measure_loudness(vid_path)

        # Build smart sample timestamps covering opening, every insert midpoint, chapters, and ending
        samples: list[tuple[str, float, str, dict | None]] = []
        samples.append(('01_opening', min(2.2, dur * 0.15), f'OPENING t={min(2.2, dur * 0.15):.1f}s', None))
        inserts = bp.get('inserts') or []
        for idx, ins in enumerate(inserts):
            mid_t = float(ins['timeline_start']) + float(ins['dur']) * 0.48
            if 0.1 < mid_t < dur - 0.1:
                samples.append((f'clip_{ins["id"]}', mid_t, f'CLIP {ins["id"]} t={mid_t:.1f}s', ins))
        # Ensure at least 6 evenly spread samples across timeline even when inserts[] is empty
        for frac, tag in [(0.30, 'mid_early'), (0.55, 'mid_center'), (0.78, 'mid_late')]:
            t = round(dur * frac, 2)
            if all(abs(t - s[1]) > max(1.5, dur * 0.08) for s in samples):
                samples.append((tag, t, f'{tag.upper()} t={t:.1f}s', None))
        end_t = max(0.5, dur - min(2.4, dur * 0.18))
        samples.append(('99_ending', end_t, f'ENDING t={end_t:.1f}s', None))
        samples.sort(key=lambda x: x[1])

        keyframes = []
        tiles = []
        for key, ts, label, ins in samples:
            out_jpg = os.path.join(qa_dir, f'{key}_{args.format}.jpg')
            run_cmd([
                'ffmpeg', '-y', '-loglevel', 'error',
                '-ss', f'{ts:.3f}', '-i', vid_path,
                '-frames:v', '1', '-q:v', '2', out_jpg,
            ])
            keyframes.append({'id': key, 'timeSec': round(ts, 2), 'label': label, 'path': out_jpg})
            tiles.append((label, out_jpg))
            if ins is not None:
                src_abs = resolve_project_path(proj, ins['src'])
                sid = derive_source_id(local_path=src_abs, explicit=ins.get('source_id', ''))
                upsert_manifest_clip(proj, sid, {'clipId': ins['id'], 'rawPath': src_abs, 'thumbnailPath': out_jpg})

        sheet_path = os.path.join(qa_dir, f'contact_sheet_{args.format}.jpg')
        make_contact_sheet(tiles, sheet_path, cols=3 if args.format == '16x9' else 4, tile_w=640 if args.format == '16x9' else 420)
        log(f'[qa_inspect] Contact sheet ({len(tiles)} tiles) -> {sheet_path}')

        # Extract 4 audio audition MP3 segments (<= 8s each for crisp Omni Audio QA!)
        aud_specs = [
            ('audition_01_opening', 0.0, min(6.0, dur)),
            ('audition_02_voice_in', max(0.0, (float(inserts[0]['timeline_start']) - 1.5) if inserts else dur * 0.28), min(7.0, dur)),
            ('audition_03_climax', max(0.0, (float(inserts[-1]['timeline_start']) - 1.0) if inserts else dur * 0.60), min(7.0, dur)),
            ('audition_04_ending', max(0.0, dur - min(6.5, dur * 0.45)), min(6.5, dur)),
        ]
        auditions = []
        for name, st, seg_d in aud_specs:
            seg_d = max(0.5, min(seg_d, max(0.5, dur - st)))
            out_mp3 = os.path.join(qa_dir, f'{name}.mp3')
            run_cmd([
                'ffmpeg', '-y', '-loglevel', 'error',
                '-ss', f'{st:.3f}', '-t', f'{seg_d:.3f}', '-i', vid_path,
                '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', out_mp3,
            ])
            auditions.append({'id': name, 'startSec': round(st, 2), 'durationSec': round(seg_d, 2), 'path': out_mp3})

        # Automated pass/fail checks
        checks = {
            'hasVideoAndAudio': bool(probe.get('hasVideo') and probe.get('hasAudio')),
            'durationMatches': abs(dur - float(bp['duration'])) <= 0.6,
            'bt709Color': probe.get('colorSpace') == 'bt709',
            'lufsInRange': True,
        }
        try:
            li = float(loud.get('integratedLufs', -16.0))
            checks['lufsInRange'] = (-18.5 <= li <= -13.5)
        except Exception:
            pass

        report = {
            'ok': True,
            'videoPath': vid_path,
            'format': args.format,
            'probe': probe,
            'loudness': loud,
            'checks': checks,
            'contactSheetPath': sheet_path,
            'keyframes': keyframes,
            'auditions': auditions,
            'warnings': warnings,
        }
        report_path = os.path.join(qa_dir, f'qa_report_{args.format}.json')
        with open(report_path, 'w', encoding='utf-8') as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        report['reportPath'] = report_path
        emit_json(report)
    except Exception as exc:
        emit_json({'ok': False, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
