#!/usr/bin/env python3
"""Shared utilities for WorldScript AIGC Studio papercraft-remix CLI tools:
- Strict stdout JSON emitter (progress logs -> stderr)
- Blueprint loader & validator
- Canonical media_manifest.json atomic updater aligned with docs/API_CONTRACT.md Section 7.2
- Font path auto-discovery on macOS
"""
from __future__ import annotations

import datetime as dt
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
from typing import Any

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
PIPELINE_DIR = os.path.dirname(TOOLS_DIR)
WORLD_DIR = os.path.join(PIPELINE_DIR, 'world')

VALID_PRESETS = {'song_mudgold', 'song_qinglv', 'tang_crimson', 'modern_stage', 'editorial_warm'}
STATUS_RANK = {'discarded': 0, 'downloaded': 1, 'purified': 2, 'stylized': 3, 'mounted': 4}


def log(msg: str) -> None:
    """Write human-readable progress to stderr so stdout stays pure JSON."""
    print(msg, file=sys.stderr, flush=True)


def emit_json(payload: dict[str, Any], exit_code: int = 0) -> None:
    print(json.dumps(payload, ensure_ascii=False, indent=2), flush=True)
    if exit_code:
        sys.exit(exit_code)


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')


def run_cmd(cmd: list[str], cwd: str | None = None, check: bool = True, timeout: float | None = None) -> subprocess.CompletedProcess:
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    if check and proc.returncode != 0:
        err_tail = (proc.stderr or proc.stdout or '')[-1800:]
        log(f"CMD FAILED ({proc.returncode}): {' '.join(cmd)}\n{err_tail}")
        raise RuntimeError(f"Command failed ({proc.returncode}): {cmd[0]}: {err_tail.strip()[:400]}")
    return proc


def ffprobe_info(path: str) -> dict[str, Any]:
    if not os.path.exists(path):
        return {}
    proc = run_cmd([
        'ffprobe', '-v', 'quiet', '-print_format', 'json',
        '-show_format', '-show_streams', path,
    ], check=False)
    if proc.returncode != 0:
        return {}
    try:
        data = json.loads(proc.stdout)
    except Exception:
        return {}
    fmt = data.get('format', {})
    streams = data.get('streams', [])
    v_stream = next((s for s in streams if s.get('codec_type') == 'video'), None)
    a_stream = next((s for s in streams if s.get('codec_type') == 'audio'), None)
    dur = float(fmt.get('duration') or (v_stream or a_stream or {}).get('duration') or 0.0)
    out = {
        'durationSec': round(dur, 3),
        'sizeBytes': int(fmt.get('size') or os.path.getsize(path)),
        'bitRate': int(fmt.get('bit_rate') or 0),
        'hasVideo': v_stream is not None,
        'hasAudio': a_stream is not None,
    }
    if v_stream:
        out['width'] = int(v_stream.get('width') or 0)
        out['height'] = int(v_stream.get('height') or 0)
        out['codecVideo'] = v_stream.get('codec_name')
        out['pixFmt'] = v_stream.get('pix_fmt')
        out['rFrameRate'] = v_stream.get('r_frame_rate')
        out['colorSpace'] = v_stream.get('color_space')
    if a_stream:
        out['codecAudio'] = a_stream.get('codec_name')
        out['sampleRate'] = int(a_stream.get('sample_rate') or 0)
        out['channels'] = int(a_stream.get('channels') or 0)
    return out


def resolve_project_path(project_dir: str, rel_or_abs: str) -> str:
    if not rel_or_abs:
        return ''
    if os.path.isabs(rel_or_abs):
        return os.path.abspath(rel_or_abs)
    return os.path.abspath(os.path.join(project_dir, rel_or_abs))


