#!/usr/bin/env python3
"""render_3d.py — Headless Chrome Playwright WebGL renderer for the declarative 3D Papercraft World Engine.
Mounts pipelines/papercraft-remix/world/ at '/' and <project_dir>/ at '/project/' over an ephemeral HTTP server.
Supports:
  --test        : Captures ?test material & doll lineup verification card + checks dollClips === 0
  --stills t1,t2: Fast deterministic QA keyframe stills
  --fast-draft  : Fast 720p@24fps preview render
  (default)     : Production 1080p@30fps 16:9 and/or native 9:16 rendering + saves media/sound_events.json
"""
from __future__ import annotations

import argparse
import http.server
import json
import os
import posixpath
import subprocess
import sys
import threading
import time
import urllib.parse
from playwright.sync_api import sync_playwright

from _common import WORLD_DIR, emit_json, load_blueprint, log


def make_dual_handler(world_dir: str, project_dir: str):
    class DualRootHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def translate_path(self, path):
            clean = urllib.parse.urlsplit(path).path
            clean = posixpath.normpath(urllib.parse.unquote(clean))
            if clean == '/project' or clean.startswith('/project/'):
                rel = clean[len('/project'):].lstrip('/')
                return os.path.join(project_dir, rel)
            rel = clean.lstrip('/')
            return os.path.join(world_dir, rel)

    return DualRootHandler


