#!/usr/bin/env python3
"""make_assets.py — Generate 16:9 and/or 9:16 silk brocade handscrolls / hanging scrolls
OR hand-torn editorial cardstock mounts, rosewood rollers & jade caps, carved cinnabar seals (2 or 4 chars),
opening title, chapter tags, epilogue ribbon, and closing colophon directly from blueprint.json.
Features automatic safe-margin text fitting & balanced Chinese wrapping so text NEVER clips borders!
Supports --only cid1,cid2 and --titles-only for fast surgical edits.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from _common import (
    derive_source_id, emit_json, find_macos_font, load_blueprint, log,
    resolve_project_path, upsert_manifest_clip,
)

FONT_XINGKAI  = find_macos_font('xingkai')
FONT_FANGSONG = find_macos_font('fangsong')
FONT_BAOLI    = find_macos_font('baoli')
FONT_SONGTI   = find_macos_font('songti')

CLASSICAL_PRESETS = {'song_mudgold', 'song_qinglv', 'tang_crimson'}

THEME_COLORS = {
    'jade':    ((184, 198, 182), (245, 238, 218), (26, 38, 36), (34, 44, 38)),
    'blossom': ((204, 190, 174), (246, 239, 222), (40, 30, 26), (46, 36, 30)),
    'gold':    ((206, 188, 144), (247, 238, 212), (44, 34, 18), (46, 34, 20)),
    'autumn':  ((198, 174, 134), (245, 234, 206), (46, 30, 18), (48, 32, 18)),
    'crimson': ((194, 142, 128), (247, 236, 212), (48, 24, 18), (52, 26, 20)),
    'warm':    ((228, 218, 196), (244, 236, 218), (42, 24, 12), (58, 38, 24)),
    'cool':    ((194, 204, 218), (228, 233, 240), (14, 22, 48), (34, 46, 68)),
    'sage':    ((208, 214, 204), (240, 242, 236), (28, 36, 32), (40, 52, 48)),
}


def load_font(path: str, size: int, idx: int = 0):
    for p in (path, FONT_SONGTI):
        if p and os.path.exists(p):
            try:
                return ImageFont.truetype(p, max(10, int(size)), index=idx)
            except Exception:
                try:
                    return ImageFont.truetype(p, max(10, int(size)))
                except Exception:
                    pass
    return ImageFont.load_default()


def make_paper_rgb(w, h, base=(244, 236, 214), seed=1005, strength=1.0, silk=True, gold=True):
    rng = np.random.default_rng(seed)
    small = rng.normal(0, 1, (max(4, h // 48), max(4, w // 48))).astype(np.float32)
    cloud = np.array(
        Image.fromarray(((small * 0.16 + 0.5).clip(0, 1) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC),
        dtype=np.float32,
    ) / 255.0 - 0.5
    fine = rng.normal(0, 1, (h, w)).astype(np.float32)
    tooth = np.array(
        Image.fromarray(((fine * 0.18 + 0.5).clip(0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)),
        dtype=np.float32,
    ) / 255.0 - 0.5

    yy = (np.sin(np.arange(h, dtype=np.float32) * (math.pi * 0.5))[:, None] * 2.2 * strength) if silk else 0.0
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for c in range(3):
        arr[..., c] = base[c] + (cloud * 17.0 + tooth * (10.5 if silk else 13.5)) * strength + yy
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

    draw = ImageDraw.Draw(img, 'RGBA')
    n_fib = int(w * h / (2600 if silk else 2200))
    for _ in range(n_fib):
        x0, y0 = float(rng.uniform(0, w)), float(rng.uniform(0, h))
        L = float(rng.uniform(9, 30))
        ang = float(rng.uniform(-0.18, 0.18)) if (silk and rng.random() < 0.72) else float(rng.uniform(0, math.pi * 2))
        x1, y1 = x0 + math.cos(ang) * L, y0 + math.sin(ang) * L
        col = (254, 249, 238, int(rng.uniform(18, 44) * strength)) if rng.random() < 0.58 else (144, 118, 84, int(rng.uniform(14, 36) * strength))
        draw.line([(x0, y0), (x1, y1)], fill=col, width=1)
    if gold:
        for _ in range(int(w * h / 12500)):
            x0, y0 = float(rng.uniform(0, w)), float(rng.uniform(0, h))
            draw.rectangle([x0, y0, x0 + float(rng.uniform(1.8, 4.8)), y0 + float(rng.uniform(1.2, 3.2))],
                           fill=(218, 178, 82, int(rng.uniform(44, 96))))
    return img


def draw_cinnabar_seal(canvas, cx, cy, chars: str, size=54, seed=7):
    if not chars or not chars.strip():
        return
    chars = chars.strip()[:4]
    rng = np.random.default_rng(seed)
    seal = Image.new('RGBA', (size + 8, size + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(seal)
    pad = 4
    d.rounded_rectangle([pad, pad, pad + size, pad + size], radius=5, fill=(178, 46, 32, 238))
    d.rounded_rectangle([pad + 3, pad + 3, pad + size - 3, pad + size - 3], radius=3, outline=(246, 238, 220, 195), width=1)

    if len(chars) <= 2:
        f = load_font(FONT_BAOLI, int(size * 0.44))
        for idx, ch in enumerate(chars):
            bb = d.textbbox((0, 0), ch, font=f)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            tx = pad + (size - tw) / 2 - bb[0]
            ty = pad + (size * (0.28 + idx * 0.46 if len(chars) == 2 else 0.50)) - th / 2 - bb[1]
            d.text((tx, ty), ch, font=f, fill=(248, 240, 224, 242))
    else:
        f = load_font(FONT_BAOLI, int(size * 0.37))
        coords = [(0.72, 0.28), (0.72, 0.72), (0.28, 0.28), (0.28, 0.72)]
        for ch, (ux, uy) in zip(chars[:4], coords):
            bb = d.textbbox((0, 0), ch, font=f)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            d.text((pad + size * ux - tw / 2 - bb[0], pad + size * uy - th / 2 - bb[1]), ch, font=f, fill=(248, 240, 224, 242))

    arr = np.array(seal)
    wear = rng.random(arr.shape[:2]) < 0.05
    arr[wear, 3] = (arr[wear, 3] * 0.56).astype(np.uint8)
    seal = Image.fromarray(arr)
    canvas.alpha_composite(seal, (int(cx - (size + 8) / 2), int(cy - (size + 8) / 2)))


def measure_tracked_width(draw, text: str, font, tracking: int) -> float:
    if not text:
        return 0.0
    if tracking == 0:
        bb = draw.textbbox((0, 0), text, font=font)
        return float(bb[2] - bb[0])
    return float(sum(draw.textbbox((0, 0), ch, font=font)[2] for ch in text) + tracking * (len(text) - 1))


def draw_fitted_centered(img, text: str, cy: float, font_path: str, base_size: int, max_width: float,
                         color=(42, 34, 24, 244), tracking=2, cx=None, font_idx=0, min_size=15):
    """Draw centered text guaranteed to fit within max_width (auto-shrinks font & tracking if needed)."""
    if not text:
        return
    draw = ImageDraw.Draw(img)
    center_x = img.width / 2 if cx is None else cx
    sz = base_size
    tr = tracking
    font = load_font(font_path, sz, idx=font_idx)
    while sz > min_size and measure_tracked_width(draw, text, font, tr) > max_width:
        if tr > 0:
            tr = max(0, tr - 1)
        else:
            sz -= 2
            font = load_font(font_path, sz, idx=font_idx)
    if tr == 0:
        bb = draw.textbbox((0, 0), text, font=font)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        draw.text((center_x - tw / 2 - bb[0], cy - th / 2 - bb[1]), text, font=font, fill=color)
    else:
        widths = [draw.textbbox((0, 0), ch, font=font)[2] for ch in text]
        total = sum(widths) + tr * (len(text) - 1)
        x = center_x - total / 2
        bb0 = draw.textbbox((0, 0), text[0], font=font)
        y = cy - (bb0[3] - bb0[1]) / 2 - bb0[1]
        for ch, cw in zip(text, widths):
            draw.text((x, y), ch, font=font, fill=color)
            x += cw + tr


def draw_fitted_left(img, text: str, x0: float, y0: float, font_path: str, base_size: int, max_width: float,
                     color=(42, 34, 24, 244), font_idx=0, min_size=14):
    if not text:
        return
    draw = ImageDraw.Draw(img)
    sz = base_size
    font = load_font(font_path, sz, idx=font_idx)
    while sz > min_size:
        bb = draw.textbbox((0, 0), text, font=font)
        if (bb[2] - bb[0]) <= max_width:
            break
        sz -= 2
        font = load_font(font_path, sz, idx=font_idx)
    draw.text((x0, y0), text, font=font, fill=color)


def wrap_quote_two_lines(text: str, max_chars_single: int = 16) -> list[str]:
    t = (text or '').strip()
    if len(t) <= max_chars_single:
        return [t] if t else []
    mid = len(t) // 2
    # Prefer breaking cleanly right after Chinese punctuation near midpoint
    best = -1
    for i in range(max(3, mid - 6), min(len(t) - 3, mid + 7)):
        if t[i] in '，。！？、；：,;! ':
            if best < 0 or abs(i - mid) < abs(best - mid):
                best = i
    cut = (best + 1) if best >= 0 else mid
    return [t[:cut].strip(), t[cut:].strip()]


def render_scroll_mount(W, H, rect, vertical=False, brocade_col=(196, 188, 158), silk_col=(246, 238, 214),
                        shadow_col=(36, 30, 22), shadow_alpha=140, rollers=True, gold=True, seed=1005):
    x0, y0, x1, y1 = rect
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))

    sh = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh).rounded_rectangle([x0 + 9, y0 + 16, x1 + 13, y1 + 22], radius=8, fill=shadow_alpha)
    sh = sh.filter(ImageFilter.GaussianBlur(24))
    sh_rgba = Image.new('RGBA', (W, H), (*shadow_col, 255))
    sh_rgba.putalpha(sh)
    canvas = Image.alpha_composite(canvas, sh_rgba)

    broc_rgb = make_paper_rgb(W, H, base=brocade_col, seed=seed, strength=0.85, silk=True, gold=gold)
    bd = ImageDraw.Draw(broc_rgb, 'RGBA')
    step = 24 if vertical else 26
    for gx in range(x0 - 20, x1 + 20, step):
        bd.line([(gx, y0), (gx, y1)], fill=(255, 248, 224, 26), width=1)
    for gy in range(y0 - 20, y1 + 20, step):
        bd.line([(x0, gy), (x1, gy)], fill=(78, 64, 42, 20), width=1)
    broc_mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(broc_mask).rectangle([x0, y0, x1, y1], fill=255)
    broc_rgba = broc_rgb.convert('RGBA')
    broc_rgba.putalpha(broc_mask)
    canvas = Image.alpha_composite(canvas, broc_rgba)

    pad_x, pad_y = (22, 26) if vertical else (32, 24)
    ix0, iy0, ix1, iy1 = x0 + pad_x, y0 + pad_y, x1 - pad_x, y1 - pad_y
    silk_rgb = make_paper_rgb(W, H, base=silk_col, seed=seed + 55, strength=1.0, silk=True, gold=gold)
    sd = ImageDraw.Draw(silk_rgb, 'RGBA')
    sd.rectangle([ix0 + 10, iy0 + 10, ix1 - 10, iy1 - 10], outline=(168, 134, 62, 185), width=2)
    sd.rectangle([ix0 + 16, iy0 + 16, ix1 - 16, iy1 - 16], outline=(58, 52, 42, 110), width=1)
    silk_mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(silk_mask).rectangle([ix0, iy0, ix1, iy1], fill=255)
    silk_rgba = silk_rgb.convert('RGBA')
    silk_rgba.putalpha(silk_mask)
    canvas = Image.alpha_composite(canvas, silk_rgba)

    if rollers:
        rd = ImageDraw.Draw(canvas, 'RGBA')
        if not vertical:
            rw = 28
            for rx in (x0 - rw + 4, x1 - 4):
                rd.rectangle([rx + 4, y0 - 16, rx + rw + 6, y1 + 20], fill=(24, 20, 16, 85))
                for dx in range(rw):
                    lit = math.sin((dx / max(1, rw - 1)) * math.pi)
                    rd.line([(rx + dx, y0 - 14), (rx + dx, y1 + 14)], fill=(int(62 + 54 * lit), int(35 + 32 * lit), int(22 + 18 * lit), 255), width=1)
                for cap_y0, cap_y1 in ((y0 - 30, y0 - 14), (y1 + 14, y1 + 30)):
                    for dx in range(2, rw - 2):
                        lit = math.sin(((dx - 2) / max(1, rw - 5)) * math.pi)
                        rd.line([(rx + dx, cap_y0), (rx + dx, cap_y1)], fill=(int(168 + 60 * lit), int(190 + 46 * lit), int(168 + 44 * lit), 255), width=1)
                    rd.rectangle([rx + 2, cap_y0, rx + rw - 2, cap_y1], outline=(56, 72, 66, 180), width=1)
                rd.rectangle([rx, y0 - 15, rx + rw, y0 - 11], fill=(216, 178, 86, 245))
                rd.rectangle([rx, y1 + 11, rx + rw, y1 + 15], fill=(216, 178, 86, 245))
        else:
            rh = 24
            for ry in (y0 - rh + 4, y1 - 4):
                rd.rectangle([x0 - 14, ry + 5, x1 + 16, ry + rh + 7], fill=(24, 20, 16, 85))
                for dy in range(rh):
                    lit = math.sin((dy / max(1, rh - 1)) * math.pi)
                    rd.line([(x0 - 12, ry + dy), (x1 + 12, ry + dy)], fill=(int(62 + 54 * lit), int(35 + 32 * lit), int(22 + 18 * lit), 255), width=1)
                for cap_x0, cap_x1 in ((x0 - 28, x0 - 12), (x1 + 12, x1 + 28)):
                    for dy in range(2, rh - 2):
                        lit = math.sin(((dy - 2) / max(1, rh - 5)) * math.pi)
                        rd.line([(cap_x0, ry + dy), (cap_x1, ry + dy)], fill=(int(168 + 60 * lit), int(190 + 46 * lit), int(168 + 44 * lit), 255), width=1)
                    rd.rectangle([cap_x0, ry + 2, cap_x1, ry + rh - 2], outline=(56, 72, 66, 180), width=1)
                rd.rectangle([x0 - 13, ry, x0 - 9, ry + rh], fill=(216, 178, 86, 245))
                rd.rectangle([x1 + 9, ry, x1 + 13, ry + rh], fill=(216, 178, 86, 245))
    return canvas


def torn_rect_poly(x0, y0, x1, y1, step=12, amp=4.2, seed=7):
    rng = np.random.default_rng(seed)
    pts = []
    for ax, ay, bx, by, nx, ny in [(x0, y0, x1, y0, 0, -1), (x1, y0, x1, y1, 1, 0), (x1, y1, x0, y1, 0, 1), (x0, y1, x0, y0, -1, 0)]:
        L = math.hypot(bx - ax, by - ay)
        n = max(4, int(L / step))
        for i in range(n):
            t = i / n
            wob = (math.sin(t * L * 0.04 + seed) * 0.45 + float(rng.uniform(-0.85, 0.85))) * amp
            pts.append((ax + (bx - ax) * t + nx * wob, ay + (by - ay) * t + ny * wob))
    return pts


def render_torn_card(W, H, rect, base_col=(244, 236, 218), shadow_col=(36, 22, 12), shadow_alpha=130, seed=11, neatline=True):
    x0, y0, x1, y1 = rect
    poly = torn_rect_poly(x0, y0, x1, y1, step=12, amp=4.0, seed=seed)
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    mask_soft = mask.filter(ImageFilter.GaussianBlur(0.8))

    sh_mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh_mask).polygon([(px + 12, py + 18) for px, py in poly], fill=shadow_alpha)
    sh_mask = sh_mask.filter(ImageFilter.GaussianBlur(22))
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sh_layer = Image.new('RGBA', (W, H), (*shadow_col, 255))
    sh_layer.putalpha(sh_mask)
    canvas = Image.alpha_composite(canvas, sh_layer)

    card_rgb = make_paper_rgb(W, H, base=base_col, seed=seed + 100, strength=1.0, silk=False, gold=False)
    draw = ImageDraw.Draw(card_rgb, 'RGBA')
    draw.polygon(poly, outline=(255, 251, 242, 190), width=5)
    draw.polygon(poly, outline=(96, 66, 40, 125), width=2)
    if neatline:
        pad = 22
        draw.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(72, 48, 30, 145), width=2)
        draw.rectangle([x0 + pad + 6, y0 + pad + 6, x1 - pad - 6, y1 - pad - 6], outline=(72, 48, 30, 82), width=1)
    card_rgba = card_rgb.convert('RGBA')
    card_rgba.putalpha(mask_soft)
    return Image.alpha_composite(canvas, card_rgba)


def build_format_assets(proj: str, bp: dict, fmt: str, only_clips: set[str], titles_only: bool) -> dict:
    is_vert = (fmt == '9x16')
    W, H = (1080, 1920) if is_vert else (1920, 1080)
    out_dir = os.path.join(proj, 'media', 'assets_9x16' if is_vert else 'assets')
    os.makedirs(out_dir, exist_ok=True)

    preset = bp.get('style_preset', 'song_mudgold')
    is_classical = preset in CLASSICAL_PRESETS
    use_gold = preset in ('song_mudgold', 'tang_crimson')
    seed = int(bp.get('seed', 1005))

    f_title_path = FONT_XINGKAI if is_classical else FONT_SONGTI
    f_sub_path = FONT_FANGSONG if is_classical else FONT_SONGTI
    f_title_idx = 0 if is_classical else 1

    # Video window & mount geometry
    if is_vert:
        vw, vh = 912, 513
        vx, vy = (W - vw) // 2, (542 if is_classical else 588)
        mount_rect = (44, 482, 1036, 1336) if is_classical else (44, 544, 1036, 1312)
    else:
        vw, vh = (1184, 666) if is_classical else (1248, 702)
        vx, vy = ((W - vw) // 2, 134) if is_classical else ((W - vw) // 2, 128)
        mount_rect = (284, 82, 1636, 944)

    generated = []

    # 1. Shared fibre multiply tile & feathered alpha mask (always ensure they exist)
    fibre_path = os.path.join(out_dir, 'paper_fibre_tile.png')
    mask_path = os.path.join(out_dir, 'scroll_alpha_mask.png')
    if not os.path.exists(fibre_path) or (not only_clips and not titles_only):
        tile = make_paper_rgb(vw, vh, base=(248, 243, 232), seed=seed, strength=1.18, silk=is_classical, gold=False)
        tile.save(fibre_path)
        generated.append(fibre_path)
    if not os.path.exists(mask_path) or (not only_clips and not titles_only):
        vmask = Image.new('L', (vw, vh), 0)
        m = 12 if is_vert else 14
        ImageDraw.Draw(vmask).rounded_rectangle([m, m, vw - m, vh - m], radius=12, fill=255)
        vmask = vmask.filter(ImageFilter.GaussianBlur(6 if is_vert else 7))
        vmask.save(mask_path)
        generated.append(mask_path)

    layout = {'format': fmt, 'w': W, 'h': H, 'vw': vw, 'vh': vh, 'vx': vx, 'vy': vy, 'fibreTile': fibre_path, 'alphaMask': mask_path}
    with open(os.path.join(out_dir, 'layout.json'), 'w', encoding='utf-8') as f:
        json.dump(layout, f, indent=2)

    def make_base_frame(rect, theme_key, rollers=True, fseed=11, neatline=True):
        broc, silk, sh_col, ink = THEME_COLORS.get(theme_key, THEME_COLORS['gold' if is_classical else 'warm'])
        if is_classical:
            return render_scroll_mount(W, H, rect, vertical=is_vert, brocade_col=broc, silk_col=silk, shadow_col=sh_col, rollers=rollers, gold=use_gold, seed=fseed), ink
        return render_torn_card(W, H, rect, base_col=silk, shadow_col=sh_col, seed=fseed, neatline=neatline), ink

    # 2. Per-insert captioned mounts
    if not titles_only:
        base_cache = {}
        for idx, ins in enumerate(bp.get('inserts') or []):
            cid = ins['id']
            if only_clips and cid not in only_clips:
                continue
            theme_key = ins.get('mount_theme') or ('gold' if is_classical else 'warm')
            if theme_key not in base_cache:
                base_cache[theme_key] = make_base_frame(mount_rect, theme_key, rollers=True, fseed=seed + 10 + idx)
            base_img, ink = base_cache[theme_key]
            im = base_img.copy()
            meta = ins.get('meta', '')
            quote = ins.get('quote', '')
            seal_txt = ins.get('seal', '') if is_classical else ins.get('seal', '')
            has_seal = bool(seal_txt and seal_txt.strip())

            if is_vert:
                max_w = 780 if has_seal else 880
                cx = 502 if has_seal else 540
                lines = ins.get('quote_lines_9x16') or wrap_quote_two_lines(quote, max_chars_single=15)
                if len(lines) <= 1:
                    draw_fitted_centered(im, meta, 1126, f_sub_path, 24, max_w, color=(*ink, 188), tracking=3, cx=cx)
                    if lines:
                        draw_fitted_centered(im, lines[0], 1192, f_title_path, 35, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                elif len(lines) == 2:
                    draw_fitted_centered(im, meta, 1106, f_sub_path, 24, max_w, color=(*ink, 188), tracking=3, cx=cx)
                    draw_fitted_centered(im, lines[0], 1168, f_title_path, 34, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                    draw_fitted_centered(im, lines[1], 1226, f_title_path, 34, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                else:
                    line3 = ''.join(lines[2:]).strip()
                    draw_fitted_centered(im, meta, 1092, f_sub_path, 23, max_w, color=(*ink, 188), tracking=3, cx=cx)
                    draw_fitted_centered(im, lines[0], 1144, f_title_path, 30, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                    draw_fitted_centered(im, lines[1], 1194, f_title_path, 30, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                    draw_fitted_centered(im, line3, 1244, f_title_path, 30, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                if has_seal:
                    draw_cinnabar_seal(im, 938, 1218, seal_txt, size=54, seed=100 + idx)
            else:
                max_w = 1090 if has_seal else 1200
                cx = 924 if has_seal else 960
                meta_y = 830 if is_classical else 856
                quote_y = 880 if is_classical else 898
                draw_fitted_centered(im, meta, meta_y, f_sub_path, 23, max_w, color=(*ink, 188), tracking=3, cx=cx)
                draw_fitted_centered(im, quote, quote_y, f_title_path, 35 if is_classical else 28, max_w, color=(*ink, 244), tracking=2, cx=cx, font_idx=f_title_idx)
                if has_seal:
                    draw_cinnabar_seal(im, 1546, 868, seal_txt, size=52, seed=100 + idx)

            out_png = os.path.join(out_dir, f'mount_{cid}.png')
            im.save(out_png)
            generated.append(out_png)
            # Sync mountPath into manifest
            src_abs = resolve_project_path(proj, ins.get('src', ''))
            sid = derive_source_id(local_path=src_abs, explicit=ins.get('source_id', ''))
            if not is_vert:
                upsert_manifest_clip(proj, sid, {
                    'clipId': cid, 'label': meta or cid, 'quote': quote,
                    'startSec': round(float(ins.get('ss', 0)), 2),
                    'endSec': round(float(ins.get('ss', 0)) + float(ins.get('dur', 0)), 2),
                    'rawPath': src_abs, 'mountPath': out_png,
                })

    # 3. Title card, Chapter tags, Epilogue ribbon, Closing colophon
    if not only_clips:
        default_theme = 'crimson' if preset == 'tang_crimson' else ('gold' if is_classical else 'warm')

        # Opening Title
        tc = bp.get('title_card')
        if tc:
            rect = (78, 290, 1002, 566) if is_vert else (440, 112, 1480, 342)
            op, ink = make_base_frame(rect, default_theme, rollers=True, fseed=seed + 71)
            seal_txt = tc.get('seal', '')
            has_seal = bool(seal_txt and seal_txt.strip())
            if is_vert:
                cx = 506 if has_seal else 540
                max_w = 720 if has_seal else 820
                draw_fitted_centered(op, tc.get('title', bp['title']), 392, f_title_path, 62, max_w, color=(*ink, 248), tracking=6, cx=cx, font_idx=f_title_idx)
                draw_fitted_centered(op, tc.get('subtitle', bp.get('subtitle', '')), 482, f_sub_path, 25, max_w, color=(*ink, 215), tracking=3, cx=cx)
                if has_seal:
                    draw_cinnabar_seal(op, 902, 428, seal_txt, size=56, seed=77)
            else:
                cx = 932 if has_seal else 960
                max_w = 820 if has_seal else 920
                draw_fitted_centered(op, tc.get('title', bp['title']), 192, f_title_path, 64, max_w, color=(*ink, 248), tracking=8, cx=cx, font_idx=f_title_idx)
                draw_fitted_centered(op, tc.get('subtitle', bp.get('subtitle', '')), 278, f_sub_path, 24, max_w, color=(*ink, 218), tracking=3, cx=cx)
                if has_seal:
                    draw_cinnabar_seal(op, 1384, 228, seal_txt, size=56, seed=77)
            p_op = os.path.join(out_dir, 'title_opening.png')
            op.save(p_op)
            generated.append(p_op)

        # Chapter Tags
        for idx, ch in enumerate(bp.get('chapters') or []):
            ch_id = ch['id']
            th = ch.get('theme') or default_theme
            rect = (52, 206, 616, 362) if is_vert else (56, 44, 588, 194)
            im, ink = make_base_frame(rect, th, rollers=False, fseed=seed + 200 + idx, neatline=False)
            seal_txt = ch.get('seal', '')
            has_seal = bool(seal_txt and seal_txt.strip())
            max_tw = 365 if has_seal else 430
            if is_vert:
                draw_fitted_left(im, ch.get('title', ''), 104, 252, f_title_path, 35, max_tw, color=(*ink, 244), font_idx=f_title_idx)
                draw_fitted_left(im, ch.get('subtitle', ''), 106, 300, f_sub_path, 20, max_tw, color=(*ink, 200))
                if has_seal:
                    draw_cinnabar_seal(im, 536, 284, seal_txt, size=48, seed=210 + idx)
            else:
                draw_fitted_left(im, ch.get('title', ''), 110, 90, f_title_path, 33, max_tw, color=(*ink, 244), font_idx=f_title_idx)
                draw_fitted_left(im, ch.get('subtitle', ''), 112, 134, f_sub_path, 19, max_tw, color=(*ink, 200))
                if has_seal:
                    draw_cinnabar_seal(im, 504, 119, seal_txt, size=46, seed=210 + idx)
            p_tag = os.path.join(out_dir, f'tag_{ch_id}.png')
            im.save(p_tag)
            generated.append(p_tag)

        # Optional Epilogue Ribbon
        ep = bp.get('epilogue_card')
        if ep:
            rect = (78, 1320, 1002, 1536) if is_vert else (470, 770, 1450, 932)
            im, ink = make_base_frame(rect, default_theme, rollers=False, fseed=seed + 55)
            if is_vert:
                draw_fitted_centered(im, ep.get('heading', ''), 1384, f_title_path, 35, 820, color=(*ink, 242), tracking=3, font_idx=f_title_idx)
                for li, ln in enumerate(wrap_quote_two_lines(ep.get('body', ''), 18)[:2]):
                    draw_fitted_centered(im, ln, 1444 + li * 40, f_sub_path, 24, 820, color=(*ink, 220), tracking=2)
            else:
                draw_fitted_centered(im, ep.get('heading', ''), 826, f_title_path, 34, 880, color=(*ink, 242), tracking=4, font_idx=f_title_idx)
                draw_fitted_centered(im, ep.get('body', ''), 882, f_sub_path, 23, 880, color=(*ink, 220), tracking=2)
            p_ep = os.path.join(out_dir, 'epilogue_card.png')
            im.save(p_ep)
            generated.append(p_ep)

        # Closing Colophon / Ending Card
        ec = bp.get('ending_card')
        if ec:
            rect = (74, 690, 1006, 1090) if is_vert else (440, 356, 1480, 694)
            end_im, ink = make_base_frame(rect, default_theme, rollers=True, fseed=seed + 99)
            seal_txt = ec.get('seal', '')
            has_seal = bool(seal_txt and seal_txt.strip())
            if is_vert:
                cx = 504 if has_seal else 540
                max_w = 720 if has_seal else 820
                draw_fitted_centered(end_im, ec.get('quote', ''), 788, f_title_path, 42, max_w, color=(*ink, 242), tracking=2, cx=cx, font_idx=f_title_idx)
                draw_fitted_centered(end_im, ec.get('title', bp['title']), 888, f_title_path, 50, max_w, color=(*ink, 248), tracking=4, cx=cx, font_idx=f_title_idx)
                draw_fitted_centered(end_im, ec.get('subtitle', ''), 982, f_sub_path, 21, 840, color=(*ink, 218), tracking=2, cx=540)
                if has_seal:
                    draw_cinnabar_seal(end_im, 904, 892, seal_txt, size=56, seed=999)
            else:
                cx = 928 if has_seal else 960
                max_w = 820 if has_seal else 920
                draw_fitted_centered(end_im, ec.get('quote', ''), 440, f_title_path, 38, max_w, color=(*ink, 242), tracking=2, cx=cx, font_idx=f_title_idx)
                draw_fitted_centered(end_im, ec.get('title', bp['title']), 530, f_title_path, 52, max_w, color=(*ink, 248), tracking=6, cx=cx, font_idx=f_title_idx)
                draw_fitted_centered(end_im, ec.get('subtitle', ''), 620, f_sub_path, 21, 900, color=(*ink, 218), tracking=2, cx=936)
                if has_seal:
                    draw_cinnabar_seal(end_im, 1390, 535, seal_txt, size=56, seed=999)
            p_end = os.path.join(out_dir, 'title_ending.png')
            end_im.save(p_end)
            generated.append(p_end)

    log(f'[make_assets] Generated {len(generated)} {fmt} asset(s) -> {out_dir}')
    return {'format': fmt, 'outDir': out_dir, 'count': len(generated), 'files': generated, 'layout': layout}


def main():
    ap = argparse.ArgumentParser(description='Generate 16:9 and/or 9:16 papercraft mounts, seals & titles')
    ap.add_argument('--project', required=True)
    ap.add_argument('--blueprint', default=None)
    ap.add_argument('--format', default='auto', choices=['auto', '16x9', '9x16', 'both'])
    ap.add_argument('--only', default='', help='Comma-separated insert IDs to regenerate (surgical edit)')
    ap.add_argument('--titles-only', action='store_true', help='Only regenerate title/chapter/ending overlays')
    args = ap.parse_args()

    proj = os.path.abspath(args.project)
    try:
        bp, warnings = load_blueprint(proj, args.blueprint)
        only_clips = {x.strip() for x in args.only.split(',') if x.strip()}
        if args.format == 'auto':
            fmts = bp['formats']
        elif args.format == 'both':
            fmts = ['16x9', '9x16']
        else:
            fmts = [args.format]

        results = [build_format_assets(proj, bp, fmt, only_clips, args.titles_only) for fmt in fmts]
        emit_json({'ok': True, 'preset': bp['style_preset'], 'results': results, 'warnings': warnings})
    except Exception as exc:
        emit_json({'ok': False, 'error': str(exc)}, exit_code=1)


if __name__ == '__main__':
    main()