def load_blueprint(project_dir: str, blueprint_path: str | None = None) -> tuple[dict[str, Any], list[str]]:
    bp_file = os.path.abspath(blueprint_path) if blueprint_path else os.path.join(os.path.abspath(project_dir), 'blueprint.json')
    if not os.path.exists(bp_file):
        raise FileNotFoundError(f'blueprint.json not found at {bp_file}')
    with open(bp_file, 'r', encoding='utf-8') as f:
        bp = json.load(f)

    warnings: list[str] = []
    if not bp.get('title'):
        bp['title'] = '未命名立体书长卷'
        warnings.append('Missing title; defaulted.')
    preset = bp.get('style_preset', 'song_mudgold')
    if preset not in VALID_PRESETS:
        warnings.append(f'Unknown style_preset "{preset}"; falling back to song_mudgold.')
        bp['style_preset'] = 'song_mudgold'
    dur = float(bp.get('duration') or 0)
    if dur < 4.0:
        raise ValueError(f'Invalid blueprint duration: {dur} (must be >= 4.0s)')
    bp['duration'] = dur
    bp['fps'] = int(bp.get('fps') or 30)
    bp['seed'] = int(bp.get('seed') or 1005)
    fmts = bp.get('formats') or ['16x9']
    bp['formats'] = [x for x in fmts if x in ('16x9', '9x16')] or ['16x9']
    if not bp.get('output_basename'):
        safe = re.sub(r'[^\w\u4e00-\u9fff-]+', '_', bp['title']).strip('_') or 'papercraft_film'
        bp['output_basename'] = safe
    bp.setdefault('world', {})
    bp.setdefault('camera_keys', [
        {'t': 0.0, 'hero_x': -60.0, 'cam_x': -54.0, 'mode': 'walk'},
        {'t': dur, 'hero_x': 60.0, 'cam_x': 62.0, 'mode': 'pause'},
    ])
    bp.setdefault('chapters', [])
    bp.setdefault('inserts', [])
    bp.setdefault('audio', {})
    return bp, warnings


def derive_source_id(url: str = '', local_path: str = '', explicit: str = '') -> str:
    """Deterministic sourceId so multiple --download-sections from the same video stack under ONE source card!"""
    if explicit:
        return explicit.strip()
    if url:
        m_yt = re.search(r'(?:youtube\.com/(?:watch\?v=|shorts/|embed/)|youtu\.be/)([A-Za-z0-9_-]{11})', url)
        if m_yt:
            return f'yt_{m_yt.group(1)}'
        m_bi = re.search(r'(BV[0-9A-Za-z]{10})', url)
        if m_bi:
            return f'bili_{m_bi.group(1)}'
        h = hashlib.sha1(url.encode('utf-8')).hexdigest()[:10]
        return f'src_{h}'
    if local_path:
        h = hashlib.sha1(os.path.abspath(local_path).encode('utf-8')).hexdigest()[:8]
        stem = re.sub(r'[^A-Za-z0-9_-]+', '_', os.path.splitext(os.path.basename(local_path))[0])[:18]
        return f'local_{stem}_{h}'
    return 'local_unknown'


def _manifest_path(project_dir: str) -> str:
    return os.path.join(os.path.abspath(project_dir), 'media_manifest.json')


def load_manifest(project_dir: str) -> dict[str, Any]:
    path = _manifest_path(project_dir)
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get('sources'), list):
                return data
        except Exception:
            pass
    return {'version': '1.0', 'updatedAt': utc_now(), 'sources': []}


def save_manifest(project_dir: str, manifest: dict[str, Any]) -> str:
    os.makedirs(project_dir, exist_ok=True)
    manifest['version'] = '1.0'
    manifest['updatedAt'] = utc_now()
    path = _manifest_path(project_dir)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)
    return path


def upsert_manifest_source(project_dir: str, source: dict[str, Any]) -> dict[str, Any]:
    """Upsert a source entry into media_manifest.json preserving existing clips[]."""
    manifest = load_manifest(project_dir)
    sid = source['sourceId']
    existing = next((s for s in manifest['sources'] if s.get('sourceId') == sid), None)
    if existing is None:
        rec = {
            'sourceId': sid,
            'title': source.get('title') or sid,
            'platform': source.get('platform') or 'local',
            'url': source.get('url') or '',
            'localPath': os.path.abspath(source['localPath']) if source.get('localPath') else '',
            'thumbnailPath': os.path.abspath(source['thumbnailPath']) if source.get('thumbnailPath') else '',
            'durationSec': float(source.get('durationSec') or 0.0),
            'type': source.get('type') or 'video',
            'downloadedAt': source.get('downloadedAt') or utc_now(),
            'clips': list(source.get('clips') or []),
        }
        if source.get('audioStats'):
            rec['audioStats'] = source['audioStats']
        manifest['sources'].append(rec)
    else:
        for k in ('title', 'platform', 'url', 'type', 'audioStats'):
            if source.get(k):
                existing[k] = source[k]
        if source.get('localPath') and not existing.get('localPath'):
            existing['localPath'] = os.path.abspath(source['localPath'])
        if source.get('thumbnailPath'):
            existing['thumbnailPath'] = os.path.abspath(source['thumbnailPath'])
        if source.get('durationSec') and float(source['durationSec']) > float(existing.get('durationSec') or 0):
            existing['durationSec'] = float(source['durationSec'])
        rec = existing
    save_manifest(project_dir, manifest)
    return rec


