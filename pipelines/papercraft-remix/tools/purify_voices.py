#!/usr/bin/env python3
"""purify_voices.py — Batch / selective Meta Demucs (htdemucs on Apple Silicon MPS) vocal purification.
Extracts +-1.0s context-padded archival audio from blueprint.json inserts[], runs htdemucs vocals stem,
trims to exact sync duration with warm broadcast EQ, and updates media_manifest.json.
Supports --only cid1,cid2 for ultra-fast surgical multi-turn edits!
"""
from __future__ import annotations

import argparse
import os
import sys
import wave
import numpy as np

from _common import (
    derive_source_id, emit_json, load_blueprint, log,
    resolve_project_path, run_cmd, upsert_manifest_clip,
)

SR_OUT = 48000


def analyze_vocal_wav(wav_path: str, expected_dur: float, threshold_db: float = -35.0, merge_gap_sec: float = 0.25) -> dict:
    """Fast (~10ms) 20ms-window NumPy RMS speech-block telemetry on a purified vocal WAV."""
    if not os.path.exists(wav_path):
        return {}
    with wave.open(wav_path, 'rb') as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        n = wf.getnframes()
        raw = np.frombuffer(wf.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    if ch > 1:
        mono = raw.reshape(-1, ch).mean(axis=1)
    else:
        mono = raw
    dur = len(mono) / float(sr) if sr else expected_dur
    if len(mono) == 0:
        return {
            'rmsDb': -96.0, 'peakDb': -96.0, 'activeVocalSec': 0.0,
            'activeVocalRatio': 0.0, 'speechBlocks': [], 'warnings': ['mostly_silent'],
        }

    rms_all = float(np.sqrt(np.mean(mono * mono) + 1e-12))
    peak_all = float(np.max(np.abs(mono)) + 1e-12)
    rms_db = round(20.0 * float(np.log10(rms_all)), 2)
    peak_db = round(20.0 * float(np.log10(peak_all)), 2)

    win_sec = 0.02
    win = max(1, int(sr * win_sec))
    n_win = len(mono) // win
    if n_win == 0:
        return {
            'rmsDb': rms_db, 'peakDb': peak_db, 'activeVocalSec': 0.0,
            'activeVocalRatio': 0.0, 'speechBlocks': [], 'warnings': ['mostly_silent'],
        }
    frames = mono[:n_win * win].reshape(n_win, win)
    win_rms = np.sqrt(np.mean(frames * frames, axis=1) + 1e-12)
    win_db = 20.0 * np.log10(win_rms)
    active = win_db > threshold_db

    # Extract contiguous active segments and merge gaps < merge_gap_sec
    raw_blocks: list[list[float]] = []
    in_seg = False
    seg_start = 0.0
    for i, flag in enumerate(active):
        t0 = i * win_sec
        if flag and not in_seg:
            in_seg = True
            seg_start = t0
        elif not flag and in_seg:
            in_seg = False
            raw_blocks.append([seg_start, t0])
    if in_seg:
        raw_blocks.append([seg_start, min(dur, n_win * win_sec)])

    merged: list[list[float]] = []
    for a, b in raw_blocks:
        if merged and (a - merged[-1][1]) < merge_gap_sec:
            merged[-1][1] = b
        else:
            merged.append([a, b])

    # Drop sub-60ms impulse clicks unless nothing else exists
    filtered = [blk for blk in merged if (blk[1] - blk[0]) >= 0.06] or merged
    speech_blocks = [{'startSec': round(a, 2), 'endSec': round(b, 2)} for a, b in filtered]
    active_sec = round(sum(b - a for a, b in filtered), 2)
    ratio = round(active_sec / max(dur, 1e-3), 3)

    clip_warnings: list[str] = []
    if ratio < 0.25:
        clip_warnings.append('mostly_silent')
    if speech_blocks and speech_blocks[0]['startSec'] < 0.08:
        clip_warnings.append('possible_start_clip')
    if speech_blocks and speech_blocks[-1]['endSec'] > (dur - 0.08):
        clip_warnings.append('possible_end_clip')

    return {
        'rmsDb': rms_db,
        'peakDb': peak_db,
        'activeVocalSec': active_sec,
        'activeVocalRatio': ratio,
        'speechBlocks': speech_blocks,
        'warnings': clip_warnings,
    }


def main():
    ap = argparse.ArgumentParser(description='Demucs vocal purification for blueprint inserts')
    ap.add_argument('--project', required=True)
    ap.add_argument('--blueprint', default=None)
    ap.add_argument('--only', default='', help='Comma-separated insert IDs to purify (surgical edit)')
    ap.add_argument('--force', action='store_true', help='Re-run even if output WAV already exists')
    ap.add_argument('--shifts', type=int, default=2, help='Demucs shifts (2=production, 1=fast)')
    args = ap.parse_args()

    proj = os.path.abspath(args.project)
    try:
        bp, warnings = load_blueprint(proj, args.blueprint)
        inserts = bp.get('inserts') or []
        only_set = {x.strip() for x in args.only.split(',') if x.strip()}
        active = [ins for ins in inserts if not only_set or ins['id'] in only_set]

        work_dir = os.path.join(proj, 'media', 'vocal_sep')
        raw_dir = os.path.join(work_dir, 'raw_padded')
        sep_dir = os.path.join(work_dir, 'separated')
        out_dir = os.path.join(proj, 'media', 'styled_clips')
        os.makedirs(raw_dir, exist_ok=True)
        os.makedirs(sep_dir, exist_ok=True)
        os.makedirs(out_dir, exist_ok=True)

        if not active:
            emit_json({'ok': True, 'purified': [], 'skipped': [], 'message': 'No matching inserts in blueprint.json'})
            return

        need_demucs = []
        direct_only = []
        skipped = []
        pad_info = {}

        for ins in active:
            cid = ins['id']
            src_abs = resolve_project_path(proj, ins['src'])
            ss = float(ins['ss'])
            dur = float(ins['dur'])
            out_wav = os.path.join(out_dir, f'{cid}_voice_pure.wav')
            if not args.force and not only_set and os.path.exists(out_wav):
                telem = analyze_vocal_wav(out_wav, dur)
                skipped.append({'clipId': cid, 'audioPath': out_wav, 'durationSec': round(dur, 2), **telem})
                continue
            if not os.path.exists(src_abs):
                raise FileNotFoundError(f'Insert "{cid}" source file not found: {src_abs}')
            pad_pre = min(1.0, max(0.0, ss))
            pad_post = 1.0
            padded_wav = os.path.join(raw_dir, f'{cid}.wav')
            run_cmd([
                'ffmpeg', '-y', '-loglevel', 'error',
                '-ss', f'{ss - pad_pre:.3f}', '-t', f'{dur + pad_pre + pad_post:.3f}',
                '-i', src_abs, '-vn', '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le',
                padded_wav,
            ])
            pad_info[cid] = (pad_pre, dur, src_abs, padded_wav, out_wav, ins)
            if ins.get('use_demucs', True):
                need_demucs.append(cid)
            else:
                direct_only.append(cid)
            log(f'[purify_voices] Extracted padded raw audio for {cid} (ss={ss:.2f}, dur={dur:.2f}s)')

        device_used = 'none'
        if need_demucs:
            import torch
            import soundfile as sf
            from demucs.pretrained import get_model
            from demucs.apply import apply_model

            device_used = 'mps' if torch.backends.mps.is_available() else 'cpu'
            log(f'[purify_voices] Loading Meta Demucs htdemucs on {device_used} for {len(need_demucs)} clip(s) ...')
            model = get_model('htdemucs')
            model.to(device_used)
            model.eval()
            voc_idx = model.sources.index('vocals')

            for cid in need_demucs:
                _, _, _, padded_wav, _, _ = pad_info[cid]
                audio, sr = sf.read(padded_wav, dtype='float32', always_2d=True)
                if audio.shape[1] == 1:
                    audio = np.repeat(audio, 2, axis=1)
                wav_t = torch.from_numpy(audio.T).unsqueeze(0).to(device_used)
                ref = wav_t.mean(1, keepdim=True)
                mu = ref.mean(-1, keepdim=True)
                sigma = ref.std(-1, keepdim=True).clamp(min=1e-5)
                wav_norm = (wav_t - mu) / sigma
                with torch.no_grad():
                    sources = apply_model(model, wav_norm, shifts=args.shifts, split=True, overlap=0.25, progress=False)[0]
                vocals = (sources[voc_idx] * sigma[0] + mu[0]).cpu().numpy().T
                voc_path = os.path.join(sep_dir, f'{cid}_vocals_raw.wav')
                sf.write(voc_path, np.clip(vocals, -0.99, 0.99), sr, subtype='PCM_16')
                log(f'[purify_voices] Demucs vocals isolated -> {voc_path}')

        purified = []
        for cid in need_demucs + direct_only:
            pad_pre, dur, src_abs, padded_wav, out_wav, ins = pad_info[cid]
            in_wav = os.path.join(sep_dir, f'{cid}_vocals_raw.wav') if cid in need_demucs else padded_wav
            fade_out_st = max(0.05, dur - 0.35)
            fade_in_d = min(0.18, dur * 0.2)
            fade_out_d = min(0.35, dur * 0.25)
            af = (
                f'highpass=f=85,lowpass=f=12000,'
                f'afftdn=nr=9:nf=-40:tn=1,'
                f'equalizer=f=2600:width_type=q:width=1.2:g=1.4,'
                f'loudnorm=I=-16.5:TP=-2.0:LRA=9,'
                f'afade=t=in:st=0:d={fade_in_d:.2f},afade=t=out:st={fade_out_st:.2f}:d={fade_out_d:.2f}'
            )
            run_cmd([
                'ffmpeg', '-y', '-loglevel', 'error',
                '-ss', f'{pad_pre:.3f}', '-t', f'{dur:.3f}',
                '-i', in_wav, '-ac', '2', '-ar', str(SR_OUT), '-af', af, out_wav,
            ])
            sid = derive_source_id(local_path=src_abs, explicit=ins.get('source_id', ''))
            upsert_manifest_clip(proj, sid, {
                'clipId': cid,
                'label': ins.get('meta') or cid,
                'startSec': round(float(ins['ss']), 2),
                'endSec': round(float(ins['ss']) + dur, 2),
                'quote': ins.get('quote', ''),
                'status': 'purified',
                'rawPath': src_abs,
                'filePath': src_abs,
                'audioPath': out_wav,
            })
            telem = analyze_vocal_wav(out_wav, dur)
            purified.append({'clipId': cid, 'audioPath': out_wav, 'durationSec': round(dur, 2), 'demucs': cid in need_demucs, **telem})
            log(f'[purify_voices] Mastered pure vocal -> {out_wav} (rms={telem.get("rmsDb")}dB, active={telem.get("activeVocalSec")}s/{dur:.2f}s, blocks={len(telem.get("speechBlocks", []))}, warn={telem.get("warnings")})')

        emit_json({
            'ok': True,
            'device': device_used,
            'purified': purified,
            'skipped': skipped,
            'warnings': warnings,
        })
    except Exception as exc:
        emit_json({'ok': False, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
