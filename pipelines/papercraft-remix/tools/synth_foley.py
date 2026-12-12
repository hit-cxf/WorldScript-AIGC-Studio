#!/usr/bin/env python3
"""synth_foley.py — Synthesize sparse, silky paper / Xuan-silk scroll unfolding foley from sound_events.json,
strictly muted inside every voice insert window from blueprint.json!
"""
from __future__ import annotations

import argparse
import json
import math
import os
import wave
import numpy as np

from _common import emit_json, load_blueprint, log

SR = 48000


def biquad_filter(x, b0, b1, b2, a1, a2):
    y = np.empty_like(x)
    z1 = z2 = 0.0
    for i in range(len(x)):
        xi = float(x[i])
        yi = b0 * xi + z1
        z1 = b1 * xi - a1 * yi + z2
        z2 = b2 * xi - a2 * yi
        y[i] = yi
    return y


def coeffs_bp(fc, Q, sr=SR):
    w0 = 2 * math.pi * min(fc, sr * 0.45) / sr
    alpha = math.sin(w0) / (2 * Q)
    a0 = 1 + alpha
    return alpha / a0, 0.0, -alpha / a0, -2 * math.cos(w0) / a0, (1 - alpha) / a0


def coeffs_lp(fc, Q=0.65, sr=SR):
    w0 = 2 * math.pi * min(fc, sr * 0.45) / sr
    c = math.cos(w0)
    alpha = math.sin(w0) / (2 * Q)
    a0 = 1 + alpha
    b1 = 1 - c
    return (b1 / 2) / a0, b1 / a0, (b1 / 2) / a0, -2 * c / a0, (1 - alpha) / a0


def coeffs_hp(fc, Q=0.7, sr=SR):
    w0 = 2 * math.pi * min(fc, sr * 0.45) / sr
    c = math.cos(w0)
    alpha = math.sin(w0) / (2 * Q)
    a0 = 1 + alpha
    b1 = -(1 + c)
    return ((1 + c) / 2) / a0, b1 / a0, ((1 + c) / 2) / a0, -2 * c / a0, (1 - alpha) / a0