def upsert_manifest_clip(
    project_dir: str,
    source_id: str,
    clip: dict[str, Any],
    fallback_source: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Upsert a clip inside its parent sourceId's clips[] array (never duplicates source cards)."""
    manifest = load_manifest(project_dir)
    # Also try matching by rawPath if source_id wasn't found
    src = next((s for s in manifest['sources'] if s.get('sourceId') == source_id), None)
    raw_abs = os.path.abspath(clip['rawPath']) if clip.get('rawPath') else ''
    if src is None and raw_abs:
        for s in manifest['sources']:
            if s.get('localPath') == raw_abs or any(c.get('rawPath') == raw_abs for c in s.get('clips', [])):
                src = s
                break
    if src is None:
        fb = fallback_source or {}
        fb_dur = float(fb.get('durationSec') or 0.0)
        if fb_dur <= 0 and raw_abs and os.path.exists(raw_abs):
            fb_dur = float(ffprobe_info(raw_abs).get('durationSec') or 0.0)
        src = {
            'sourceId': source_id,
            'title': fb.get('title') or os.path.basename(raw_abs) or source_id,
            'platform': fb.get('platform') or 'local',
            'url': fb.get('url') or '',
            'localPath': os.path.abspath(fb['localPath']) if fb.get('localPath') else raw_abs,
            'thumbnailPath': os.path.abspath(fb['thumbnailPath']) if fb.get('thumbnailPath') else '',
            'durationSec': fb_dur,
            'type': fb.get('type') or 'video',
            'downloadedAt': utc_now(),
            'clips': [],
        }
        manifest['sources'].append(src)

    clips = src.setdefault('clips', [])
    cid = clip['clipId']
    existing = next((c for c in clips if c.get('clipId') == cid), None)
    abs_fields = ('filePath', 'rawPath', 'audioPath', 'thumbnailPath', 'mountPath')
    norm = dict(clip)
    for af in abs_fields:
        if norm.get(af):
            norm[af] = os.path.abspath(norm[af])

    if existing is None:
        clips.append(norm)
        rec = norm
    else:
        old_status = existing.get('status', 'downloaded')
        new_status = norm.get('status', old_status)
        if STATUS_RANK.get(new_status, 0) < STATUS_RANK.get(old_status, 0) and new_status != 'discarded':
            norm['status'] = old_status
        for k, v in norm.items():
            if v is not None and v != '':
                existing[k] = v
        rec = existing

    save_manifest(project_dir, manifest)
    return rec


def find_macos_font(kind: str) -> str:
    """Resolve macOS Chinese calligraphy/editorial font files cleanly with fallback."""
    patterns = {
        'xingkai': [
            '/System/Library/AssetsV2/com_apple_MobileAsset_Font8/*/AssetData/Xingkai.ttc',
            '/Library/Fonts/Xingkai.ttc',
        ],
        'fangsong': [
            '/System/Library/AssetsV2/com_apple_MobileAsset_Font8/*/AssetData/STFANGSO.ttf',
            '/System/Library/Fonts/Supplemental/Songti.ttc',
        ],
        'baoli': [
            '/System/Library/AssetsV2/com_apple_MobileAsset_Font8/*/AssetData/Baoli.ttc',
            '/System/Library/Fonts/Supplemental/Songti.ttc',
        ],
        'songti': [
            '/System/Library/Fonts/Supplemental/Songti.ttc',
            '/System/Library/AssetsV2/com_apple_MobileAsset_Font8/*/AssetData/Songti.ttc',
        ],
        'pingfang': [
            '/System/Library/AssetsV2/com_apple_MobileAsset_Font8/*/AssetData/PingFang.ttc',
            '/System/Library/Fonts/PingFang.ttc',
        ],
    }
    for pat in patterns.get(kind, []) + patterns['songti']:
        matches = glob.glob(pat)
        if matches and os.path.exists(matches[0]):
            return matches[0]
    return ''