def render_one_format(pg, port: int, bp_rel: str, fmt: str, duration: float, fps: int,
                      fast_draft: bool, out_mp4: str, out_events: str) -> dict:
    if fmt == '9x16':
        W, H = (720, 1280) if fast_draft else (1080, 1920)
    else:
        W, H = (1280, 720) if fast_draft else (1920, 1080)

    pg.set_viewport_size({'width': W, 'height': H})
    url = f'http://127.0.0.1:{port}/index.html?capture&size={W}x{H}&blueprint=/project/{urllib.parse.quote(bp_rel)}'
    pg.goto(url)
    pg.wait_for_function('(window.__papercraft && window.__papercraft.ready) || window.__papercraft_error', timeout=90000)
    boot_err = pg.evaluate('window.__papercraft_error || null')
    if boot_err:
        raise RuntimeError(f'3D engine boot error: {boot_err}')

    clips = pg.evaluate('__papercraft.clips()')
    build_ms = pg.evaluate('__papercraft.buildMs')
    pieces = pg.evaluate('__papercraft.pieces')
    log(f'[render_3d] {fmt} {W}x{H}@{fps}fps | build={build_ms}ms | pieces={pieces} | dollClips={len(clips)}')

    total_frames = int(round(duration * fps))
    os.makedirs(os.path.dirname(out_mp4), exist_ok=True)
    ffmpeg_cmd = [
        'ffmpeg', '-y', '-loglevel', 'warning',
        '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', str(fps), '-i', '-',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
        '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'fast', '-crf', '20' if fast_draft else '16',
        '-g', str(max(1, fps // 2)), '-bf', '2',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-movflags', '+faststart', out_mp4,
    ]
    ff = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE)
    t0 = time.time()
    pg.evaluate('() => __papercraft.restart()')
    step_dt = 1.0 / fps
    q_jpg = 90 if fast_draft else 96
    for i in range(total_frames):
        pg.evaluate(f'() => __papercraft.step({step_dt}, {fps})')
        jpg = pg.screenshot(type='jpeg', quality=q_jpg)
        ff.stdin.write(jpg)
        if (i + 1) % 150 == 0 or i == total_frames - 1:
            el = max(0.01, time.time() - t0)
            fps_now = (i + 1) / el
            eta = (total_frames - (i + 1)) / max(fps_now, 0.1)
            log(f'[render_3d] {fmt} Frame {i + 1}/{total_frames} ({(i + 1) / fps:.1f}s/{duration:.1f}s) | {fps_now:.1f} fps | ETA {eta:.0f}s')

    events_saved = 0
    if out_events:
        events = pg.evaluate('__papercraft.soundEvents')
        os.makedirs(os.path.dirname(out_events), exist_ok=True)
        with open(out_events, 'w', encoding='utf-8') as f:
            json.dump(events, f)
        events_saved = len(events)
        log(f'[render_3d] Saved {events_saved} sound events -> {out_events}')

    ff.stdin.close()
    rc = ff.wait()
    if rc != 0:
        raise RuntimeError(f'FFmpeg pipe exited with code {rc}')

    return {
        'format': fmt,
        'width': W,
        'height': H,
        'fps': fps,
        'durationSec': duration,
        'frames': total_frames,
        'buildMs': build_ms,
        'pieces': pieces,
        'dollClips': len(clips),
        'outMp4': out_mp4,
        'soundEventsCount': events_saved,
        'elapsedSec': round(time.time() - t0, 2),
    }


def main():
    ap = argparse.ArgumentParser(description='Render declarative 3D papercraft world via Headless Chrome')
    ap.add_argument('--project', required=True)
    ap.add_argument('--blueprint', default=None)
    ap.add_argument('--format', default='auto', choices=['auto', '16x9', '9x16', 'both'])
    ap.add_argument('--test', action='store_true', help='Capture ?test material & doll lineup verification still')
    ap.add_argument('--stills', default='', help='Comma-separated timestamps to capture QA stills')
    ap.add_argument('--stills-dir', default='')
    ap.add_argument('--fast-draft', action='store_true', help='720p@24fps quick preview mode')
    args = ap.parse_args()

    proj = os.path.abspath(args.project)
    try:
        bp, warnings = load_blueprint(proj, args.blueprint)
        bp_rel = os.path.relpath(os.path.abspath(args.blueprint), proj) if args.blueprint else 'blueprint.json'
        if bp_rel.startswith('..'):
            raise ValueError('blueprint path must reside inside --project directory')

        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), make_dual_handler(WORLD_DIR, proj))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        port = srv.server_address[1]

        errors = []
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chrome', headless=True, args=['--enable-gpu', '--ignore-gpu-blocklist'])
            pg = b.new_page(viewport={'width': 1920, 'height': 1080})
            pg.on('pageerror', lambda e: (errors.append(str(e)), log(f'PAGEERROR: {e}')))
            pg.on('console', lambda m: log(f'CONSOLE {m.type}: {m.text}') if m.type == 'error' else None)

            stills_dir = os.path.abspath(args.stills_dir) if args.stills_dir else os.path.join(proj, 'media', 'frames')

            if args.test:
                os.makedirs(stills_dir, exist_ok=True)
                W, H = (1080, 1920) if args.format == '9x16' else (1920, 1080)
                pg.set_viewport_size({'width': W, 'height': H})
                pg.goto(f'http://127.0.0.1:{port}/index.html?capture&test&size={W}x{H}&blueprint=/project/{urllib.parse.quote(bp_rel)}')
                pg.wait_for_function('(window.__papercraft && window.__papercraft.ready) || window.__papercraft_error', timeout=90000)
                boot_err = pg.evaluate('window.__papercraft_error || null')
                if boot_err:
                    raise RuntimeError(boot_err)
                pg.evaluate('() => __papercraft.step(1.8, 30)')
                clips = pg.evaluate('__papercraft.clips()')
                out_jpg = os.path.join(stills_dir, 'test_card.jpg')
                pg.screenshot(path=out_jpg, type='jpeg', quality=94)
                res = {
                    'ok': len(errors) == 0 and len(clips) == 0,
                    'mode': 'test',
                    'preset': bp['style_preset'],
                    'buildMs': pg.evaluate('__papercraft.buildMs'),
                    'pieces': pg.evaluate('__papercraft.pieces'),
                    'dollClips': len(clips),
                    'dollClipDetails': clips[:10],
                    'testCardPath': out_jpg,
                    'errors': errors,
                    'warnings': warnings,
                }
                b.close()
                srv.shutdown()
                emit_json(res, exit_code=0 if res['ok'] else 1)
                return

            if args.stills:
                os.makedirs(stills_dir, exist_ok=True)
                fmt = '9x16' if args.format == '9x16' else '16x9'
                W, H = (1080, 1920) if fmt == '9x16' else (1920, 1080)
                pg.set_viewport_size({'width': W, 'height': H})
                pg.goto(f'http://127.0.0.1:{port}/index.html?capture&size={W}x{H}&blueprint=/project/{urllib.parse.quote(bp_rel)}')
                pg.wait_for_function('(window.__papercraft && window.__papercraft.ready) || window.__papercraft_error', timeout=90000)
                boot_err = pg.evaluate('window.__papercraft_error || null')
                if boot_err:
                    raise RuntimeError(boot_err)
                clips = pg.evaluate('__papercraft.clips()')
                stills_out = []
                for ts in [float(x) for x in args.stills.split(',') if x.strip()]:
                    pg.evaluate(f'() => __papercraft.seek({ts})')
                    out_jpg = os.path.join(stills_dir, f't_{ts:05.1f}s_{fmt}.jpg')
                    pg.screenshot(path=out_jpg, type='jpeg', quality=92)
                    cards = pg.evaluate('__papercraft.cards()')
                    stills_out.append({'timeSec': ts, 'path': out_jpg, 'cardsInFrame': cards})
                    log(f'[render_3d] Still t={ts:.1f}s ({fmt}) -> {out_jpg} (cards={cards})')
                res = {
                    'ok': len(errors) == 0,
                    'mode': 'stills',
                    'format': fmt,
                    'buildMs': pg.evaluate('__papercraft.buildMs'),
                    'pieces': pg.evaluate('__papercraft.pieces'),
                    'dollClips': len(clips),
                    'stills': stills_out,
                    'errors': errors,
                }
                b.close()
                srv.shutdown()
                emit_json(res, exit_code=0 if res['ok'] else 1)
                return

            # Full video render for requested format(s)
            if args.format == 'auto':
                fmts = bp['formats']
            elif args.format == 'both':
                fmts = ['16x9', '9x16']
            else:
                fmts = [args.format]

            fps = 24 if args.fast_draft else int(bp.get('fps', 30))
            duration = float(bp['duration'])
            events_path = os.path.join(proj, 'media', 'sound_events.json')
            renders = []
            for idx, fmt in enumerate(fmts):
                out_mp4 = os.path.join(proj, 'media', 'base_scroll_9x16.mp4' if fmt == '9x16' else 'base_scroll_1080p.mp4')
                ev_out = events_path if idx == 0 else ''
                renders.append(render_one_format(pg, port, bp_rel, fmt, duration, fps, args.fast_draft, out_mp4, ev_out))

            b.close()
            srv.shutdown()

        emit_json({
            'ok': len(errors) == 0,
            'mode': 'fast-draft' if args.fast_draft else 'production',
            'renders': renders,
            'soundEventsPath': events_path if os.path.exists(events_path) else '',
            'errors': errors,
            'warnings': warnings,
        }, exit_code=0 if not errors else 1)
    except Exception as exc:
        emit_json({'ok': False, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
