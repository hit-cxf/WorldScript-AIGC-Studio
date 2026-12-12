#!/usr/bin/env python3
"""media_scout.py — Fast, low-cost media scouting & inspection CLI for WorldScript AIGC Studio:
  - search   : YouTube / Bilibili metadata search via yt-dlp (zero downloads)
  - inspect  : Fetch metadata, chapters, AND timestamped subtitle transcripts (--subs) so LLMs lock exact quotes in seconds!
  - download : Targeted section download (--section "04:10-06:30") or --audio-only (auto 48kHz WAV + silence analysis!)
               Automatically stacks multiple sections from the same URL under ONE sourceId in media_manifest.json!
  - silence  : Measure leading firstSoundSec & trailing lastSoundSec on any WAV/MP3/MP4
  - grid     : Extract raw frames overlaid with 100px cyan pixel-coordinate grid for first-try watermark-free crop/delogo!
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import glob
import json
import math
import os
import re
import subprocess
import sys
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from _common import (
    derive_source_id, emit_json, ffprobe_info, load_manifest, log,
    resolve_project_path, run_cmd, save_manifest, upsert_manifest_clip,
    upsert_manifest_source, utc_now,
)


def detect_platform(url: str) -> str:
    u = (url or '').lower()
    if 'youtube.com' in u or 'youtu.be' in u:
        return 'youtube'
    if 'bilibili.com' in u or 'b23.tv' in u:
        return 'bilibili'
    return 'web' if u.startswith('http') else 'local'


def parse_timestamp_to_sec(ts: str) -> float:
    ts = ts.strip().replace(',', '.')
    parts = ts.split(':')
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
    if len(parts) == 2:
        return int(parts[0]) * 60 + float(parts[1])
    return float(parts[0])


def parse_section_range(section: str) -> tuple[float, float]:
    s = section.strip().lstrip('*')
    if '-' not in s:
        raise ValueError(f'Invalid --section "{section}"; expected "MM:SS-MM:SS" or "start-end"')
    a, b = s.split('-', 1)
    return parse_timestamp_to_sec(a), parse_timestamp_to_sec(b)


def parse_vtt_or_srt(path: str, max_cues: int = 240) -> list[dict]:
    """Parse VTT/SRT subtitles into deduplicated timestamped speech cues."""
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        text = f.read()
    blocks = re.split(r'\n\s*\n', text)
    cues = []
    ts_re = re.compile(r'(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})')
    last_clean = ''
    for blk in blocks:
        lines = [ln.strip() for ln in blk.splitlines() if ln.strip()]
        ts_idx = next((i for i, ln in enumerate(lines) if '-->' in ln), -1)
        if ts_idx < 0:
            continue
        m = ts_re.search(lines[ts_idx])
        if not m:
            continue
        start = round(parse_timestamp_to_sec(m.group(1)), 2)
        end = round(parse_timestamp_to_sec(m.group(2)), 2)
        body = ' '.join(lines[ts_idx + 1:])
        body = re.sub(r'<[^>]+>', '', body)
        body = re.sub(r'\s+', ' ', body).strip()
        if not body or body == last_clean:
            continue
        # Handle YouTube rolling auto-caption overlap
        if cues and last_clean and body.startswith(last_clean) and (start - cues[-1]['startSec']) < 3.0:
            cues[-1]['text'] = body
            cues[-1]['endSec'] = end
        else:
            cues.append({'startSec': start, 'endSec': end, 'text': body})
        last_clean = body
    if len(cues) > max_cues:
        step = max(1, len(cues) // max_cues)
        cues = cues[::step][:max_cues]
    return cues


def measure_audio_silence(file_path: str, threshold_db: float = -40.0) -> dict:
    """Measure exact firstSoundSec & lastSoundSec via 20ms RMS window on 16kHz mono PCM."""
    tmp_wav = file_path + '._silence_probe.wav'
    try:
        run_cmd([
            'ffmpeg', '-y', '-loglevel', 'error', '-i', file_path,
            '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', tmp_wav,
        ])
        with wave.open(tmp_wav, 'rb') as wf:
            sr = wf.getframerate()
            n = wf.getnframes()
            samples = np.frombuffer(wf.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)

    dur = len(samples) / float(sr) if sr else 0.0
    win = max(1, int(sr * 0.02))  # 20ms windows
    n_win = len(samples) // win
    if n_win == 0:
        return {'durationSec': round(dur, 3), 'firstSoundSec': 0.0, 'lastSoundSec': round(dur, 3), 'peakDb': -96.0}

    trimmed = samples[:n_win * win].reshape(n_win, win)
    rms = np.sqrt(np.mean(trimmed * trimmed, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms)
    peak_db = float(20.0 * np.log10(np.max(np.abs(samples)) + 1e-12))
    active = np.where(db > threshold_db)[0]
    if len(active) == 0:
        first_s, last_s = 0.0, dur
    else:
        first_s = max(0.0, active[0] * 0.02)
        last_s = min(dur, (active[-1] + 1) * 0.02)
    return {
        'durationSec': round(dur, 3),
        'firstSoundSec': round(float(first_s), 2),
        'lastSoundSec': round(float(last_s), 2),
        'leadingSilenceSec': round(float(first_s), 2),
        'trailingSilenceSec': round(max(0.0, dur - float(last_s)), 2),
        'peakDb': round(peak_db, 1),
        'recommendedStartSec': round(float(first_s), 2),
    }


def extract_thumbnail(video_path: str, thumb_path: str, at_sec: float = 1.5) -> str:
    os.makedirs(os.path.dirname(thumb_path), exist_ok=True)
    proc = run_cmd([
        'ffmpeg', '-y', '-loglevel', 'error',
        '-ss', f'{max(0.0, at_sec):.2f}', '-i', video_path,
        '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', thumb_path,
    ], check=False)
    if proc.returncode != 0:
        run_cmd([
            'ffmpeg', '-y', '-loglevel', 'error', '-i', video_path,
            '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', thumb_path,
        ], check=False)
    return thumb_path if os.path.exists(thumb_path) else ''


def cmd_search(args):
    prefix = 'bilisearch' if args.platform == 'bilibili' else 'ytsearch'
    query_arg = f'{prefix}{args.limit}:{args.query}'
    log(f'[media_scout] Searching {args.platform}: {args.query} (limit={args.limit}) ...')
    proc = run_cmd([
        'yt-dlp', '--dump-single-json', '--flat-playlist', '--no-warnings', query_arg,
    ])
    data = json.loads(proc.stdout)
    entries = data.get('entries') or []
    results = []
    for e in entries:
        url = e.get('webpage_url') or e.get('url') or ''
        if url and not url.startswith('http') and args.platform == 'youtube':
            url = f'https://www.youtube.com/watch?v={url}'
        results.append({
            'sourceId': derive_source_id(url=url),
            'title': e.get('title') or '',
            'url': url,
            'platform': args.platform,
            'durationSec': float(e.get('duration') or 0),
            'channel': e.get('channel') or e.get('uploader') or '',
            'viewCount': e.get('view_count'),
            'thumbnail': e.get('thumbnail') or (e.get('thumbnails', [{}])[-1].get('url') if e.get('thumbnails') else ''),
        })
    emit_json({'ok': True, 'action': 'search', 'query': args.query, 'platform': args.platform, 'results': results})


def cmd_inspect(args):
    proj = os.path.abspath(args.project)
    log(f'[media_scout] Inspecting URL: {args.url} (subs={args.subs}) ...')
    proc = run_cmd(['yt-dlp', '--dump-single-json', '--skip-download', '--no-warnings', args.url])
    meta = json.loads(proc.stdout)
    url = meta.get('webpage_url') or args.url
    sid = derive_source_id(url=url)
    chapters = [
        {'title': c.get('title', ''), 'startSec': round(float(c.get('start_time') or 0), 2), 'endSec': round(float(c.get('end_time') or 0), 2)}
        for c in (meta.get('chapters') or [])
    ]
    sub_langs = sorted(set(list((meta.get('subtitles') or {}).keys()) + list((meta.get('automatic_captions') or {}).keys())))

    transcript_cues = []
    transcript_file = ''
    if args.subs:
        sub_dir = os.path.join(proj, 'media', 'raw', '_subs')
        os.makedirs(sub_dir, exist_ok=True)
        out_tmpl = os.path.join(sub_dir, f'{sid}.%(ext)s')
        run_cmd([
            'yt-dlp', '--skip-download', '--no-warnings',
            '--write-subs', '--write-auto-subs',
            '--sub-langs', args.sub_langs,
            '--sub-format', 'vtt/srt/best',
            '-o', out_tmpl, url,
        ], check=False)
        candidates = sorted(glob.glob(os.path.join(sub_dir, f'{sid}*.vtt')) + glob.glob(os.path.join(sub_dir, f'{sid}*.srt')))
        if candidates:
            # Prefer manual zh-Hans/zh-CN over auto if multiple exist
            best = candidates[0]
            for c in candidates:
                if any(k in os.path.basename(c).lower() for k in ('zh-hans', 'zh-cn', 'zh')):
                    best = c
                    break
            transcript_cues = parse_vtt_or_srt(best, max_cues=args.max_subs)
            transcript_file = os.path.join(sub_dir, f'{sid}_transcript.txt')
            with open(transcript_file, 'w', encoding='utf-8') as tf:
                for cue in transcript_cues:
                    tf.write(f"[{cue['startSec']:07.2f} - {cue['endSec']:07.2f}] {cue['text']}\n")
            log(f'[media_scout] Extracted {len(transcript_cues)} transcript cues -> {transcript_file}')

    emit_json({
        'ok': True,
        'action': 'inspect',
        'sourceId': sid,
        'title': meta.get('title') or '',
        'url': url,
        'platform': detect_platform(url),
        'durationSec': float(meta.get('duration') or 0),
        'channel': meta.get('channel') or meta.get('uploader') or '',
        'chapters': chapters,
        'availableSubtitleLangs': sub_langs[:20],
        'transcriptFile': transcript_file,
        'transcriptCount': len(transcript_cues),
        'transcript': transcript_cues,
    })


def cmd_download(args):
    proj = os.path.abspath(args.project)
    raw_dir = os.path.join(proj, 'media', 'raw')
    os.makedirs(raw_dir, exist_ok=True)

    # Probe remote metadata first so title/sourceId/duration are accurate!
    meta_title, meta_dur, canonical_url = args.name, 0.0, args.url
    try:
        m_proc = run_cmd(['yt-dlp', '--dump-single-json', '--skip-download', '--no-warnings', args.url], check=False)
        if m_proc.returncode == 0 and m_proc.stdout.strip():
            meta = json.loads(m_proc.stdout)
            meta_title = meta.get('title') or args.name
            meta_dur = float(meta.get('duration') or 0.0)
            canonical_url = meta.get('webpage_url') or args.url
    except Exception:
        pass

    sid = derive_source_id(url=canonical_url, explicit=args.source_id)
    platform = detect_platform(canonical_url)

    if args.audio_only:
        out_wav = os.path.join(raw_dir, f'{args.name}.wav')
        tmp_base = os.path.join(raw_dir, f'_dl_{args.name}.%(ext)s')
        audio_fmt = 'bestaudio[protocol^=m3u8]/bestaudio[ext=m4a]/bestaudio/best'
        cmd = [
            'yt-dlp', '--no-warnings', '--force-overwrites',
            '--retries', '3', '--socket-timeout', '15',
            '-f', audio_fmt,
            '-o', tmp_base,
        ]
        if args.section:
            cmd += ['--download-sections', f'*{args.section.lstrip("*")}']
        cmd.append(canonical_url)
        log(f'[media_scout] Downloading audio -> {out_wav} ...')
        run_cmd(cmd)
        dl_files = sorted(glob.glob(os.path.join(raw_dir, f'_dl_{args.name}.*')))
        if not dl_files:
            raise RuntimeError('yt-dlp audio download produced no output file')
        run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', dl_files[0], '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', out_wav])
        for f in dl_files:
            try:
                os.remove(f)
            except OSError:
                pass
        sil = measure_audio_silence(out_wav)
        info = ffprobe_info(out_wav)
        upsert_manifest_source(proj, {
            'sourceId': sid,
            'title': meta_title,
            'platform': platform,
            'url': canonical_url,
            'localPath': out_wav,
            'durationSec': info.get('durationSec') or meta_dur,
            'type': 'audio',
            'audioStats': {'firstSoundSec': sil['firstSoundSec'], 'lastSoundSec': sil['lastSoundSec']},
        })
        emit_json({
            'ok': True,
            'action': 'download',
            'type': 'audio',
            'sourceId': sid,
            'title': meta_title,
            'url': canonical_url,
            'localPath': out_wav,
            'probe': info,
            'audioStats': sil,
        })
        return

    # Video download (targeted section via fast HLS stream OR full video via H.264)
    out_mp4 = os.path.join(raw_dir, f'{args.name}.mp4')
    if os.path.exists(out_mp4):
        try:
            os.remove(out_mp4)
        except OSError:
            pass
    if args.section:
        vid_fmt = (
            'bestvideo[height<=1080][protocol^=m3u8]+bestaudio[protocol^=m3u8]/'
            'bestvideo[height<=1080][vcodec^=avc1]+bestaudio[ext=m4a]/'
            'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/'
            'best[height<=1080]/best'
        )
    else:
        vid_fmt = (
            'bestvideo[height<=1080][vcodec^=avc1]+bestaudio[ext=m4a]/'
            'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/'
            'best[height<=1080]/best'
        )
    cmd = [
        'yt-dlp', '--no-warnings', '--force-overwrites',
        '--retries', '3', '--socket-timeout', '15',
        '-f', vid_fmt,
        '--merge-output-format', 'mp4',
        '-o', out_mp4,
    ]
    sec_start, sec_end = 0.0, 0.0
    if args.section:
        sec_start, sec_end = parse_section_range(args.section)
        cmd += ['--download-sections', f'*{args.section.lstrip("*")}']
    cmd.append(canonical_url)
    log(f'[media_scout] Downloading video -> {out_mp4} (section={args.section or "full"}) ...')
    run_cmd(cmd)

    info = ffprobe_info(out_mp4)
    thumb = extract_thumbnail(out_mp4, os.path.join(raw_dir, f'{args.name}_thumb.jpg'), at_sec=min(2.0, max(0.2, info.get('durationSec', 2.0) * 0.2)))

    upsert_manifest_source(proj, {
        'sourceId': sid,
        'title': meta_title,
        'platform': platform,
        'url': canonical_url,
        'localPath': out_mp4,
        'thumbnailPath': thumb,
        'durationSec': meta_dur or info.get('durationSec') or 0.0,
        'type': 'video',
    })
    if args.section:
        upsert_manifest_clip(proj, sid, {
            'clipId': args.clip_id or args.name,
            'label': args.label or f'{args.name} ({args.section})',
            'startSec': round(sec_start, 2),
            'endSec': round(sec_end, 2),
            'status': 'downloaded',
            'filePath': out_mp4,
            'rawPath': out_mp4,
            'thumbnailPath': thumb,
        })

    emit_json({
        'ok': True,
        'action': 'download',
        'type': 'video',
        'sourceId': sid,
        'title': meta_title,
        'url': canonical_url,
        'section': args.section or 'full',
        'localPath': out_mp4,
        'thumbnailPath': thumb,
        'probe': info,
    })


def cmd_silence(args):
    proj = os.path.abspath(args.project)
    fpath = resolve_project_path(proj, args.file)
    if not os.path.exists(fpath):
        raise FileNotFoundError(f'Audio/video file not found: {fpath}')
    log(f'[media_scout] Scanning audio silence on {fpath} ...')
    sil = measure_audio_silence(fpath, threshold_db=args.noise_db)
    # Sync audioStats into manifest if matching source exists
    manifest = load_manifest(proj)
    updated = False
    for s in manifest['sources']:
        if s.get('localPath') == fpath:
            s['audioStats'] = {'firstSoundSec': sil['firstSoundSec'], 'lastSoundSec': sil['lastSoundSec']}
            updated = True
    if updated:
        save_manifest(proj, manifest)
    emit_json({'ok': True, 'action': 'silence', 'file': fpath, **sil})


def draw_coord_grid(img_path: str, out_path: str, step: int = 100) -> dict:
    im = Image.open(img_path).convert('RGBA')
    W, H = im.size
    overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    try:
        font = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 18)
    except Exception:
        font = ImageFont.load_default()

    for x in range(0, W, step):
        col = (0, 235, 255, 165) if (x % 200 == 0) else (0, 220, 240, 105)
        d.line([(x, 0), (x, H)], fill=col, width=2 if (x % 200 == 0) else 1)
        d.rectangle([x + 2, 4, x + 52, 26], fill=(0, 0, 0, 170))
        d.text((x + 5, 6), str(x), fill=(255, 240, 80, 255), font=font)
        d.rectangle([x + 2, H - 28, x + 52, H - 6], fill=(0, 0, 0, 170))
        d.text((x + 5, H - 26), str(x), fill=(255, 240, 80, 255), font=font)

    for y in range(0, H, step):
        col = (0, 235, 255, 165) if (y % 200 == 0) else (0, 220, 240, 105)
        d.line([(0, y), (W, y)], fill=col, width=2 if (y % 200 == 0) else 1)
        d.rectangle([4, y + 2, 54, y + 24], fill=(0, 0, 0, 170))
        d.text((7, y + 4), str(y), fill=(255, 240, 80, 255), font=font)
        d.rectangle([W - 56, y + 2, W - 4, y + 24], fill=(0, 0, 0, 170))
        d.text((W - 52, y + 4), str(y), fill=(255, 240, 80, 255), font=font)

    # Resolution watermark tag top-center
    tag = f'{W}x{H}  grid={step}px'
    d.rectangle([W // 2 - 110, 4, W // 2 + 110, 30], fill=(0, 0, 0, 190))
    d.text((W // 2 - 96, 7), tag, fill=(100, 255, 210, 255), font=font)

    out = Image.alpha_composite(im, overlay).convert('RGB')
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out.save(out_path, quality=92)
    return {'path': os.path.abspath(out_path), 'width': W, 'height': H}


def cmd_grid(args):
    proj = os.path.abspath(args.project)
    fpath = resolve_project_path(proj, args.file)
    if not os.path.exists(fpath):
        raise FileNotFoundError(f'Video file not found: {fpath}')
    info = ffprobe_info(fpath)
    dur = info.get('durationSec') or 10.0
    if args.times:
        times = [float(t.strip()) for t in args.times.split(',') if t.strip()]
    else:
        times = [round(dur * u, 2) for u in (0.18, 0.50, 0.82)]

    stem = os.path.splitext(os.path.basename(fpath))[0]
    out_dir = os.path.join(proj, 'media', 'raw', 'grids')
    os.makedirs(out_dir, exist_ok=True)
    frames = []
    for t in times:
        t_clamped = max(0.0, min(max(0.0, dur - 0.1), t))
        raw_jpg = os.path.join(out_dir, f'{stem}_raw_t{t_clamped:06.2f}.jpg')
        grid_jpg = os.path.join(out_dir, f'{stem}_grid_t{t_clamped:06.2f}.jpg')
        run_cmd([
            'ffmpeg', '-y', '-loglevel', 'error',
            '-ss', f'{t_clamped:.3f}', '-i', fpath,
            '-frames:v', '1', '-q:v', '2', raw_jpg,
        ])
        res = draw_coord_grid(raw_jpg, grid_jpg, step=args.step)
        try:
            os.remove(raw_jpg)
        except OSError:
            pass
        frames.append({'timeSec': t_clamped, **res})
        log(f'[media_scout] Grid frame t={t_clamped:.2f}s -> {grid_jpg}')

    emit_json({
        'ok': True,
        'action': 'grid',
        'file': fpath,
        'width': info.get('width'),
        'height': info.get('height'),
        'durationSec': dur,
        'stepPx': args.step,
        'frames': frames,
    })


def fmt_mmss(sec: float) -> str:
    s = max(0, int(round(sec)))
    h, rem = divmod(s, 3600)
    m, ss = divmod(rem, 60)
    return f'{h}:{m:02d}:{ss:02d}' if h > 0 else f'{m:02d}:{ss:02d}'


def cmd_scan(args):
    """Grab N remote keyframes directly from HLS stream in parallel into a 4-col timestamped contact sheet!"""
    proj = os.path.abspath(args.project)
    scans_dir = os.path.join(proj, 'media', 'raw', 'scans')
    tmp_dir = os.path.join(scans_dir, f'_tmp_{args.name}')
    os.makedirs(tmp_dir, exist_ok=True)

    fmt_sel = 'bestvideo[height<=720][protocol^=m3u8]/best[height<=720][protocol^=m3u8]/best[height<=720]/best'
    log(f'[media_scout] Resolving remote stream URL for scan: {args.url} ...')
    proc = run_cmd(['yt-dlp', '--no-warnings', '--print', '%(duration)s', '-g', '-f', fmt_sel, args.url])
    lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
    if len(lines) < 2:
        raise RuntimeError(f'yt-dlp scan could not resolve duration & stream URL: {proc.stdout[:200]}')
    try:
        dur_sec = float(lines[0])
    except ValueError:
        dur_sec = 0.0
    stream_url = lines[1]

    start_sec = parse_timestamp_to_sec(str(args.start)) if str(args.start).strip() else 0.0
    end_sec = parse_timestamp_to_sec(str(args.end)) if str(args.end).strip() else dur_sec
    if end_sec <= start_sec:
        end_sec = max(start_sec + 10.0, dur_sec)
    if dur_sec > 0:
        end_sec = min(end_sec, max(start_sec + 1.0, dur_sec - 1.0))

    count = max(1, min(32, int(args.count)))
    if count == 1:
        timestamps = [round((start_sec + end_sec) * 0.5, 1)]
    else:
        margin = (end_sec - start_sec) / (count * 2.0)
        lo, hi = start_sec + margin, max(start_sec + margin, end_sec - margin)
        timestamps = [round(lo + (hi - lo) * i / (count - 1), 1) for i in range(count)]

    log(f'[media_scout] Grabbing {len(timestamps)} remote frames ({fmt_mmss(start_sec)}..{fmt_mmss(end_sec)}) with 6 workers ...')

    def grab_one(idx_t):
        idx, ts = idx_t
        tile_path = os.path.join(tmp_dir, f'tile_{idx:02d}.jpg')
        cmd = [
            'ffmpeg', '-y', '-loglevel', 'error',
            '-rw_timeout', '12000000',
            '-ss', f'{ts:.2f}', '-i', stream_url,
            '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', tile_path,
        ]
        for attempt, t_lim in enumerate((20, 15)):
            try:
                p = run_cmd(cmd, check=False, timeout=t_lim)
                if p.returncode == 0 and os.path.exists(tile_path) and os.path.getsize(tile_path) > 500:
                    return (idx, ts, tile_path)
            except subprocess.TimeoutExpired:
                log(f'[media_scout] Tile {idx} (t={ts:.1f}s) timed out on attempt {attempt + 1}/{2}')
        return (idx, ts, '')

    with ThreadPoolExecutor(max_workers=6) as pool:
        grabbed = list(pool.map(grab_one, enumerate(timestamps)))

    valid = [(idx, ts, p) for idx, ts, p in grabbed if p]
    if not valid:
        raise RuntimeError('Remote scan failed to grab any frames from stream URL')

    first = Image.open(valid[0][2])
    tw, th = first.size
    cols = 4
    rows = math.ceil(len(valid) / cols)
    bar_h = 30
    sheet = Image.new('RGB', (cols * tw, rows * (th + bar_h)), (18, 20, 24))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 18)
    except Exception:
        font = ImageFont.load_default()

    ok_timestamps = []
    for pos, (_, ts, tile_p) in enumerate(valid):
        r, c = divmod(pos, cols)
        x0, y0 = c * tw, r * (th + bar_h)
        im = Image.open(tile_p).convert('RGB')
        if im.size != (tw, th):
            im = im.resize((tw, th), Image.LANCZOS)
        # Top dark badge bar keeps burned-in bottom subtitles 100% unobstructed!
        draw.rectangle([x0, y0, x0 + tw, y0 + bar_h], fill=(20, 22, 28))
        badge = f'{fmt_mmss(ts)}  ({int(round(ts))}s)'
        draw.text((x0 + 10, y0 + 6), badge, fill=(255, 232, 82), font=font)
        sheet.paste(im, (x0, y0 + bar_h))
        draw.rectangle([x0, y0, x0 + tw - 1, y0 + th + bar_h - 1], outline=(58, 64, 76), width=1)
        ok_timestamps.append(ts)
        try:
            os.remove(tile_p)
        except OSError:
            pass
    try:
        os.rmdir(tmp_dir)
    except OSError:
        pass

    sheet_path = os.path.join(scans_dir, f'{args.name}_sheet.jpg')
    sheet.save(sheet_path, quality=88)
    log(f'[media_scout] Saved {len(valid)}-tile scan contact sheet -> {sheet_path}')
    emit_json({
        'ok': True,
        'action': 'scan',
        'url': args.url,
        'sheetPath': os.path.abspath(sheet_path),
        'durationSec': round(dur_sec, 2),
        'startSec': round(start_sec, 2),
        'endSec': round(end_sec, 2),
        'tileCount': len(valid),
        'timestamps': ok_timestamps,
    })


def main():
    ap = argparse.ArgumentParser(description='WorldScript Papercraft Media Scout CLI')
    sub = ap.add_subparsers(dest='action', required=True)

    p_s = sub.add_parser('search')
    p_s.add_argument('--project', default='.')
    p_s.add_argument('--query', required=True)
    p_s.add_argument('--platform', default='youtube', choices=['youtube', 'bilibili'])
    p_s.add_argument('--limit', type=int, default=6)

    p_i = sub.add_parser('inspect')
    p_i.add_argument('--project', required=True)
    p_i.add_argument('--url', required=True)
    p_i.add_argument('--subs', action='store_true')
    p_i.add_argument('--sub-langs', default='zh-Hans,zh-CN,zh,zh-Hant,en')
    p_i.add_argument('--max-subs', type=int, default=240)

    p_d = sub.add_parser('download')
    p_d.add_argument('--project', required=True)
    p_d.add_argument('--url', required=True)
    p_d.add_argument('--name', required=True)
    p_d.add_argument('--section', default='', help='Optional section e.g. "04:10-06:30"')
    p_d.add_argument('--audio-only', action='store_true')
    p_d.add_argument('--source-id', default='')
    p_d.add_argument('--clip-id', default='')
    p_d.add_argument('--label', default='')

    p_sil = sub.add_parser('silence')
    p_sil.add_argument('--project', required=True)
    p_sil.add_argument('--file', required=True)
    p_sil.add_argument('--noise-db', type=float, default=-40.0)

    p_g = sub.add_parser('grid')
    p_g.add_argument('--project', required=True)
    p_g.add_argument('--file', required=True)
    p_g.add_argument('--times', default='')
    p_g.add_argument('--step', type=int, default=100)

    p_sc = sub.add_parser('scan')
    p_sc.add_argument('--project', required=True)
    p_sc.add_argument('--url', required=True)
    p_sc.add_argument('--start', default='0', help='Start time in seconds or MM:SS (default 0)')
    p_sc.add_argument('--end', default='', help='End time in seconds or MM:SS (default video duration)')
    p_sc.add_argument('--count', type=int, default=16, help='Number of remote frames to sample (default 16)')
    p_sc.add_argument('--name', default='scan', help='Output contact sheet name prefix')

    args = ap.parse_args()
    try:
        if args.action == 'search':
            cmd_search(args)
        elif args.action == 'inspect':
            cmd_inspect(args)
        elif args.action == 'download':
            cmd_download(args)
        elif args.action == 'silence':
            cmd_silence(args)
        elif args.action == 'grid':
            cmd_grid(args)
        elif args.action == 'scan':
            cmd_scan(args)
    except Exception as exc:
        emit_json({'ok': False, 'action': args.action, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