def synth_paper_flap(size=0.5, up=True, seed=1, crisp=False):
    """Soft, silky paper/silk fold rustle (warm 2.1–2.4 kHz LP, zero harsh hiss)."""
    rng = np.random.default_rng(seed)
    pitch = (0.55 if crisp else 0.50) + rng.random() * 0.25
    bright = (0.88 - 0.22 * np.clip((size - 0.25) / 0.5, 0, 1)) * (1.0 if up else 0.88)
    fs = pitch * bright
    dur = (0.11 + 0.14 * (size ** 1.3)) * (pitch ** -0.28)
    n = int((dur + 0.015) * SR)
    t = np.arange(n, dtype=np.float64) / SR

    noise = rng.standard_normal(n)
    decay = np.exp(-t / (0.036 / math.sqrt(fs))) * 0.65 + np.exp(-t / (dur * 0.48)) * 0.35
    if not up:
        decay *= 1.0 - np.exp(-t / 0.026)
    g_step = max(1, int(0.00045 * SR))
    gate_pts = 0.40 + 2.6 * (rng.uniform(-1, 1, n // g_step + 2) ** 4)
    gate = np.interp(np.arange(n), np.arange(len(gate_pts)) * g_step, gate_pts)
    bed = noise * decay * gate

    grains = np.zeros(n, dtype=np.float64)
    n_grains = int(20 + 22 * size) if up else int(12 + 12 * size)
    for _ in range(n_grains):
        gt = rng.uniform(0.002, dur * 0.85)
        gi = int(gt * SR)
        tau = rng.uniform(0.0003, 0.0014) / math.sqrt(fs)
        gl = min(int(tau * 6 * SR), n - gi)
        if gl > 4:
            gt_arr = np.arange(gl) / SR
            env = np.minimum(1.0, gt_arr / 0.00012) * np.exp(-gt_arr / tau)
            grains[gi:gi + gl] += rng.standard_normal(gl) * env * 0.12

    lp_fc = 2400 if crisp else 2100
    y = 0.52 * biquad_filter(bed, *coeffs_bp(lp_fc * fs, 0.45))
    for fc, Q, gn in [(1200 * fs, 1.4, 0.28), (2350 * fs, 1.7, 0.12)]:
        y += gn * biquad_filter(grains, *coeffs_bp(fc, Q))
    y += 0.28 * grains

    y = biquad_filter(y, *coeffs_lp(lp_fc, 0.62))
    y = biquad_filter(y, *coeffs_lp(lp_fc, 0.62))
    y = biquad_filter(y, *coeffs_hp(380 * math.sqrt(fs), 0.7))

    att = np.clip(t / (0.004 if up else 0.007), 0, 1)
    att = att * att * (3 - 2 * att)
    tail = np.clip((dur - t) / (dur * 0.25), 0, 1)
    tail = tail * tail * (3 - 2 * tail)
    y *= att * tail
    pk = np.max(np.abs(y)) + 1e-9
    lvl = 0.072 * (0.85 + 0.15 * size) * (1.0 if up else 0.45)
    return y / pk * lvl


def build_foley_for_project(project_dir: str, bp: dict, events_path: str | None = None, out_path: str | None = None) -> dict:
    proj = os.path.abspath(project_dir)
    duration = float(bp['duration'])
    ev_path = os.path.abspath(events_path) if events_path else os.path.join(proj, 'media', 'sound_events.json')
    out_wav = os.path.abspath(out_path) if out_path else os.path.join(proj, 'media', 'audio', 'paper_foley.wav')
    os.makedirs(os.path.dirname(out_wav), exist_ok=True)

    events = []
    if os.path.exists(ev_path):
        with open(ev_path, 'r', encoding='utf-8') as f:
            events = json.load(f)

    mute_windows = [
        (float(ins['timeline_start']) - 0.40, float(ins['timeline_start']) + float(ins['dur']) + 0.40)
        for ins in (bp.get('inserts') or [])
    ]
    events.sort(key=lambda e: float(e.get('t', 0)))
    picked = []
    last_t = -9.0
    for e in events:
        t = float(e.get('t', 0))
        if t < 0.20 or t > duration - 0.35:
            continue
        if any(a <= t <= b for a, b in mute_windows):
            continue
        gap = 0.30 if (t < 3.6 or t > duration - 6.0) else 0.90
        if t - last_t >= gap:
            picked.append(e)
            last_t = t

    N = int(round(duration * SR))
    stereo = np.zeros((N, 2), dtype=np.float64)
    rng = np.random.default_rng(int(bp.get('seed', 1005)))
    crisp = bp.get('style_preset') in ('modern_stage', 'editorial_warm')
    for idx, e in enumerate(picked):
        buf = synth_paper_flap(size=float(e.get('size', 0.5)), up=bool(e.get('up', True)), seed=200 + idx, crisp=crisp)
        pos = int(float(e['t']) * SR)
        end = min(N, pos + len(buf))
        if end <= pos:
            continue
        pan = float(rng.uniform(-0.22, 0.22))
        l_gain = math.cos((pan + 1) * math.pi / 4)
        r_gain = math.sin((pan + 1) * math.pi / 4)
        stereo[pos:end, 0] += buf[:end - pos] * l_gain
        stereo[pos:end, 1] += buf[:end - pos] * r_gain

    stereo = np.clip(stereo, -0.95, 0.95)
    pcm = (stereo * 32767.0).astype(np.int16)
    with wave.open(out_wav, 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    log(f'[synth_foley] Synthesized {len(picked)} flaps (from {len(events)} raw, muted {len(mute_windows)} voice windows) -> {out_wav}')
    return {
        'ok': True,
        'foleyWav': out_wav,
        'durationSec': round(duration, 2),
        'rawEventCount': len(events),
        'pickedFlapCount': len(picked),
        'mutedVoiceWindows': len(mute_windows),
    }


def main():
    ap = argparse.ArgumentParser(description='Synthesize sparse silky paper-fold foley')
    ap.add_argument('--project', required=True)
    ap.add_argument('--blueprint', default=None)
    ap.add_argument('--events', default=None)
    ap.add_argument('--out', default=None)
    args = ap.parse_args()
    try:
        bp, _ = load_blueprint(args.project, args.blueprint)
        res = build_foley_for_project(args.project, bp, args.events, args.out)
        emit_json(res)
    except Exception as exc:
        emit_json({'ok': False, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
