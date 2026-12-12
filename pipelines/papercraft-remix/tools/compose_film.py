#!/usr/bin/env python3
"""compose_film.py — Selective clip stylization, seamless multi-part BGM sculpting + smooth -6dB voice ducking
+ 2-pass linear -16 LUFS loudnorm mastering, and 16:9 / 9:16 Master + Compressed MP4 compositing.
Supports ultra-fast surgical multi-turn edits via:
  --only-clips cid1,cid2  (re-stylize ONLY changed clips, reuse all others!)
  --reuse-clips           (skip all clip stylization!)
  --reuse-audio           (reuse verified master_final.wav!)
  --rebuild-audio         (force re-mix BGM/voices/foley + 2-pass -16 LUFS!)
  --format 16x9|9x16|both
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import wave
import numpy as np

from _common import (
    derive_source_id, emit_json, ffprobe_info, load_blueprint, load_manifest, log,
    resolve_project_path, run_cmd, save_manifest, upsert_manifest_clip, upsert_manifest_source,
)
from synth_foley import build_foley_for_project

SR = 48000


def get_color_grade(tone_mode: str) -> str:
    GRADES = {
        'yutang_spring': (
            "eq=contrast=0.93:brightness=0.03:saturation=0.80:gamma=1.05,"
            "colorbalance=rs=-0.01:gs=0.04:bs=0.01:rm=0.02:gm=0.03:bm=-0.02:rh=0.03:gh=0.02:bh=-0.02,"
            "curves=r='0/0.06 1/0.95':g='0/0.07 1/0.95':b='0/0.06 1/0.91'"
        ),
        'yutang_blossom': (
            "eq=contrast=0.93:brightness=0.04:saturation=0.78:gamma=1.05,"
            "colorbalance=rs=0.03:gs=0.02:bs=-0.01:rm=0.03:gm=0.02:bm=-0.01:rh=0.04:gh=0.02:bh=-0.01,"
            "curves=r='0/0.07 1/0.96':g='0/0.06 1/0.94':b='0/0.06 1/0.91'"
        ),
        'yutang_gold': (
            "eq=contrast=0.93:brightness=0.03:saturation=0.82:gamma=1.05,"
            "colorbalance=rs=0.05:gs=0.03:bs=-0.04:rm=0.05:gm=0.02:bm=-0.04:rh=0.04:gh=0.02:bh=-0.03,"
            "curves=r='0/0.07 1/0.96':g='0/0.06 1/0.94':b='0/0.04 1/0.88'"
        ),
        'autumn_gold': (
            "eq=contrast=0.94:brightness=0.03:saturation=0.80:gamma=1.05,"
            "colorbalance=rs=0.06:gs=0.02:bs=-0.05:rm=0.05:gm=0.02:bm=-0.05:rh=0.04:gh=0.01:bh=-0.04,"
            "curves=r='0/0.07 1/0.96':g='0/0.05 1/0.93':b='0/0.04 1/0.87'"
        ),
        'song_qinglv': (
            "eq=contrast=0.92:brightness=0.02:saturation=0.76:gamma=1.04,"
            "colorbalance=rs=-0.02:gs=0.04:bs=0.02:rm=0.00:gm=0.03:bm=0.01:rh=0.02:gh=0.02:bh=-0.01,"
            "curves=r='0/0.06 1/0.94':g='0/0.07 1/0.95':b='0/0.06 1/0.93'"
        ),
        'warm_film': (
            "eq=contrast=0.95:brightness=0.02:saturation=0.88:gamma=1.04,"
            "colorbalance=rs=0.04:gs=0.01:bs=-0.03:rm=0.03:gm=0.01:bm=-0.03:rh=0.03:gh=0.01:bh=-0.02,"
            "curves=r='0/0.05 1/0.96':g='0/0.05 1/0.95':b='0/0.04 1/0.90'"
        ),
        'cool_night': (
            "eq=contrast=0.95:brightness=0.01:saturation=0.72:gamma=1.03,"
            "colorbalance=rs=-0.04:gs=-0.01:bs=0.05:rm=-0.03:gm=0.00:bm=0.04:rh=-0.02:gh=0.00:bh=0.03,"
            "curves=r='0/0.05 1/0.93':g='0/0.05 1/0.94':b='0/0.07 1/0.97'"
        ),
        'editorial_clean': (
            "eq=contrast=0.97:brightness=0.01:saturation=0.88:gamma=1.02,"
            "curves=r='0/0.04 1/0.96':g='0/0.04 1/0.96':b='0/0.04 1/0.95'"
        ),
    }
    return GRADES.get(tone_mode, GRADES['yutang_spring'])


def load_wav_f64(path: str) -> np.ndarray:
    with wave.open(path, 'rb') as wf:
        sr = wf.getframerate()
        ch, n = wf.getnchannels(), wf.getnframes()
        raw = np.frombuffer(wf.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    if sr != SR:
        tmp = path + '._resamp48.wav'
        run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-c:a', 'pcm_s16le', tmp])
        try:
            return load_wav_f64(tmp)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)
    return np.stack([raw, raw], axis=-1) if ch == 1 else raw.reshape(-1, ch)[:, :2]


def stylize_clip(proj: str, ins: dict, fmt: str, layout: dict, fps: int) -> str:
    cid = ins['id']
    src = resolve_project_path(proj, ins['src'])
    if not os.path.exists(src):
        raise FileNotFoundError(f'Insert "{cid}" video source not found: {src}')
    ss, dur = float(ins['ss']), float(ins['dur'])
    crop_expr = (ins.get('crop_expr') or 'crop=iw:ih:0:0').strip()
    tone_mode = ins.get('tone_mode') or 'yutang_spring'
    assets_dir = os.path.join(proj, 'media', 'assets_9x16' if fmt == '9x16' else 'assets')
    clips_dir = os.path.join(proj, 'media', 'styled_clips_9x16' if fmt == '9x16' else 'styled_clips')
    os.makedirs(clips_dir, exist_ok=True)

    mount_png = os.path.join(assets_dir, f'mount_{cid}.png')
    if not os.path.exists(mount_png):
        raise FileNotFoundError(f'Mount PNG missing (run make_assets.py first): {mount_png}')

    out_mov = os.path.join(clips_dir, f'{cid}_{fmt}.mov')
    VW, VH, VX, VY = int(layout['vw']), int(layout['vh']), int(layout['vx']), int(layout['vy'])
    grade = get_color_grade(tone_mode)
    fade_d = min(0.50, dur * 0.25)
    sigma = 8.5 if fmt == '9x16' else 9.5

    fc = (
        f"[0:v]{crop_expr},scale={VW}:{VH}:force_original_aspect_ratio=increase,crop={VW}:{VH},"
        f"fps={fps},format=rgba,hqdn3d=3.8:2.8:5.0:3.8,split=2[sharp][bl];"
        f"[bl]gblur=sigma={sigma}[glow];"
        f"[sharp][glow]blend=all_mode=screen:all_opacity=0.18,format=rgb24,{grade}[graded];"
        f"[1:v]scale={VW}:{VH},format=rgb24[tex];"
        f"[graded][tex]blend=all_mode=multiply:all_opacity=0.32,format=rgba[papered];"
        f"[2:v]scale={VW}:{VH},format=gray[amask];"
        f"[papered][amask]alphamerge[masked];"
        f"[3:v]format=rgba[mount];"
        f"[mount][masked]overlay={VX}:{VY}:format=auto,"
        f"fade=t=in:st=0:d={fade_d:.2f}:alpha=1,fade=t=out:st={max(0.05, dur - fade_d):.2f}:d={fade_d:.2f}:alpha=1[outv]"
    )
    run_cmd([
        'ffmpeg', '-y', '-loglevel', 'error',
        '-ss', f'{ss:.3f}', '-t', f'{dur:.3f}', '-i', src,
        '-loop', '1', '-t', f'{dur:.3f}', '-i', layout['fibreTile'],
        '-loop', '1', '-t', f'{dur:.3f}', '-i', layout['alphaMask'],
        '-loop', '1', '-t', f'{dur:.3f}', '-i', mount_png,
        '-filter_complex', fc, '-map', '[outv]',
        '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-r', str(fps),
        '-t', f'{dur:.3f}', out_mov,
    ])
    log(f'[compose_film] Stylized {cid} ({fmt}, {dur:.2f}s) -> {out_mov}')
    return out_mov


def build_master_audio(proj: str, bp: dict) -> dict:
    """Build seamless multi-part BGM + smooth -6dB voice ducking + paper foley + 2-pass linear -16 LUFS."""
    total_dur = float(bp['duration'])
    total_n = int(round(total_dur * SR))
    acfg = bp.get('audio') or {}
    bgm_rel = acfg.get('bgm_path', '')
    bgm_abs = resolve_project_path(proj, bgm_rel) if bgm_rel else ''
    score = np.zeros((total_n, 2), dtype=np.float64)

    if bgm_abs and os.path.exists(bgm_abs):
        # Convert non-wav BGM seamlessly if needed
        if not bgm_abs.lower().endswith('.wav'):
            conv = os.path.join(proj, 'media', 'audio', '_bgm_48k.wav')
            os.makedirs(os.path.dirname(conv), exist_ok=True)
            run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', bgm_abs, '-ac', '2', '-ar', str(SR), '-c:a', 'pcm_s16le', conv])
            bgm = load_wav_f64(conv)
        else:
            bgm = load_wav_f64(bgm_abs)

        parts = acfg.get('bgm_parts') or [{'start_sec': 0.0, 'duration': total_dur}]
        xf_sec = float(acfg.get('crossfade_sec', 4.0))
        xf_n = int(round(xf_sec * SR))
        cursor = 0
        bgm_sid = derive_source_id(local_path=bgm_abs)
        for pidx, pt in enumerate(parts):
            st_i = max(0, int(round(float(pt.get('start_sec', 0.0)) * SR)))
            want_n = int(round(float(pt.get('duration', total_dur)) * SR))
            seg = bgm[st_i:st_i + want_n]
            if len(seg) < want_n and len(bgm) > 0:
                reps = (want_n // max(1, len(bgm))) + 2
                seg = np.tile(bgm, (reps, 1))[st_i % len(bgm):st_i % len(bgm) + want_n]
            if pidx == 0:
                take = min(total_n, len(seg))
                score[:take] = seg[:take]
                cursor = take
            else:
                ov = min(xf_n, cursor, len(seg))
                if ov > 0:
                    u = np.linspace(0.0, 1.0, ov)[:, None]
                    s_curve = u * u * (3.0 - 2.0 * u)
                    score[cursor - ov:cursor] = score[cursor - ov:cursor] * (1.0 - s_curve) + seg[:ov] * s_curve
                rem = min(total_n - cursor, len(seg) - ov)
                if rem > 0:
                    score[cursor:cursor + rem] = seg[ov:ov + rem]
                    cursor += rem
            upsert_manifest_clip(proj, bgm_sid, {
                'clipId': f'bgm_part{pidx + 1}',
                'label': f'BGM 第{pidx + 1}段 ({pt.get("start_sec", 0):.1f}s)',
                'startSec': float(pt.get('start_sec', 0.0)),
                'endSec': float(pt.get('start_sec', 0.0)) + float(pt.get('duration', total_dur)),
                'status': 'mounted',
                'filePath': bgm_abs,
                'rawPath': bgm_abs,
            }, fallback_source={'title': os.path.basename(bgm_abs), 'type': 'audio', 'localPath': bgm_abs, 'durationSec': len(bgm) / SR})

        fi = min(total_n, int(round(float(acfg.get('fade_in_sec', 0.35)) * SR)))
        fo = min(total_n, int(round(float(acfg.get('fade_out_sec', 3.5)) * SR)))
        if fi > 1:
            score[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
        if fo > 1:
            score[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    else:
        log('[compose_film] Notice: no BGM file configured/found; mixing foley + voices on clean bed.')

    # Smooth sidechain ducking around all voice inserts
    inserts = bp.get('inserts') or []
    duck = np.ones(total_n, dtype=np.float64)
    low = float(acfg.get('duck_ratio', 0.48))
    voice_tracks = []
    for ins in inserts:
        cid = ins['id']
        ts, dur = float(ins['timeline_start']), float(ins['dur'])
        gain_db = float(ins.get('voice_gain_db', 1.5))
        v_wav = os.path.join(proj, 'media', 'styled_clips', f'{cid}_voice_pure.wav')
        if os.path.exists(v_wav):
            voice_tracks.append((v_wav, ts, dur, gain_db))
            i0 = max(0, int((ts - 0.65) * SR))
            i1 = max(0, int((ts + 0.20) * SR))
            i2 = min(total_n, int((ts + dur - 0.20) * SR))
            i3 = min(total_n, int((ts + dur + 0.75) * SR))
            if i1 > i0:
                u = np.linspace(0.0, 1.0, i1 - i0)
                duck[i0:i1] = np.minimum(duck[i0:i1], 1.0 - (1.0 - low) * (u * u * (3.0 - 2.0 * u)))
            duck[i1:i2] = np.minimum(duck[i1:i2], low)
            if i3 > i2:
                u = np.linspace(0.0, 1.0, i3 - i2)
                duck[i2:i3] = np.minimum(duck[i2:i3], low + (1.0 - low) * (u * u * (3.0 - 2.0 * u)))

    bgm_gain = float(acfg.get('bgm_gain', 0.48))
    mix = score * (bgm_gain * duck[:, None])

    # Layer silky paper foley
    foley_wav = os.path.join(proj, 'media', 'audio', 'paper_foley.wav')
    if not os.path.exists(foley_wav):
        build_foley_for_project(proj, bp)
    if os.path.exists(foley_wav):
        foley = load_wav_f64(foley_wav)
        ln = min(total_n, len(foley))
        f_ramp = np.ones(ln, dtype=np.float64)
        fr_n = min(ln, int(1.0 * SR))
        f_ramp[:fr_n] = np.linspace(0.25, 1.0, fr_n)
        mix[:ln] += foley[:ln] * (float(acfg.get('foley_gain', 0.34)) * f_ramp[:, None])

    # Layer purified archival voices
    v_base = float(acfg.get('voice_base_gain', 0.64))
    for v_wav, ts, dur, gain_db in voice_tracks:
        v = load_wav_f64(v_wav)
        g = 10.0 ** (gain_db / 20.0)
        pos = int(round(ts * SR))
        end = min(total_n, pos + len(v))
        if end > pos:
            mix[pos:end] += v[:end - pos] * (v_base * g)

    pk = float(np.max(np.abs(mix)))
    if pk > 0.92:
        mix = np.tanh(mix / 0.92) * 0.92

    audio_dir = os.path.join(proj, 'media', 'audio')
    os.makedirs(audio_dir, exist_ok=True)
    raw_mix = os.path.join(audio_dir, 'master_raw.wav')
    final_mix = os.path.join(audio_dir, 'master_final.wav')
    pcm = (np.clip(mix, -0.98, 0.98) * 32767.0).astype(np.int16)
    with wave.open(raw_mix, 'wb') as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    # 2-PASS LINEAR LOUDNORM (-16 LUFS) — Iron Law!
    target_i = float(acfg.get('target_lufs', -16.0))
    measured_i = None
    if pk < 1e-4:
        # Completely silent test bed: copy directly so loudnorm doesn't complain about -inf LUFS
        run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw_mix, '-ar', str(SR), final_mix])
    else:
        p1 = subprocess.run(
            ['ffmpeg', '-y', '-i', raw_mix, '-af', f'loudnorm=I={target_i}:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
            capture_output=True, text=True, check=True,
        )
        m = re.search(r'\{[\s\S]*?"input_i"[\s\S]*?\}', p1.stderr)
        if m:
            st = json.loads(m.group(0))
            measured_i = st.get('input_i')
            if str(measured_i) != '-inf':
                ln2 = (
                    f"loudnorm=I={target_i}:TP=-1.5:LRA=11:linear=true:"
                    f"measured_I={st['input_i']}:measured_TP={st['input_tp']}:"
                    f"measured_LRA={st['input_lra']}:measured_thresh={st['input_thresh']}:"
                    f"offset={st['target_offset']}"
                )
                run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw_mix, '-af', ln2, '-ar', str(SR), final_mix])
            else:
                run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw_mix, '-ar', str(SR), final_mix])
        else:
            run_cmd(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw_mix, '-ar', str(SR), final_mix])

    log(f'[compose_film] Mastered {total_dur:.1f}s audio (2-pass linear {target_i} LUFS, measured_I={measured_i}) -> {final_mix}')
    return {'masterWav': final_mix, 'measuredI': measured_i, 'voiceCount': len(voice_tracks)}


def prune_orphaned_purified_clips(proj: str, bp: dict) -> int:
    """Remove stale temp status=='purified' manifest entries whose clipId is no longer in blueprint.inserts."""
    active_ids = {ins['id'] for ins in (bp.get('inserts') or [])}
    manifest = load_manifest(proj)
    removed = 0
    for src in manifest.get('sources', []):
        old_clips = src.get('clips') or []
        new_clips = [
            c for c in old_clips
            if not (c.get('status') == 'purified' and c.get('clipId') not in active_ids)
        ]
        removed += len(old_clips) - len(new_clips)
        src['clips'] = new_clips
    if removed > 0:
        save_manifest(proj, manifest)
        log(f'[compose_film] Pruned {removed} orphaned purified clip(s) from media_manifest.json')
    return removed


def composite_one_format(proj: str, bp: dict, fmt: str, master_wav: str, only_clips: set[str], reuse_clips: bool, rebuild_clips: bool, skip_compressed: bool = False) -> dict:
    is_vert = (fmt == '9x16')
    base_video = os.path.join(proj, 'media', 'base_scroll_9x16.mp4' if is_vert else 'base_scroll_1080p.mp4')
    if not os.path.exists(base_video):
        raise FileNotFoundError(f'Base 3D render missing (run render_3d.py first): {base_video}')

    base_info = ffprobe_info(base_video)
    W = int(base_info.get('width') or (1080 if is_vert else 1920))
    H = int(base_info.get('height') or (1920 if is_vert else 1080))
    fps_num = bp.get('fps', 30)
    if base_info.get('rFrameRate') and '/' in base_info['rFrameRate']:
        a, b = base_info['rFrameRate'].split('/')
        if int(b) > 0:
            fps_num = int(round(int(a) / int(b)))
    total_dur = float(bp['duration'])

    assets_dir = os.path.join(proj, 'media', 'assets_9x16' if is_vert else 'assets')
    layout_path = os.path.join(assets_dir, 'layout.json')
    if not os.path.exists(layout_path):
        raise FileNotFoundError(f'Asset layout missing (run make_assets.py first): {layout_path}')
    with open(layout_path, 'r', encoding='utf-8') as f:
        layout = json.load(f)

    clips_dir = os.path.join(proj, 'media', 'styled_clips_9x16' if is_vert else 'styled_clips')
    os.makedirs(clips_dir, exist_ok=True)
    styled_items = []
    rebuilt_ids = []
    for ins in (bp.get('inserts') or []):
        cid = ins['id']
        mov = os.path.join(clips_dir, f'{cid}_{fmt}.mov')
        should_build = (rebuild_clips or (cid in only_clips) or (not reuse_clips and not os.path.exists(mov)))
        if should_build:
            mov = stylize_clip(proj, ins, fmt, layout, fps_num)
            rebuilt_ids.append(cid)
        elif not os.path.exists(mov):
            mov = stylize_clip(proj, ins, fmt, layout, fps_num)
            rebuilt_ids.append(cid)
        else:
            log(f'[compose_film] Reusing cached clip -> {mov}')
        styled_items.append((cid, mov, float(ins['timeline_start']), float(ins['dur'])))
        # Update manifest status -> mounted
        src_abs = resolve_project_path(proj, ins['src'])
        sid = derive_source_id(local_path=src_abs, explicit=ins.get('source_id', ''))
        if not is_vert or len(bp['formats']) == 1:
            upsert_manifest_clip(proj, sid, {
                'clipId': cid,
                'label': ins.get('meta') or cid,
                'quote': ins.get('quote', ''),
                'startSec': round(float(ins['ss']), 2),
                'endSec': round(float(ins['ss']) + float(ins['dur']), 2),
                'status': 'mounted',
                'filePath': mov,
                'rawPath': src_abs,
            })

    # Gather static PNG overlays (title, chapter tags, epilogue, ending)
    overlays_static = []
    tc = bp.get('title_card')
    if tc and os.path.exists(os.path.join(assets_dir, 'title_opening.png')):
        overlays_static.append((os.path.join(assets_dir, 'title_opening.png'), float(tc.get('start', 0.6)), float(tc.get('end', min(5.5, total_dur - 1.0))), 0.50))
    for ch in (bp.get('chapters') or []):
        p = os.path.join(assets_dir, f'tag_{ch["id"]}.png')
        if os.path.exists(p):
            overlays_static.append((p, float(ch['start']), float(ch['end']), 0.45))
    ep = bp.get('epilogue_card')
    if ep and os.path.exists(os.path.join(assets_dir, 'epilogue_card.png')):
        overlays_static.append((os.path.join(assets_dir, 'epilogue_card.png'), float(ep['start']), float(ep['end']), 0.50))
    ec = bp.get('ending_card')
    if ec and os.path.exists(os.path.join(assets_dir, 'title_ending.png')):
        overlays_static.append((os.path.join(assets_dir, 'title_ending.png'), float(ec.get('start', max(0.5, total_dur - 5.5))), float(ec.get('end', total_dur - 0.4)), 0.55))

    inputs = ['-i', base_video]
    for _, mov, _, _ in styled_items:
        inputs += ['-i', mov]
    for png, t0, t1, _ in overlays_static:
        inputs += ['-framerate', str(fps_num), '-loop', '1', '-t', f'{max(0.2, t1 - t0):.2f}', '-i', png]
    inputs += ['-i', master_wav]

    fg = []
    cur = '[0:v]'
    slide_px = 30 if is_vert else 24
    # If base video is 720p draft, scale overlays smoothly to match base WxH!
    need_scale_ov = (W != int(layout['w']) or H != int(layout['h']))

    for idx, (cid, mov, ts, dur) in enumerate(styled_items):
        inp_i = 1 + idx
        fd = min(0.50, dur * 0.25)
        fg.append(
            f"color=c=#1e1a14@0.38:s={W}x{H}:r={fps_num}:d={dur:.2f},format=rgba,"
            f"fade=t=in:st=0:d={fd:.2f}:alpha=1,fade=t=out:st={max(0.05, dur - fd):.2f}:d={fd:.2f}:alpha=1,"
            f"setpts=PTS-STARTPTS+{ts:.2f}/TB[veil{idx}]"
        )
        fg.append(f"{cur}[veil{idx}]overlay=0:0:eof_action=pass:shortest=0:enable='between(t,{ts:.2f},{ts + dur:.2f})'[v_d{idx}]")
        sc_expr = f",scale={W}:{H}" if need_scale_ov else ""
        fg.append(f"[{inp_i}:v]format=rgba{sc_expr},setpts=PTS-STARTPTS+{ts:.2f}/TB[clip{idx}]")
        y_expr = f"if(between(t,{ts:.2f},{ts + 0.50:.2f}), {slide_px}*pow(1-(t-{ts:.2f})/0.50,2), 0)"
        fg.append(f"[v_d{idx}][clip{idx}]overlay=x=0:y='{y_expr}':eof_action=pass:shortest=0:enable='between(t,{ts:.2f},{ts + dur:.2f})'[v_c{idx}]")
        cur = f"[v_c{idx}]"

    base_static_i = 1 + len(styled_items)
    for j, (png, t0, t1, fd) in enumerate(overlays_static):
        si = base_static_i + j
        sdur = max(0.2, t1 - t0)
        ffd = min(fd, sdur * 0.35)
        sc_expr = f",scale={W}:{H}" if need_scale_ov else ""
        fg.append(
            f"[{si}:v]format=rgba{sc_expr},fade=t=in:st=0:d={ffd:.2f}:alpha=1,fade=t=out:st={max(0.05, sdur - ffd):.2f}:d={ffd:.2f}:alpha=1,"
            f"setpts=PTS-STARTPTS+{t0:.2f}/TB[st{j}]"
        )
        fg.append(f"{cur}[st{j}]overlay=0:0:eof_action=pass:shortest=0:enable='between(t,{t0:.2f},{t1:.2f})'[v_s{j}]")
        cur = f"[v_s{j}]"

    fi_out = min(0.65, total_dur * 0.1)
    fo_out = min(1.10, total_dur * 0.15)
    fg.append(
        f"{cur}fade=t=in:st=0:d={fi_out:.2f},fade=t=out:st={max(0.1, total_dur - fo_out):.2f}:d={fo_out:.2f},"
        f"scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,"
        f"setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vfinal]"
    )

    out_dir = os.path.join(proj, 'output')
    os.makedirs(out_dir, exist_ok=True)
    stem = bp['output_basename']
    suffix = '_竖屏9x16' if is_vert else '_16x9'
    out_master = os.path.join(out_dir, f'{stem}{suffix}.mp4')
    out_comp = os.path.join(out_dir, f'{stem}{suffix}_压缩版.mp4')

    audio_i = base_static_i + len(overlays_static)
    log(f'[compose_film] Compositing {fmt} Master ({W}x{H}@{fps_num}fps, {total_dur:.1f}s) -> {out_master}')
    run_cmd([
        'ffmpeg', '-y', '-loglevel', 'warning',
        *inputs,
        '-filter_complex', ';'.join(fg),
        '-map', '[vfinal]', '-map', f'{audio_i}:a',
        '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'fast', '-crf', '18',
        '-g', str(max(1, fps_num // 2)), '-bf', '2',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-c:a', 'aac', '-ar', str(SR), '-b:a', '192k',
        '-movflags', '+faststart', '-t', f'{total_dur:.3f}',
        out_master,
    ])

    if skip_compressed:
        log(f'[compose_film] Skipped compressed MP4 encode (--skip-compressed)')
        comp_path = ''
        comp_probe = {}
    else:
        log(f'[compose_film] Encoding {fmt} shareable Compressed MP4 -> {out_comp}')
        run_cmd([
            'ffmpeg', '-y', '-loglevel', 'warning',
            '-i', out_master,
            '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryfast', '-crf', '23',
            '-maxrate', '2600k', '-bufsize', '5200k',
            '-g', '90', '-bf', '3', '-pix_fmt', 'yuv420p',
            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
            '-c:a', 'aac', '-ar', str(SR), '-b:a', '128k',
            '-movflags', '+faststart',
            out_comp,
        ])
        comp_path = out_comp
        comp_probe = ffprobe_info(out_comp)

    return {
        'format': fmt,
        'width': W,
        'height': H,
        'fps': fps_num,
        'durationSec': total_dur,
        'rebuiltClips': rebuilt_ids,
        'masterPath': out_master,
        'compressedPath': comp_path,
        'masterProbe': ffprobe_info(out_master),
        'compressedProbe': comp_probe,
    }


def main():
    ap = argparse.ArgumentParser(description='Compose final 16:9 and/or 9:16 papercraft film with surgical caching')
    ap.add_argument('--project', required=True)
    ap.add_argument('--blueprint', default=None)
    ap.add_argument('--format', default='auto', choices=['auto', '16x9', '9x16', 'both'])
    ap.add_argument('--only-clips', default='', help='Comma-separated insert IDs to re-stylize (reuses all other clips!)')
    ap.add_argument('--reuse-clips', action='store_true', help='Reuse all cached styled clip .mov files')
    ap.add_argument('--rebuild-clips', action='store_true', help='Force rebuild all styled clip .mov files')
    ap.add_argument('--reuse-audio', action='store_true', help='Reuse cached master_final.wav')
    ap.add_argument('--rebuild-audio', action='store_true', help='Force rebuild foley & master_final.wav')
    ap.add_argument('--skip-compressed', action='store_true', help='Skip shareable compressed MP4 pass for faster intermediate QA')
    args = ap.parse_args()

    proj = os.path.abspath(args.project)
    try:
        bp, warnings = load_blueprint(proj, args.blueprint)
        only_clips = {x.strip() for x in args.only_clips.split(',') if x.strip()}
        if args.format == 'auto':
            fmts = bp['formats']
        elif args.format == 'both':
            fmts = ['16x9', '9x16']
        else:
            fmts = [args.format]

        master_wav = os.path.join(proj, 'media', 'audio', 'master_final.wav')
        if args.reuse_audio and not args.rebuild_audio and os.path.exists(master_wav):
            log(f'[compose_film] Reusing mastered audio -> {master_wav}')
            audio_res = {'masterWav': master_wav, 'reused': True}
        else:
            audio_res = build_master_audio(proj, bp)

        pruned = prune_orphaned_purified_clips(proj, bp)
        outputs = [
            composite_one_format(proj, bp, fmt, audio_res['masterWav'], only_clips, args.reuse_clips, args.rebuild_clips, args.skip_compressed)
            for fmt in fmts
        ]
        emit_json({
            'ok': True,
            'audio': audio_res,
            'outputs': outputs,
            'prunedOrphanedClips': pruned,
            'warnings': warnings,
        })
    except Exception as exc:
        emit_json({'ok': False, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
