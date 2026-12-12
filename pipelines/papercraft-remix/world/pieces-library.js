// pieces-library.js — Unified Parametric 3D Papercraft Piece Library
// Covers Classical Chinese (Song Mud-Gold, Song Qinglv, Tang Crimson) AND Modern (Stage, Editorial) worlds.
// Every standing doll enforces strict T-cross z-separation guaranteeing cardClips === 0!
import * as THREE from 'three';
import * as P2 from './lib/paperkit-2d.js';
import { makeCard, boxFold, prismFold, platform } from './lib/paperkit-3d.js';
import { BASE_PAL, inkShade, songPeakOutline, paintMountain } from './style-kit.js';

const D = P2.draw2;
const { drawnPiece, shape, motif, fillLeaf, fillLimb, limbPoint, spanAt, roughen } = P2;

export const TREE_KINDS = new Set([
  'pine', 'bamboo', 'willow', 'peach', 'pear', 'maple', 'camphor', 'winter_pine', 'birch',
]);

// ============================================================
// 1. MOUNTAINS
// ============================================================
export function makeMountainPiece(seed, { w = 24, h = 13.5, peaks = 4, steepness = 1.05, style = 'spring_qinglv', goldRim = true } = {}, PAL = BASE_PAL) {
  const pts = songPeakOutline(seed, { w, h, peaks, steepness });
  const paint = (P) => paintMountain(P, { style, seed, goldRim, PAL });
  return [pts, paint];
}

// ============================================================
// 2. FLORA & ROCKS (15 rich kinds)
// ============================================================
export function makeFloraPiece(kind, seed, PAL = BASE_PAL, isModern = false) {
  const sh = (c, k) => inkShade(c, k, isModern);
  const r = P2.rng(seed * 41 + 7);

  if (kind === 'peach') {
    const w = 4.8, h = 5.8;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#5d4132');
      D.poly(g, [[-0.24, 0], [0.26, 0], [0.16, h * 0.34], [0.28, h * 0.54], [0.10, h * 0.66], [-0.08, h * 0.64], [0.06, h * 0.44], [-0.12, h * 0.28]]);
      g.fillStyle = ink('#473024');
      D.poly(g, [[0.06, h * 0.46], [-w * 0.28, h * 0.60], [-w * 0.24, h * 0.66], [0.10, h * 0.52]]);
      D.poly(g, [[0.14, h * 0.42], [w * 0.30, h * 0.56], [w * 0.26, h * 0.62], [0.16, h * 0.48]]);
      g.fillStyle = ink(PAL.malachite2); D.ell(g, 0, h * 0.66, w * 0.45, h * 0.26);
      g.fillStyle = ink(PAL.peachDeep);
      D.ell(g, -w * 0.24, h * 0.64, w * 0.26, h * 0.18); D.ell(g, w * 0.24, h * 0.62, w * 0.25, h * 0.17);
      g.fillStyle = ink(PAL.peachMid);
      D.ell(g, 0.02, h * 0.78, w * 0.34, h * 0.20); D.ell(g, -w * 0.14, h * 0.70, w * 0.22, h * 0.15);
      g.fillStyle = ink(PAL.peachLight);
      D.ell(g, w * 0.12, h * 0.80, w * 0.22, h * 0.13); D.ell(g, -w * 0.18, h * 0.76, w * 0.18, h * 0.12);
      for (let k = 0; k < 20; k++) {
        const a = r() * Math.PI * 2, rad = 0.18 + r() * 0.72;
        const bx = Math.cos(a) * w * 0.36 * rad, by = h * 0.71 + Math.sin(a) * h * 0.20 * rad;
        g.fillStyle = ink(k % 3 === 0 ? PAL.pearWhite : (k % 3 === 1 ? '#d45a6c' : PAL.goldSoft), 'print');
        D.ell(g, bx, by, 0.13, 0.12);
        g.fillStyle = ink(PAL.cinnabar, 'print'); D.ell(g, bx, by, 0.04, 0.04);
      }
      g.fillStyle = ink(PAL.malachite1, 'print');
      for (let j = 0; j < 8; j++) D.ell(g, (r() - 0.5) * w * 0.70, h * (0.56 + r() * 0.30), 0.16, 0.08);
    }, { w: w * 1.06, h: h * 1.04, name: 'peach-tree' });
  }

  if (kind === 'pear') {
    const w = 4.6, h = 5.5;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#644835'); D.poly(g, [[-0.22, 0], [0.24, 0], [0.14, h * 0.48], [-0.14, h * 0.50]]);
      g.fillStyle = ink(PAL.malachite1); D.ell(g, 0, h * 0.67, w * 0.45, h * 0.27);
      g.fillStyle = ink(PAL.malachite2);
      D.ell(g, -w * 0.22, h * 0.64, w * 0.25, h * 0.19); D.ell(g, w * 0.24, h * 0.64, w * 0.25, h * 0.19);
      g.fillStyle = ink('#e8e4d4');
      D.ell(g, -w * 0.14, h * 0.72, w * 0.26, h * 0.17); D.ell(g, w * 0.18, h * 0.70, w * 0.24, h * 0.16);
      g.fillStyle = ink(PAL.pearWhite); D.ell(g, 0.02, h * 0.80, w * 0.28, h * 0.16);
      for (let k = 0; k < 16; k++) {
        const a = r() * Math.PI * 2, rad = 0.2 + r() * 0.72;
        g.fillStyle = ink(k % 2 ? PAL.goldLeaf : PAL.malachite3, 'print');
        D.ell(g, Math.cos(a) * w * 0.34 * rad, h * 0.72 + Math.sin(a) * h * 0.18 * rad, 0.11, 0.09);
      }
    }, { w: w * 1.06, h: h * 1.04, name: 'pear-tree' });
  }

  if (kind === 'maple') {
    const w = 5.0, h = 6.0;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#5c3e2a'); D.poly(g, [[-0.26, 0], [0.28, 0], [0.16, h * 0.44], [0.24, h * 0.64], [0.06, h * 0.66], [-0.14, h * 0.44]]);
      g.fillStyle = ink(PAL.mapleRed); D.ell(g, 0, h * 0.66, w * 0.46, h * 0.28);
      g.fillStyle = ink(PAL.mapleGold);
      D.ell(g, -w * 0.22, h * 0.72, w * 0.26, h * 0.20); D.ell(g, w * 0.20, h * 0.68, w * 0.25, h * 0.19);
      g.fillStyle = ink(PAL.goldSoft); D.ell(g, 0.04, h * 0.82, w * 0.27, h * 0.16);
      for (let k = 0; k < 22; k++) {
        const a = r() * Math.PI * 2, rad = 0.2 + r() * 0.74;
        g.fillStyle = ink(k % 4 === 0 ? PAL.malachite1 : (k % 2 ? PAL.cinnabar : PAL.goldLeaf), 'print');
        D.ell(g, Math.cos(a) * w * 0.36 * rad, h * 0.71 + Math.sin(a) * h * 0.21 * rad, 0.16, 0.11);
      }
    }, { w: w * 1.06, h: h * 1.04, name: 'autumn-maple' });
  }

  if (kind === 'bamboo') {
    const w = 3.5, h = 6.2;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#3a7456'); D.poly(g, [[-0.24, 0], [0.24, 0], [0.14, h * 0.72], [-0.14, h * 0.72]]);
      const tiers = [
        [h * 0.44, w * 0.38, h * 0.10, -0.18, PAL.malachite1],
        [h * 0.56, w * 0.44, h * 0.11,  0.16, PAL.malachite2],
        [h * 0.70, w * 0.40, h * 0.11, -0.12, PAL.malachite1],
        [h * 0.82, w * 0.34, h * 0.10,  0.10, PAL.malachite2],
        [h * 0.92, w * 0.24, h * 0.08, -0.02, PAL.malachite3],
      ];
      for (const [y, rx, ry, dx, col] of tiers) {
        g.fillStyle = ink(col);
        D.ell(g, dx, y, rx, ry); D.ell(g, dx - rx * 0.55, y - ry * 0.35, rx * 0.52, ry * 0.72); D.ell(g, dx + rx * 0.55, y - ry * 0.30, rx * 0.50, ry * 0.70);
      }
      g.fillStyle = ink(PAL.silkMist, 'print');
      for (let j = 1; j <= 5; j++) D.rect(g, -0.16, h * (j * 0.14), 0.32, 0.04);
      g.fillStyle = ink(PAL.inkDark, 'print');
      for (let k = 0; k < 10; k++) {
        const ly = h * (0.42 + k * 0.05), lx = (k % 2 ? 0.22 : -0.22) * w + (r() - 0.5) * 0.2;
        D.poly(g, [[lx, ly], [lx + (k % 2 ? 0.42 : -0.42), ly - 0.22], [lx + (k % 2 ? 0.12 : -0.12), ly - 0.14]]);
      }
    }, { w: w * 1.15, h: h * 1.06, name: 'bamboo' });
  }

  if (kind === 'willow') {
    const w = 4.6, h = 5.6;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#6d5239'); D.poly(g, [[-0.26, 0], [0.28, 0], [0.16, h * 0.48], [-0.14, h * 0.52]]);
      g.fillStyle = ink(PAL.malachite2); D.ell(g, 0, h * 0.66, w * 0.42, h * 0.30);
      g.fillStyle = ink(PAL.malachite3);
      D.ell(g, -w * 0.22, h * 0.54, w * 0.22, h * 0.26); D.ell(g, w * 0.22, h * 0.56, w * 0.22, h * 0.26); D.ell(g, 0.02, h * 0.76, w * 0.30, h * 0.20);
      g.fillStyle = ink(PAL.malachite4);
      D.ell(g, -w * 0.10, h * 0.46, w * 0.16, h * 0.20); D.ell(g, w * 0.14, h * 0.48, w * 0.16, h * 0.20);
      g.fillStyle = ink(sh(PAL.malachite1, -0.18), 'print');
      for (let i = -5; i <= 5; i++) {
        const sx = i * (w * 0.068), sy = h * (0.34 + Math.abs(i) * 0.02 + r() * 0.04);
        D.poly(g, [[sx, h * 0.78], [sx + 0.045, h * 0.78], [sx + 0.14, sy], [sx + 0.09, sy]]);
      }
    }, { w: w * 1.05, h: h * 1.04, name: 'willow' });
  }

  if (kind === 'camphor') {
    const w = 5.2, h = 6.6;
    const pts = roughen(shape.radial(r, { cx: 0, cy: h * 0.64, rx: w * 0.48, ry: h * 0.36, lobes: 7, depth: 0.16, wobble: 0.05, stalk: { w: w * 0.22, base: 0 } }), r);
    const leafCol = seed % 2 ? PAL.camphorA : PAL.camphorB;
    const paint = (P) => {
      const { box } = P, cx = (box.x0 + box.x1) / 2, rx = box.w / 2, ry = box.h * 0.36, sy = box.y0 + box.h * 0.42;
      P.gradient(sh(leafCol, 0.14), sh(leafCol, -0.14), 0.55); P.felt(0.9);
      P.layer((g) => {
        fillLimb(g, cx, box.y0, cx, sy * 0.6, cx, sy, box.w * 0.14, box.w * 0.07);
        for (let i = 0; i < 5; i++) {
          const a = (i / 4 - 0.5) * 1.9;
          fillLimb(g, cx, sy, cx + Math.sin(a) * rx * 0.35, sy + ry * 0.3, cx + Math.sin(a) * rx * 0.65, sy + Math.cos(a) * ry * 0.6, box.w * 0.05, box.w * 0.018);
        }
      }, PAL.woodDark, { lip: 0.7 });
      const Lb = box.w * 0.14;
      P.layer((g) => {
        for (let k = 0; k < 20; k++) {
          const ang = (k / 20) * Math.PI * 2, rad = 0.25 + (k % 3) * 0.26;
          g.fillStyle = k % 3 === 0 ? sh(leafCol, 0.24) : (k % 3 === 1 ? sh(leafCol, -0.22) : PAL.stageGold);
          fillLeaf(g, cx + Math.cos(ang) * rx * rad * 0.85, sy + box.h * 0.18 + Math.sin(ang) * ry * rad * 0.78, Lb, ang);
        }
      }, sh(leafCol, 0.24), { lip: 0.65, depth: 0.78 });
      P.innerShade(sh(leafCol, -0.58), { alpha: 0.28, blurPx: 10 });
    };
    return [pts, paint];
  }

  if (kind === 'winter_pine') {
    const w = 4.4, h = 6.8;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink(PAL.woodDark); D.rect(g, -0.28, 0, 0.56, h * 0.24, 0.05);
      for (let t = 0; t < 4; t++) {
        const y0 = h * (0.16 + t * 0.19), hw = w * (0.48 - t * 0.085), top = y0 + h * 0.27;
        g.fillStyle = ink(t % 2 ? PAL.winterPine : sh(PAL.winterPine, 0.12));
        D.poly(g, [[-hw, y0], [hw, y0], [0, top]]);
        g.fillStyle = ink(PAL.snowCap);
        D.poly(g, [[-hw * 0.56, y0 + (top - y0) * 0.48], [hw * 0.56, y0 + (top - y0) * 0.48], [0, top]]);
      }
    }, { w: w * 1.06, h: h * 1.04, name: 'winter-pine' });
  }

  if (kind === 'birch') {
    const w = 3.2, h = 6.5;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#e4dfd4');
      D.poly(g, [[-0.22, 0], [0.22, 0], [0.12, h * 0.94], [-0.14, h * 0.94]]);
      D.poly(g, [[0.02, h * 0.44], [-w * 0.36, h * 0.74], [-w * 0.28, h * 0.78], [0.06, h * 0.52]]);
      D.poly(g, [[0.04, h * 0.54], [w * 0.38, h * 0.82], [w * 0.30, h * 0.86], [0.02, h * 0.62]]);
      g.fillStyle = ink('#443e38', 'print');
      for (let k = 0; k < 10; k++) D.rect(g, -0.14 + (k % 2) * 0.08, h * (0.08 + k * 0.08), 0.18, 0.045);
    }, { w: w * 1.05, h: h * 1.04, name: 'birch' });
  }

  if (kind === 'peony' || kind === 'sedge' || kind === 'chrys' || kind === 'bush_flower') {
    const w = 3.2, h = 2.25;
    return drawnPiece((g, ink) => {
      g.fillStyle = ink(PAL.malachite1);
      D.poly(g, [[-w * 0.44, 0], [w * 0.44, 0], [w * 0.40, h * 0.48], [0, h * 0.62], [-w * 0.40, h * 0.48]]);
      D.ell(g, -w * 0.24, h * 0.44, w * 0.26, h * 0.34); D.ell(g, w * 0.24, h * 0.42, w * 0.26, h * 0.33);
      g.fillStyle = ink(PAL.malachite2);
      D.ell(g, 0, h * 0.56, w * 0.32, h * 0.36); D.ell(g, -w * 0.16, h * 0.48, w * 0.22, h * 0.28);
      g.fillStyle = ink(PAL.malachite3); D.ell(g, w * 0.12, h * 0.62, w * 0.22, h * 0.24);
      if (kind === 'peony' || kind === 'bush_flower') {
        const cols = kind === 'peony'
          ? [PAL.cinnabarLit, PAL.peachMid, PAL.peachDeep, PAL.cinnabarLit, PAL.pearWhite, PAL.peachLight]
          : [PAL.stageGold, PAL.peachMid, PAL.cream, PAL.stageRed, PAL.peachLight, PAL.stageGold];
        const coords = [[-0.52, 0.56], [-0.14, 0.72], [0.24, 0.66], [0.54, 0.50], [-0.32, 0.38], [0.10, 0.42]];
        coords.forEach(([bx, by], idx) => {
          g.fillStyle = ink(cols[idx], 'print'); D.ell(g, bx * w * 0.46, by * h, 0.26, 0.24);
          g.fillStyle = ink(PAL.goldSoft, 'print'); D.ell(g, bx * w * 0.46, by * h, 0.08, 0.08);
        });
      } else if (kind === 'chrys') {
        for (let k = 0; k < 8; k++) {
          const bx = (r() - 0.5) * w * 0.66, by = h * (0.30 + r() * 0.48);
          g.fillStyle = ink(k % 2 ? PAL.goldLeaf : PAL.goldSoft, 'print'); D.ell(g, bx, by, 0.22, 0.20);
          g.fillStyle = ink(PAL.ochreDeep, 'print'); D.ell(g, bx, by, 0.07, 0.07);
        }
      } else {
        g.fillStyle = ink(PAL.malachite3);
        for (let i = -3; i <= 3; i++) D.poly(g, [[i * 0.24 - 0.10, 0.06], [i * 0.24 + 0.10, 0.06], [i * 0.38, h * 0.94]]);
        g.fillStyle = ink(PAL.malachite4, 'print');
        for (let i = -2; i <= 2; i++) D.poly(g, [[i * 0.28 - 0.06, 0.14], [i * 0.28 + 0.06, 0.14], [i * 0.32, h * 0.86]]);
      }
    }, { w: w * 1.08, h: h * 1.08, name: `clump-${kind}` });
  }

  if (kind === 'rock' || kind === 'snow_rock') {
    const w = 3.0, h = 1.85;
    const pts = P2.shape.mound(r, { w, h, lobes: 4, depth: 0.26, n: 48 });
    const paint = (P) => {
      P.gradient(kind === 'snow_rock' ? '#9baab8' : '#c6ba9e', kind === 'snow_rock' ? '#586878' : '#6f8e88', 0.62);
      if (kind === 'snow_rock') {
        P.layer((gg) => {
          gg.beginPath(); gg.moveTo(P.box.x0 + P.box.w * 0.18, P.box.y0 + P.box.h * 0.62);
          gg.lineTo(P.box.x0 + P.box.w * 0.82, P.box.y0 + P.box.h * 0.64);
          gg.lineTo(P.box.x0 + P.box.w * 0.52, P.box.y1 + 0.1); gg.closePath(); gg.fill();
        }, PAL.snowCap, { lip: 0.65, depth: 0.72 });
      }
      P.marks('hatch', { color: PAL.inkDark, alpha: 0.24, size: 0.12, angle: 0.45, density: 0.72 });
      P.felt(0.6); P.innerShade(PAL.inkDark, { alpha: 0.22, blurPx: 8 });
    };
    return [pts, paint];
  }

  // Default: Song Imperial Twisted Pine ('pine')
  const w = 4.8, h = 6.4;
  return drawnPiece((g, ink) => {
    g.fillStyle = ink('#6e4e34');
    D.poly(g, [[-0.24, 0], [0.26, 0], [0.16, h * 0.28], [0.34, h * 0.56], [0.14, h * 0.84], [-0.04, h * 0.86], [0.12, h * 0.55], [-0.08, h * 0.28]]);
    g.fillStyle = ink('#563a24');
    D.poly(g, [[0.14, h * 0.54], [-w * 0.34, h * 0.64], [-w * 0.32, h * 0.70], [0.16, h * 0.60]]);
    D.poly(g, [[0.20, h * 0.44], [w * 0.38, h * 0.52], [w * 0.36, h * 0.58], [0.22, h * 0.50]]);
    const pads = [
      [-w * 0.26, h * 0.68, w * 0.28, h * 0.13, PAL.malachite2],
      [w * 0.28,  h * 0.56, w * 0.26, h * 0.12, PAL.malachite1],
      [0.02,      h * 0.86, w * 0.35, h * 0.14, PAL.malachite2],
      [-0.14,     h * 0.78, w * 0.22, h * 0.10, PAL.malachite3],
      [0.18,      h * 0.74, w * 0.20, h * 0.10, PAL.malachite3],
    ];
    for (const [cx, cy, rx, ry, col] of pads) {
      g.fillStyle = ink(col);
      D.ell(g, cx, cy, rx, ry); D.ell(g, cx - rx * 0.45, cy - ry * 0.15, rx * 0.55, ry * 0.75); D.ell(g, cx + rx * 0.45, cy - ry * 0.12, rx * 0.52, ry * 0.72);
      g.fillStyle = ink(sh(col, -0.32), 'print');
      for (let k = -3; k <= 3; k++) D.ell(g, cx + k * rx * 0.24, cy + ry * 0.32, rx * 0.12, ry * 0.18);
    }
    g.fillStyle = ink(PAL.inkDark, 'print');
    for (let i = 0; i < 6; i++) D.ell(g, (r() - 0.3) * 0.22, h * (0.1 + i * 0.12), 0.08, 0.035);
  }, { w: w * 1.05, h: h * 1.04, name: 'court-pine' });
}

// ============================================================
// 3. WALKABLE STRUCTURES (Terraces, Stone/Wood Bridges, Stage Decks)
// ============================================================
export function buildAscendingTerrace(paper, { w = 13.5, d = 7.4, h = 1.0, steps = 3, seed = 150, rail_color = null } = {}, PAL = BASE_PAL) {
  const railCol = rail_color || PAL.cinnabar;
  const g = new THREE.Group();
  const paintMarble = (P) => {
    P.gradient('#dfd8c4', '#f2ecda', 0.5); P.felt(0.6);
    P.draw((gg) => {
      gg.strokeStyle = '#9a9280'; gg.lineWidth = 0.055;
      for (let x = -w / 2; x <= w / 2; x += 1.25) { gg.beginPath(); gg.moveTo(x, 0); gg.lineTo(x, h); gg.stroke(); }
      gg.fillStyle = PAL.goldLeaf; gg.fillRect(-w / 2, h - 0.14, w, 0.11);
      gg.fillStyle = '#8b8372'; gg.fillRect(-w / 2, 0, w, 0.14);
    });
    P.innerShade(PAL.inkDark, { alpha: 0.20, blurPx: 7 });
  };
  const paintDeck = (P) => {
    P.gradient('#e9e2ce', '#d5ccb4', 0.5); P.felt(0.55);
    P.draw((gg) => {
      gg.strokeStyle = 'rgba(120,108,86,0.36)'; gg.lineWidth = 0.05;
      for (let x = -w / 2; x <= w / 2; x += 1.4) { gg.beginPath(); gg.moveTo(x, 0); gg.lineTo(x, d); gg.stroke(); }
      for (let y = 0; y <= d; y += 1.4) { gg.beginPath(); gg.moveTo(-w / 2, y); gg.lineTo(w / 2, y); gg.stroke(); }
      gg.fillStyle = 'rgba(182,59,43,0.16)';
      gg.fillRect(-w * 0.46, d * 0.36, w * 0.92, d * 0.28);
    });
  };
  const base = platform({ w, d, h, paper, seed, thickness: 0.06, edgeWidth: 0.04, paints: { face: paintMarble, deck: paintDeck, support: paintMarble } });
  g.add(base);

  const rail = drawnPiece((gg, ink) => {
    gg.fillStyle = ink('#ede7d5');
    D.rect(gg, -w / 2, 0.44, w, 0.12, 0.03); D.rect(gg, -w / 2, 0.14, w, 0.10, 0.02);
    for (let x = -w / 2 + 0.35; x <= w / 2 - 0.25; x += 1.65) {
      gg.fillStyle = ink('#ede7d5'); D.rect(gg, x - 0.09, 0, 0.18, 0.72, 0.03);
      gg.fillStyle = ink(railCol);   D.ell(gg, x, 0.78, 0.11, 0.11);
    }
  }, { w: w + 0.2, h: 0.95, name: 'terrace-rail' });
  const rBack = makeCard(rail[0], { paint: rail[1], paper, thickness: 0.05, edgeWidth: 0.035, seed: seed + 12, pxPerUnit: 44 });
  rBack.position.set(0, 0, -d);
  base.userData.deck.add(rBack);

  const stepW = 1.05;
  for (let s = 1; s <= steps; s++) {
    const sh = h * (s / (steps + 1));
    const sxL = -w / 2 - (steps + 1 - s) * stepW + stepW * 0.5;
    const stepL = platform({ w: stepW + 0.08, d: 3.2, h: sh, paper, seed: seed + 20 + s, thickness: 0.055, edgeWidth: 0.035, paints: { face: paintMarble, deck: paintDeck, support: paintMarble } });
    stepL.position.set(sxL, 0, 0); g.add(stepL);

    const sxR = w / 2 + (steps + 1 - s) * stepW - stepW * 0.5;
    const stepR = platform({ w: stepW + 0.08, d: 3.2, h: sh, paper, seed: seed + 30 + s, thickness: 0.055, edgeWidth: 0.035, paints: { face: paintMarble, deck: paintDeck, support: paintMarble } });
    stepR.position.set(sxR, 0, 0); g.add(stepR);
  }
  return g;
}

export function buildSongStoneBridge(paper, { w = 11.4, d = 3.8, h = 1.25, seed = 210, rail_color = null, wood = false } = {}, PAL = BASE_PAL) {
  const railCol = rail_color || (wood ? PAL.wood : PAL.cinnabar);
  const facePts = [
    [-w / 2, 0], [-w * 0.32, 0], [-w * 0.25, h * 0.68], [0, h * 0.86],
    [w * 0.25, h * 0.68], [w * 0.32, 0], [w / 2, 0], [w / 2, h], [-w / 2, h],
  ];
  const paintBody = (P) => {
    P.gradient(wood ? '#a07046' : '#d4ccb6', wood ? '#7d5230' : '#e6dfc9', 0.45); P.felt(0.65);
    P.draw((g) => {
      g.strokeStyle = PAL.inkMid; g.lineWidth = 0.06;
      for (let x = -w / 2; x <= w / 2; x += 0.95) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      g.fillStyle = railCol; g.fillRect(-w / 2, h - 0.16, w, 0.14);
    });
    P.innerShade(PAL.inkDark, { alpha: 0.20, blurPx: 7 });
  };
  const paintDeck = (P) => {
    P.gradient(wood ? '#b48254' : '#e6dfc9', wood ? '#8e6038' : '#d2c9b0', 0.5); P.felt(0.58);
    P.marks('hatch', { color: wood ? '#5a3a20' : '#7e7768', alpha: 0.32, size: 0.16, angle: 1.57, density: 0.85 });
  };
  const br = platform({
    w, d, h, paper, seed, thickness: 0.065, edgeWidth: 0.045,
    facePts, supportPts: facePts.map(([x, y]) => [x, y - h]),
    paints: { face: paintBody, deck: paintDeck, support: paintBody },
  });
  const rail = drawnPiece((g, ink) => {
    g.fillStyle = ink(railCol);
    D.rect(g, -w / 2, 0.56, w, 0.14, 0.03); D.rect(g, -w / 2, 0.24, w, 0.10, 0.02);
    for (let x = -w / 2 + 0.3; x <= w / 2 - 0.2; x += 1.45) {
      D.rect(g, x - 0.08, 0, 0.16, 0.86, 0.03);
      g.fillStyle = ink(PAL.pearWhite); D.ell(g, x, 0.92, 0.11, 0.11);
      g.fillStyle = ink(railCol);
    }
  }, { w: w + 0.2, h: 1.08, name: 'bridge-rail' });
  const rFront = makeCard(rail[0], { paint: rail[1], paper, thickness: 0.055, edgeWidth: 0.035, seed: seed + 11, pxPerUnit: 46 });
  const rBack  = makeCard(rail[0], { paint: rail[1], paper, thickness: 0.055, edgeWidth: 0.035, seed: seed + 12, pxPerUnit: 46 });
  rFront.position.set(0, 0, 0); rBack.position.set(0, 0, -d);
  br.userData.deck.add(rFront, rBack);
  return br;
}

// ============================================================
// 4. LANDMARKS (Palace/Pavilion/Tower, Stele, Stage, Modern House/Cabin/Car)
// ============================================================
function buildCurvedEaveRoof({ w, roofH, tileCol, ridgeCol, eavesLift = 0.62, goldTrim = true }, PAL) {
  return drawnPiece((g, ink) => {
    g.fillStyle = ink(tileCol);
    D.poly(g, [[-w / 2 - 0.50, eavesLift], [-w * 0.34, 0.06], [w * 0.34, 0.06], [w / 2 + 0.50, eavesLift], [w * 0.29, roofH], [-w * 0.29, roofH]]);
    g.fillStyle = ink(ridgeCol);
    D.rect(g, -w * 0.31, roofH - 0.16, w * 0.62, 0.22, 0.04);
    D.ell(g, -w * 0.31, roofH + 0.08, 0.15, 0.20); D.ell(g, w * 0.31, roofH + 0.08, 0.15, 0.20);
    g.fillStyle = ink(inkShade(tileCol, -0.30), 'print');
    const cols = Math.max(6, Math.round(w * 2.2));
    for (let i = 1; i < cols; i++) D.rect(g, -w * 0.44 + (i / cols) * w * 0.88, 0.12, 0.045, roofH - 0.26);
    if (goldTrim) { g.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(g, -w * 0.42, 0.08, w * 0.84, 0.09); }
  }, { w: w + 1.2, h: roofH + 0.52, name: 'court-roof' });
}

export function buildCourtPalaceHall(paper, cfg = {}, PAL = BASE_PAL) {
  const seed = cfg.seed || 100;
  const w = cfg.w || 7.8, d = cfg.d || 4.8, wallH = cfg.wall_h || 3.3, roofH = cfg.roof_h || 2.3;
  const plaster = cfg.plaster_color || PAL.plaster;
  const pillar = cfg.pillar_color || PAL.cinnabar;
  const imperialGold = !!cfg.imperial_gold;
  const tile = cfg.tile_color || (imperialGold ? PAL.tileGold : PAL.tileCyan);
  const ridge = PAL.goldLeaf;
  const tiers = Math.min(3, Math.max(1, cfg.tiers || 1));

  const paintFront = (P) => {
    P.gradient(inkShade(plaster, -0.05), plaster, 0.5); P.felt(0.58);
    P.draw((g) => {
      g.fillStyle = '#c8c0ab'; g.fillRect(-w / 2, 0, w, 0.48);
      g.fillStyle = PAL.goldLeaf; g.fillRect(-w / 2, 0.44, w, 0.07);
      g.fillStyle = pillar;
      for (const px of [-w * 0.45, -w * 0.18, w * 0.18, w * 0.45]) g.fillRect(px - 0.14, 0.44, 0.28, wallH - 0.44);
      g.fillStyle = imperialGold ? PAL.azurite1 : inkShade(pillar, -0.16);
      g.fillRect(-w / 2, wallH - 0.42, w, 0.42);
      g.fillStyle = PAL.goldLeaf;
      for (let bx = -w * 0.44; bx <= w * 0.44; bx += 0.62) g.fillRect(bx - 0.08, wallH - 0.34, 0.16, 0.18);
      g.fillStyle = '#762a20'; g.fillRect(-0.78, 0.48, 1.56, 1.90);
      g.fillStyle = PAL.goldLeaf; g.fillRect(-0.04, 0.48, 0.08, 1.90);
      for (const dx of [-0.36, 0.36]) { g.beginPath(); g.arc(dx, 1.42, 0.08, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#25211c'; g.fillRect(-1.12, wallH - 0.86, 2.24, 0.48);
      g.strokeStyle = PAL.goldLeaf; g.lineWidth = 0.06; g.strokeRect(-1.06, wallH - 0.80, 2.12, 0.36);
      g.fillStyle = PAL.goldSoft;
      for (const gx of [-0.62, -0.20, 0.22, 0.64]) g.fillRect(gx - 0.11, wallH - 0.70, 0.22, 0.17);
    });
    const winW = 1.12, winH = 0.98;
    for (const wx of [-w * 0.315, w * 0.315]) {
      P.draw((g) => {
        g.fillStyle = '#ffe09a'; g.fillRect(wx - winW / 2, 1.14, winW, winH);
        g.strokeStyle = '#62341e'; g.lineWidth = 0.07; g.strokeRect(wx - winW / 2, 1.14, winW, winH);
        g.beginPath(); g.moveTo(wx, 1.14); g.lineTo(wx, 1.14 + winH); g.moveTo(wx - winW / 2, 1.14 + winH * 0.5); g.lineTo(wx + winW / 2, 1.14 + winH * 0.5); g.stroke();
      });
      P.glow((g) => { g.fillStyle = '#fff'; g.fillRect(wx - winW / 2 + 0.05, 1.19, winW - 0.10, winH - 0.10); });
    }
    P.innerShade(PAL.inkDark, { alpha: 0.20, blurPx: 8 });
  };
  const paintGable = (P) => {
    P.gradient(inkShade(plaster, -0.12), inkShade(plaster, -0.02), 0.5); P.felt(0.58);
    P.draw((g) => { g.fillStyle = '#c8c0ab'; g.fillRect(-d, 0, d * 2, 0.48); g.fillStyle = inkShade(pillar, -0.08); g.fillRect(-d, wallH - 0.36, d * 2, 0.34); });
    P.innerShade(PAL.inkDark, { alpha: 0.22, blurPx: 8 });
  };
  const paintRoof = (P) => {
    P.gradient(inkShade(tile, 0.14), inkShade(tile, -0.14), 0.5);
    P.marks('hatch', { color: PAL.inkBurn, alpha: 0.32, size: 0.16, angle: 1.57, density: 1.25 });
    P.felt(0.5); P.innerShade(PAL.inkDark, { alpha: 0.20, blurPx: 8 });
  };

  const box = boxFold({ w, d, wallH, roofH, overhang: 0.58, paper, seed, thickness: 0.065, edgeWidth: 0.045, paints: { front: paintFront, gable: paintGable, roof: paintRoof } });

  const [rPts, rPaint] = buildCurvedEaveRoof({ w: w + 0.9, roofH: roofH * 0.85, tileCol: tile, ridgeCol: ridge, eavesLift: 0.66 }, PAL);
  const eave1 = makeCard(rPts, { paint: rPaint, paper, thickness: 0.06, edgeWidth: 0.045, seed: seed + 34, pxPerUnit: 48 });
  eave1.position.set(0, -roofH * 0.34, 0.15);
  box.userData.ridge.add(eave1);

  if (tiers >= 2) {
    const uW = w * 0.74, uH = wallH * 0.64;
    const upperWall = drawnPiece((g, ink) => {
      g.fillStyle = ink(plaster); D.rect(g, -uW / 2, 0, uW, uH);
      g.fillStyle = ink(pillar);
      for (const px of [-uW * 0.44, -uW * 0.16, uW * 0.16, uW * 0.44]) D.rect(g, px - 0.11, 0, 0.22, uH);
      g.fillStyle = ink(PAL.cinnabar); D.rect(g, -uW * 0.52, 0.05, uW * 1.04, 0.42);
      g.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(g, -uW * 0.52, 0.40, uW * 1.04, 0.09);
      g.fillStyle = ink('#ffe29c', 'print');
      D.rect(g, -uW * 0.34, 0.58, uW * 0.22, uH * 0.52); D.rect(g, uW * 0.12, 0.58, uW * 0.22, uH * 0.52);
    }, { w: uW * 1.1, h: uH * 1.06, name: 'upper-wall' });
    const uwCard = makeCard(upperWall[0], { paint: upperWall[1], paper, thickness: 0.055, edgeWidth: 0.04, seed: seed + 48, pxPerUnit: 46 });
    uwCard.position.set(0, roofH * 0.32, 0.18); box.userData.ridge.add(uwCard);

    const [r2Pts, r2Paint] = buildCurvedEaveRoof({ w: uW + 0.9, roofH: roofH * 0.78, tileCol: imperialGold ? PAL.tileGold : tile, ridgeCol: PAL.goldLeaf, eavesLift: 0.62 }, PAL);
    const eave2 = makeCard(r2Pts, { paint: r2Paint, paper, thickness: 0.06, edgeWidth: 0.045, seed: seed + 52, pxPerUnit: 48 });
    eave2.position.set(0, roofH * 0.32 + uH * 0.84, 0.22); box.userData.ridge.add(eave2);

    if (tiers >= 3) {
      const t3W = w * 0.52, t3H = wallH * 0.54;
      const topWall = drawnPiece((g, ink) => {
        g.fillStyle = ink(plaster); D.rect(g, -t3W / 2, 0, t3W, t3H);
        g.fillStyle = ink(pillar);
        for (const px of [-t3W * 0.42, 0, t3W * 0.42]) D.rect(g, px - 0.10, 0, 0.20, t3H);
        g.fillStyle = ink(PAL.goldLeaf); D.rect(g, -t3W * 0.52, 0.05, t3W * 1.04, 0.34);
        g.fillStyle = ink('#ffe8aa', 'print'); D.rect(g, -t3W * 0.28, 0.48, t3W * 0.56, t3H * 0.55);
      }, { w: t3W * 1.1, h: t3H * 1.06, name: 'top-tower-wall' });
      const twCard = makeCard(topWall[0], { paint: topWall[1], paper, thickness: 0.055, edgeWidth: 0.04, seed: seed + 61, pxPerUnit: 46 });
      twCard.position.set(0, roofH * 0.32 + uH * 0.84 + roofH * 0.58, 0.24); box.userData.ridge.add(twCard);

      const [r3Pts, r3Paint] = buildCurvedEaveRoof({ w: t3W + 0.9, roofH: roofH * 0.80, tileCol: PAL.tileGold, ridgeCol: PAL.goldSoft, eavesLift: 0.68 }, PAL);
      const eave3 = makeCard(r3Pts, { paint: r3Paint, paper, thickness: 0.06, edgeWidth: 0.045, seed: seed + 66, pxPerUnit: 48 });
      eave3.position.set(0, roofH * 0.32 + uH * 0.84 + roofH * 0.58 + t3H * 0.82, 0.28); box.userData.ridge.add(eave3);
    }
  }
  return box;
}

export function makeImperialStele(seed = 580, cfg = {}, PAL = BASE_PAL) {
  const header = (cfg.header || '御书').slice(0, 2);
  const titleStr = (cfg.title || '神道之碑').slice(0, 5);
  const colRight = (cfg.col_right || '').slice(0, 8);
  const colLeft = (cfg.col_left || '').slice(0, 8);
  const [pts, basePaint] = drawnPiece((g, ink) => {
    g.fillStyle = ink('#c8c0ac'); D.poly(g, [[-2.05, 0], [2.05, 0], [1.85, 0.46], [-1.85, 0.46]]);
    g.fillStyle = ink('#7f8a82'); D.poly(g, [[-1.55, 0.42], [1.55, 0.42], [1.30, 1.15], [-1.30, 1.15]]);
    D.ell(g, -1.35, 0.80, 0.42, 0.28);
    g.fillStyle = ink('#3b4c50'); D.rect(g, -1.06, 1.12, 2.12, 4.10, 0.08);
    g.fillStyle = ink(PAL.goldLeaf); D.ell(g, 0, 5.26, 1.32, 0.88);
    g.fillStyle = ink('#b88938', 'print'); D.ell(g, -0.58, 5.26, 0.44, 0.36); D.ell(g, 0.58, 5.26, 0.44, 0.36);
    g.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(g, -0.92, 1.26, 1.84, 3.80, 0.04);
    g.fillStyle = ink('#304044', 'print'); D.rect(g, -0.82, 1.36, 1.64, 3.60, 0.03);
    g.fillStyle = ink(PAL.cinnabar, 'print'); D.rect(g, -0.46, 4.70, 0.92, 1.04, 0.05);
    g.fillStyle = ink(PAL.goldSoft, 'print'); D.rect(g, -0.38, 4.78, 0.76, 0.88, 0.03);
    g.fillStyle = ink('rgba(232,204,132,0.32)', 'print');
    D.rect(g, -0.32, 1.56, 0.03, 3.00); D.rect(g, 0.29, 1.56, 0.03, 3.00);
  }, { w: 4.3, h: 6.4, name: 'imperial-stele' });

  const paint = (P) => {
    basePaint(P);
    P.draw((gg) => {
      gg.save(); gg.scale(1, -1); gg.textAlign = 'center'; gg.textBaseline = 'middle';
      gg.fillStyle = '#b43222'; gg.font = 'bold 0.34px "Songti SC", "STSong", serif';
      [...header].forEach((ch, idx) => gg.fillText(ch, 0, -(5.42 - idx * 0.40)));
      gg.fillStyle = '#f2da92';
      const chars = [...titleStr];
      const stepY = Math.min(0.76, 2.75 / Math.max(1, chars.length));
      gg.font = `bold ${chars.length > 4 ? 0.46 : 0.54}px "Songti SC", "Kaiti SC", serif`;
      chars.forEach((ch, idx) => gg.fillText(ch, 0, -(4.22 - idx * stepY)));
      gg.fillStyle = 'rgba(232,210,152,0.72)'; gg.font = '0.22px "Songti SC", serif';
      [...colRight].forEach((ch, idx) => gg.fillText(ch,  0.56, -(4.28 - idx * 0.36)));
      [...colLeft].forEach((ch, idx) =>  gg.fillText(ch, -0.56, -(4.28 - idx * 0.36)));
      gg.restore();
    });
  };
  return [pts, paint];
}

export function buildStagePavilion(paper, cfg = {}, PAL = BASE_PAL) {
  const g = new THREE.Group();
  const seed = cfg.seed || 2006;
  const W = cfg.w || 9.2, Dp = cfg.d || 5.4, Hdeck = cfg.h || 1.05;
  const stageDeck = platform({
    w: W, d: Dp, h: Hdeck, paper, seed, thickness: 0.06, edgeWidth: 0.04,
    paints: {
      face: (P) => {
        const { box } = P;
        P.gradient('#8a382c', '#63261d', 0.4); P.felt(0.75);
        P.layer((gg) => {
          for (let i = 0; i < 6; i++) D.rect(gg, box.x0 + box.w * (0.06 + i * 0.155), box.y0 + box.h * 0.18, box.w * 0.11, box.h * 0.64, 0.08);
        }, PAL.stageGold, { lip: 0.6, depth: 0.6 });
      },
      deck: (P) => { P.gradient('#9a6640', '#7e5030', 0.4); P.felt(0.7); P.marks('hatch', { color: '#5a361c', alpha: 0.3, size: 0.16, angle: 1.57, density: 0.9 }); },
      support: (P) => { P.fill(PAL.woodDark); P.felt(0.7); },
    },
  });
  g.add(stageDeck);

  const archPts = [[-W * 0.47, 0], [W * 0.47, 0], [W * 0.47, 3.8]];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    archPts.push([Math.cos(a) * W * 0.47, 3.8 + Math.sin(a) * 2.4]);
  }
  archPts.push([-W * 0.47, 3.8]);
  const archPaint = (P) => {
    const { box } = P;
    P.gradient('#483c5c', '#2f2740', 0.6); P.felt(0.8);
    P.layer((gg) => {
      for (let i = 0; i < 7; i++) {
        const a = -0.9 + i * 0.3;
        D.poly(gg, [[0, 1.2], [Math.sin(a - 0.08) * 5.8, 1.2 + Math.cos(a - 0.08) * 5.4], [Math.sin(a + 0.08) * 5.8, 1.2 + Math.cos(a + 0.08) * 5.4]]);
      }
    }, PAL.stageGold, { lip: 0.6, depth: 0.6 });
    P.layer((gg) => { D.ell(gg, 0, 3.4, 1.65, 1.65); }, PAL.stageRed, { lip: 0.7, depth: 0.7 });
    P.draw((gg) => { gg.fillStyle = PAL.glow; D.ell(gg, 0, 3.4, 0.95, 0.95); });
    P.glow((gg) => { gg.fillStyle = '#fff'; D.ell(gg, 0, 3.4, 0.92, 0.92); });
    P.innerShade('#1f182a', { alpha: 0.32, blurPx: 10 });
  };
  const arch = makeCard(archPts, { paint: archPaint, paper, thickness: 0.06, edgeWidth: 0.045, seed: seed + 10, pxPerUnit: 44 });
  arch.position.set(0, 0, -Dp * 0.88);
  stageDeck.userData.deck.add(arch);
  return g;
}

export function buildModernHouse(paper, cfg = {}, PAL = BASE_PAL) {
  const seed = cfg.seed || 300;
  const kind = cfg.kind || 'dorm_house';
  const w = cfg.w || (kind === 'tower_block' ? 5.6 : 7.2);
  const d = cfg.d || 4.4;
  const wallH = cfg.wall_h || (kind === 'tower_block' ? 7.8 : 3.4);
  const roofH = cfg.roof_h || (kind === 'tower_block' ? 0.9 : 2.1);
  const wallCol = cfg.plaster_color || (kind === 'tower_block' ? PAL.towerWall : kind === 'alpine_cabin' ? PAL.cabinWall : PAL.dormWall);
  const roofCol = cfg.tile_color || (kind === 'alpine_cabin' ? PAL.cabinRoof : kind === 'tower_block' ? '#394558' : PAL.dormRoof);
  const rows = kind === 'tower_block' ? 4 : 2;
  const cols = kind === 'tower_block' ? 3 : 3;

  const paintFront = (P) => {
    P.gradient(inkShade(wallCol, 0.08, true), inkShade(wallCol, -0.08, true), 0.5); P.felt(0.75);
    const cellW = (w * 0.78) / cols, cellH = (wallH * 0.72) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === 0 && c === 1 && kind !== 'tower_block') {
          P.draw((gg) => {
            gg.fillStyle = PAL.woodDark; gg.fillRect(-0.58, 0.05, 1.16, 1.55);
            gg.fillStyle = PAL.goldSoft; gg.beginPath(); gg.arc(0.32, 0.82, 0.07, 0, Math.PI * 2); gg.fill();
          });
          continue;
        }
        const wx = -w * 0.39 + (c + 0.5) * cellW - cellW * 0.28;
        const wy = 0.55 + r * cellH + cellH * 0.14;
        const ww = cellW * 0.56, wh = cellH * 0.58;
        P.draw((gg) => {
          gg.fillStyle = '#ffe094'; gg.fillRect(wx, wy, ww, wh);
          gg.strokeStyle = PAL.woodDark; gg.lineWidth = 0.07; gg.strokeRect(wx, wy, ww, wh);
          gg.beginPath(); gg.moveTo(wx + ww / 2, wy); gg.lineTo(wx + ww / 2, wy + wh); gg.stroke();
        });
        P.glow((gg) => { gg.fillStyle = '#fff'; gg.fillRect(wx + 0.05, wy + 0.05, ww - 0.1, wh - 0.1); });
      }
    }
    P.innerShade(PAL.inkDark, { alpha: 0.24, blurPx: 8 });
  };
  const paintGable = (P) => { P.gradient(inkShade(wallCol, -0.1, true), wallCol, 0.5); P.felt(0.75); P.innerShade(PAL.inkDark, { alpha: 0.24, blurPx: 8 }); };
  const paintRoof = (P) => { P.gradient(inkShade(roofCol, 0.12, true), inkShade(roofCol, -0.16, true), 0.5); P.marks('hatch', { color: PAL.inkBurn, alpha: 0.28, size: 0.16, angle: 1.57, density: 1.1 }); P.felt(0.6); };
  return boxFold({ w, d, wallH, roofH, overhang: 0.45, paper, seed, thickness: 0.06, edgeWidth: 0.042, paints: { front: paintFront, gable: paintGable, roof: paintRoof } });
}

export function buildParkedCar(paper, cfg = {}, PAL = BASE_PAL) {
  const g = new THREE.Group();
  const seed = cfg.seed || 450;
  const bodyCol = cfg.body_color || '#4a6b7c';
  const roofCol = cfg.roof_color || '#f2ead8';
  const sidePaint = (P) => {
    const { box } = P;
    P.gradient(inkShade(bodyCol, 0.1, true), inkShade(bodyCol, -0.14, true), 0.5); P.felt(0.8);
    P.layer((gg) => { D.rect(gg, box.x0 - 0.1, box.y0 + box.h * 0.42, box.w + 0.2, box.h * 0.14); }, roofCol, { lip: 0.5, depth: 0.6 });
    P.layer((gg) => {
      D.ell(gg, box.x0 + box.w * 0.24, box.y0 + box.h * 0.22, box.w * 0.13, box.h * 0.34);
      D.ell(gg, box.x0 + box.w * 0.76, box.y0 + box.h * 0.22, box.w * 0.13, box.h * 0.34);
    }, '#2e3036', { lip: 0.5, depth: 0.7 });
    P.draw((gg) => {
      gg.fillStyle = PAL.cream;
      D.ell(gg, box.x0 + box.w * 0.24, box.y0 + box.h * 0.22, box.w * 0.05, box.h * 0.13);
      D.ell(gg, box.x0 + box.w * 0.76, box.y0 + box.h * 0.22, box.w * 0.05, box.h * 0.13);
    });
    P.innerShade('#1f2228', { alpha: 0.3, blurPx: 6 });
  };
  const endPaint = (isFront) => (P) => {
    const { box } = P;
    P.gradient(inkShade(bodyCol, 0.1, true), inkShade(bodyCol, -0.14, true), 0.5); P.felt(0.8);
    const lCol = isFront ? PAL.glow : '#c84b36';
    P.draw((gg) => { gg.fillStyle = lCol; D.ell(gg, box.x0 + box.w * 0.2, box.y0 + box.h * 0.64, box.w * 0.12, box.h * 0.16); D.ell(gg, box.x0 + box.w * 0.8, box.y0 + box.h * 0.64, box.w * 0.12, box.h * 0.16); });
    P.glow((gg) => { gg.fillStyle = '#fff'; D.ell(gg, box.x0 + box.w * 0.2, box.y0 + box.h * 0.64, box.w * 0.12, box.h * 0.16); D.ell(gg, box.x0 + box.w * 0.8, box.y0 + box.h * 0.64, box.w * 0.12, box.h * 0.16); });
  };
  const chassis = prismFold([[-2.2, -1.05], [2.2, -1.05], [2.2, 1.05], [-2.2, 1.05]], {
    h: 1.22, roof: 'flat', paper, seed, thickness: 0.055, edgeWidth: 0.038,
    paints: { wall: [sidePaint, endPaint(true), sidePaint, endPaint(false)], lid: (P) => { P.fill(inkShade(bodyCol, 0.08, true)); P.felt(0.75); } },
  });
  const cabin = prismFold([[-1.35, -0.88], [1.15, -0.88], [1.15, 0.88], [-1.35, 0.88]], {
    h: 0.96, roof: 'flat', paper, seed: seed + 3, thickness: 0.055, edgeWidth: 0.038,
    paints: {
      wall: (P) => {
        const { box } = P; P.fill(bodyCol); P.felt(0.75);
        P.draw((gg) => { gg.fillStyle = '#f6d58a'; gg.fillRect(box.x0 + box.w * 0.1, box.y0 + box.h * 0.18, box.w * 0.35, box.h * 0.62); gg.fillRect(box.x0 + box.w * 0.55, box.y0 + box.h * 0.18, box.w * 0.35, box.h * 0.62); });
        P.glow((gg) => { gg.fillStyle = '#fff'; gg.fillRect(box.x0 + box.w * 0.12, box.y0 + box.h * 0.2, box.w * 0.31, box.h * 0.58); gg.fillRect(box.x0 + box.w * 0.57, box.y0 + box.h * 0.2, box.w * 0.31, box.h * 0.58); });
      },
      lid: (P) => { P.fill(roofCol); P.felt(0.8); },
    },
  });
  cabin.position.set(0, 1.22, 0);
  g.add(chassis, cabin);
  g.userData.follow = (p) => { chassis.userData.follow?.(p); cabin.userData.follow?.(p); };
  g.userData.follow(1);
  return g;
}

export function buildModernArch(paper, cfg = {}, PAL = BASE_PAL) {
  const w = cfg.w || 7.6, h = cfg.wall_h || 5.2, seed = cfg.seed || 480;
  const col = cfg.plaster_color || '#e8dfc9', trim = cfg.pillar_color || PAL.cinnabar;
  const [pts, paint] = drawnPiece((g, ink) => {
    g.fillStyle = ink(col);
    D.rect(g, -w / 2, 0, w * 0.26, h, 0.06);
    D.rect(g, w / 2 - w * 0.26, 0, w * 0.26, h, 0.06);
    D.rect(g, -w / 2 - 0.25, h * 0.72, w + 0.5, h * 0.30, 0.08);
    g.fillStyle = ink(trim, 'print');
    D.rect(g, -w / 2 - 0.15, h * 0.75, w + 0.3, h * 0.07);
    g.fillStyle = ink(PAL.goldLeaf, 'print');
    D.rect(g, -w * 0.28, h * 0.84, w * 0.56, h * 0.11, 0.03);
  }, { w: w + 0.8, h: h + 0.4, name: 'modern-arch' });
  return makeCard(pts, { paint, paper, thickness: 0.065, edgeWidth: 0.045, seed, pxPerUnit: 46 });
}

// ============================================================
// 5. SIGNS, PROPS & LANTERNS
// ============================================================
export function makeSignPiece(cfg = {}, PAL = BASE_PAL) {
  const kind = cfg.kind || 'seal_stele';
  if (kind === 'signpost') {
    return drawnPiece((g, ink) => {
      g.fillStyle = ink(PAL.woodDark); D.rect(g, -0.14, 0, 0.28, 2.6, 0.05);
      g.fillStyle = ink('#c9985a'); D.poly(g, [[-0.95, 1.75], [0.85, 1.75], [1.18, 2.02], [0.85, 2.3], [-0.95, 2.3]]);
      g.fillStyle = ink('#b47c44'); D.poly(g, [[0.92, 1.15], [-0.82, 1.15], [-1.14, 1.4], [-0.82, 1.66], [0.92, 1.66]]);
      g.fillStyle = ink(PAL.inkDark, 'print'); D.rect(g, -0.65, 1.98, 1.15, 0.08);
    }, { w: 2.5, h: 2.7, name: 'signpost' });
  }
  if (kind === 'prayer_post') {
    return drawnPiece((g, ink) => {
      g.fillStyle = ink(PAL.woodDark); D.rect(g, -0.14, 0, 0.28, 2.75, 0.05);
      g.fillStyle = ink('#d86832'); D.poly(g, [[0.1, 2.58], [0.95, 2.42], [0.85, 2.02], [0.1, 2.15]]);
      g.fillStyle = ink('#4c805e'); D.poly(g, [[-0.1, 2.18], [-0.92, 2.0], [-0.82, 1.62], [-0.1, 1.76]]);
      g.fillStyle = ink(PAL.cream); D.poly(g, [[0.1, 1.8], [0.82, 1.66], [0.74, 1.32], [0.1, 1.44]]);
    }, { w: 2.1, h: 2.85, name: 'prayer-post' });
  }
  if (kind === 'guitar_stand') {
    return drawnPiece((g, ink) => {
      g.fillStyle = ink(PAL.woodDark); D.rect(g, -0.45, 0, 0.9, 0.22, 0.06);
      g.fillStyle = ink('#c98642'); D.ell(g, 0, 0.68, 0.58, 0.58); D.ell(g, 0, 1.38, 0.42, 0.42);
      g.fillStyle = ink('#6a3f22'); D.rect(g, -0.12, 1.65, 0.24, 1.15, 0.04); D.rect(g, -0.2, 2.68, 0.4, 0.36, 0.06);
      g.fillStyle = ink(PAL.inkDark, 'print'); D.ell(g, 0, 1.18, 0.19, 0.19);
    }, { w: 1.4, h: 3.15, name: 'guitar' });
  }
  if (kind === 'bench') {
    return drawnPiece((g, ink) => {
      g.fillStyle = ink(PAL.woodDark); D.rect(g, -1.15, 0, 0.24, 0.95, 0.05); D.rect(g, 0.91, 0, 0.24, 0.95, 0.05);
      g.fillStyle = ink('#b27c4a'); D.rect(g, -1.35, 0.72, 2.7, 0.32, 0.07); D.rect(g, -1.32, 1.12, 2.64, 0.44, 0.08);
    }, { w: 2.9, h: 1.7, name: 'bench' });
  }
  if (kind === 'camp_chair') {
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#6d5a48');
      D.poly(g, [[-0.65, 0], [-0.46, 0], [0.35, 0.95], [0.18, 0.95]]);
      D.poly(g, [[0.65, 0], [0.46, 0], [-0.35, 0.95], [-0.18, 0.95]]);
      g.fillStyle = ink('#e4dac2'); D.rect(g, -0.7, 0.75, 1.4, 0.34, 0.08); D.rect(g, -0.62, 1.02, 1.24, 0.82, 0.14);
    }, { w: 1.6, h: 1.95, name: 'camp-chair' });
  }
  // Default: seal_stele
  const badge = (cfg.badge || '宋').slice(0, 1);
  const titleChars = (cfg.text || '长卷').slice(0, 4);
  const [pts, basePaint] = drawnPiece((g, ink) => {
    g.fillStyle = ink('#5e3e28'); D.rect(g, -0.11, 0, 0.22, 1.12);
    g.fillStyle = ink('#f4edd9'); D.rect(g, -0.84, 0.84, 1.68, 2.38, 0.08);
    g.fillStyle = ink(PAL.cinnabar, 'print'); D.rect(g, -0.70, 0.98, 1.40, 2.10, 0.04);
    g.fillStyle = ink('#f6efdc', 'print');    D.rect(g, -0.62, 1.06, 1.24, 1.94, 0.03);
    g.fillStyle = ink(PAL.cinnabar, 'print'); D.rect(g, -0.34, 2.28, 0.68, 0.58, 0.04);
  }, { w: 1.95, h: 3.35, name: `stele-${cfg.label || 'sign'}` });
  const paint = (P) => {
    basePaint(P);
    P.draw((gg) => {
      gg.save(); gg.scale(1, -1); gg.textAlign = 'center'; gg.textBaseline = 'middle';
      gg.fillStyle = '#f6efdc'; gg.font = 'bold 0.34px "Songti SC", serif'; gg.fillText(badge, 0, -2.57);
      gg.fillStyle = '#24292b';
      const chars = [...titleChars], n = chars.length;
      gg.font = `bold ${n <= 2 ? 0.42 : 0.32}px "Songti SC", "Kaiti SC", serif`;
      chars.forEach((ch, i) => gg.fillText(ch, 0, -(n <= 2 ? (1.92 - i * 0.50) : (2.02 - i * 0.36))));
      gg.restore();
    });
  };
  return [pts, paint];
}

export function makeLanternPiece(kind = 'palace_lantern', warm = true, PAL = BASE_PAL) {
  if (kind === 'street_lamp') {
    return drawnPiece((g, ink) => {
      g.fillStyle = ink('#3b322c');
      D.rect(g, -0.34, 0, 0.68, 0.22, 0.06); D.rect(g, -0.11, 0.16, 0.22, 3.05, 0.05);
      D.rect(g, -0.34, 3.1, 0.68, 0.72, 0.1); D.poly(g, [[-0.48, 3.76], [0, 4.18], [0.48, 3.76]]);
      g.fillStyle = ink(warm ? PAL.glow : '#a8c6e8'); D.rect(g, -0.22, 3.22, 0.44, 0.48, 0.06);
    }, { w: 1.1, h: 4.3, name: 'street-lamp' });
  }
  return drawnPiece((g, ink) => {
    g.fillStyle = ink('#563722'); D.rect(g, -0.10, 0, 0.20, 2.75); D.rect(g, -0.10, 2.58, 0.82, 0.13); D.rect(g, 0.52, 2.38, 0.08, 0.24);
    g.fillStyle = ink('#ffe08c'); D.rect(g, 0.32, 1.80, 0.48, 0.58, 0.14);
    g.fillStyle = ink(PAL.cinnabar); D.rect(g, 0.27, 2.34, 0.58, 0.12, 0.04); D.rect(g, 0.29, 1.72, 0.54, 0.11, 0.03);
    g.fillStyle = ink(PAL.goldLeaf); D.rect(g, 0.52, 1.44, 0.07, 0.28);
  }, { w: 1.45, h: 2.9, name: 'palace-lantern' });
}

// ============================================================
// 6. ZERO-CLIPPING 3D PAPER DOLLS (Historical & Modern!)
// ============================================================
function dollHelpers(paper, T = 0.05, GAP = 0.036, pxPerUnit = 70) {
  const ext = ([pts]) => pts.reduce((e, [x, y]) => ({
    x0: Math.min(e.x0, x), x1: Math.max(e.x1, x), y0: Math.min(e.y0, y), y1: Math.max(e.y1, y),
  }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
  const behind = (piece, z0) => z0 - T / 2 - GAP - ext(piece).x1;
  const band = (pts, lo, hi, k = 1) => [[lo, 1], [hi, -1]].reduce((poly, [v, s]) => {
    const out = [], ok = (p) => s * (p[k] - v) >= 0;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      if (ok(a)) out.push(a);
      if (ok(a) !== ok(b)) {
        const t = (v - a[k]) / (b[k] - a[k]);
        out.push(k ? [a[0] + (b[0] - a[0]) * t, v] : [v, a[1] + (b[1] - a[1]) * t]);
      }
    });
    return out;
  }, pts);
  const card = (body, [pts, paint], s, { x = 0, y = 0, z = 0, ry = 0, parent = body, back = 'mirror', name = '', cut = null } = {}) => {
    const m = makeCard(pts, { paint, paper, thickness: T, edgeWidth: 0.036, pxPerUnit, seed: s, back, folds: [], geomPts: cut });
    m.position.set(x, y, z); m.rotation.y = ry; m.name = name; parent.add(m); return m;
  };
  const plain = (c, PAL) => (P) => { P.gradient(inkShade(c, 0.08), inkShade(c, -0.12), 0.5); P.felt(0.58); P.innerShade(PAL.inkDark, { alpha: 0.20, blurPx: 7 }); };
  return { ext, behind, band, card, plain };
}

export function buildHistoricalDoll(paper, cfg = {}, PAL = BASE_PAL) {
  const seed = cfg.seed || 700;
  const robe = cfg.robe || PAL.robeWhite;
  const robeSide = cfg.robe_side || inkShade(robe, -0.14);
  const trim = cfg.trim || PAL.pearWhite;
  const sash = cfg.sash || PAL.goldLeaf;
  const hat = cfg.hat || 'futou';
  const beard = cfg.beard || 'none';
  const prop = cfg.prop || 'scroll';
  const fishPouch = !!cfg.fish_pouch;
  const scale = cfg.scale || 1.0;

  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  const PROFILE = -Math.PI / 2, T = 0.05, GAP = 0.036, SIDE = 0.016;
  const { ext, behind, band, card, plain } = dollHelpers(paper, T, GAP, 72);
  const Z = { hat: 0.18, face: 0.09, robe: 0, legs: -0.23 };

  const torsoFront = drawnPiece((gg, ink) => {
    gg.fillStyle = ink(robe); D.poly(gg, [[-0.50, 0], [0.50, 0], [0.39, 1.48], [-0.39, 1.48]]);
    gg.fillStyle = ink(trim, 'print');
    if (hat === 'topknot' || hat === 'dongpo_hat') {
      D.poly(gg, [[-0.22, 1.46], [-0.08, 1.46], [0.18, 0.96], [0.06, 0.92]]);
      D.poly(gg, [[0.22, 1.46], [0.08, 1.46], [-0.06, 1.18], [0.04, 1.14]]);
    } else {
      D.ell(gg, 0, 1.40, 0.24, 0.14);
      gg.fillStyle = ink(robe, 'print'); D.ell(gg, 0, 1.44, 0.18, 0.10);
      gg.fillStyle = ink(inkShade(robe, -0.18), 'print'); D.rect(gg, -0.49, 0.04, 0.98, 0.12);
    }
    gg.fillStyle = ink(sash, 'print'); D.rect(gg, -0.40, 0.80, 0.80, 0.14, 0.03);
    if (hat === 'futou' || hat === 'tang_cap') {
      gg.fillStyle = ink(PAL.goldSoft, 'print');
      for (const bx of [-0.28, -0.10, 0.10, 0.28]) D.rect(gg, bx - 0.05, 0.82, 0.10, 0.10, 0.02);
    }
    if (fishPouch) {
      gg.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(gg, 0.20, 0.44, 0.14, 0.34, 0.05);
      gg.fillStyle = ink(PAL.cinnabar, 'print'); D.rect(gg, 0.24, 0.52, 0.06, 0.18);
    } else {
      gg.fillStyle = ink(sash, 'print'); D.rect(gg, -0.06, 0.36, 0.12, 0.46, 0.02);
    }
  }, { w: 1.06, h: 1.54, name: 'robe' });
  const torsoY = 0.58, jx = ext(torsoFront);
  card(body, torsoFront, seed + 1, { y: torsoY, z: Z.robe, back: plain(inkShade(robe, -0.06), PAL), name: 'robe' });

  const torsoSidePiece = drawnPiece((gg, ink) => {
    gg.fillStyle = ink(robeSide); D.poly(gg, [[-0.24, 0], [0.24, 0], [0.18, 1.42], [-0.18, 1.42]]);
  }, { w: 0.54, h: 1.48, name: 'robe-side' });
  const torsoSideZ = behind(torsoSidePiece, Z.robe), torsoBack = Z.robe - T / 2 - GAP - 0.30;
  card(body, torsoSidePiece, seed + 2, { y: torsoY + 0.02, z: torsoSideZ, ry: PROFILE, name: 'robe-side', cut: band(torsoSidePiece[0], torsoBack - torsoSideZ, 9, 0) });

  const legF = (i) => drawnPiece((gg, ink) => {
    gg.fillStyle = ink(inkShade(robe, -0.22)); D.rect(gg, -0.10, 0.18, 0.20, 0.62, 0.04);
    gg.fillStyle = ink('#23201e'); D.rect(gg, -0.12, 0, 0.24, 0.20, 0.06);
  }, { w: 0.30, h: 0.84, name: `leg-${i}` });
  const hipX = ext(legF(0)).x1 + T / 2 + SIDE;
  const legs = [-hipX, hipX].map((x, i) => {
    const hip = new THREE.Group(); hip.position.set(x, 0.82, Z.legs); body.add(hip);
    card(body, legF(i), seed + 10 + i, { y: -0.82, parent: hip, name: `leg-${i}` });
    return hip;
  });

  const hairCol = beard === 'white' ? '#dcd8cc' : '#232220', skinCol = '#f5dfc2';
  const facePiece = drawnPiece((gg, ink) => {
    gg.fillStyle = ink(hairCol); D.ell(gg, 0, 0.44, 0.36, 0.36);
    gg.fillStyle = ink(skinCol); D.ell(gg, 0, 0.36, 0.32, 0.34);
    gg.fillStyle = ink(PAL.inkBurn, 'print');
    D.ell(gg, -0.11, 0.39, 0.036, 0.040); D.ell(gg, 0.11, 0.39, 0.036, 0.040);
    D.rect(gg, -0.17, 0.46, 0.12, 0.026); D.rect(gg, 0.05, 0.46, 0.12, 0.026);
    gg.fillStyle = ink('#a85846', 'print'); D.rect(gg, -0.065, 0.21, 0.13, 0.028, 0.014);
    if (beard === 'mid' || beard === 'white') {
      gg.fillStyle = ink(hairCol);
      const bLen = beard === 'white' ? 0.30 : 0.18;
      D.poly(gg, [[-0.14, 0.16], [0.14, 0.16], [0.06, 0.16 - bLen], [-0.06, 0.16 - bLen]]);
      D.poly(gg, [[-0.15, 0.22], [0.15, 0.22], [0.19, 0.16], [-0.19, 0.16]]);
    }
  }, { w: 0.88, h: 0.96, name: 'face' });
  card(body, facePiece, seed + 4, { y: 1.98, z: Z.face, back: plain(hairCol, PAL), name: 'face' });

  if (hat !== 'none') {
    const hatPiece = drawnPiece((gg, ink) => {
      if (hat === 'topknot') {
        gg.fillStyle = ink('#222426'); D.ell(gg, 0, 0.18, 0.28, 0.22); D.ell(gg, 0, 0.42, 0.18, 0.18);
        gg.fillStyle = ink(PAL.malachite2, 'print'); D.rect(gg, -0.20, 0.30, 0.40, 0.08, 0.03);
        gg.fillStyle = ink(PAL.goldLeaf, 'print'); D.ell(gg, 0, 0.34, 0.06, 0.06);
      } else if (hat === 'dongpo_hat') {
        gg.fillStyle = ink('#26282b'); D.rect(gg, -0.34, 0.02, 0.68, 0.62, 0.12);
        gg.fillStyle = ink('#444a50', 'print'); D.rect(gg, -0.34, 0.06, 0.68, 0.10);
      } else if (hat === 'tang_cap') {
        gg.fillStyle = ink('#1e2226'); D.rect(gg, -0.34, 0.02, 0.68, 0.48, 0.16);
        D.poly(gg, [[-0.32, 0.18], [-0.62, 0.02], [-0.56, -0.06], [-0.28, 0.10]]);
        D.poly(gg, [[0.32, 0.18], [0.62, 0.02], [0.56, -0.06], [0.28, 0.10]]);
        gg.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(gg, -0.28, 0.08, 0.56, 0.06);
      } else {
        gg.fillStyle = ink('#1e2226'); D.rect(gg, -0.32, 0.02, 0.64, 0.48, 0.14);
        D.rect(gg, -1.04, 0.16, 2.08, 0.10, 0.04);
        gg.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(gg, -0.30, 0.06, 0.60, 0.055);
      }
    }, { w: 2.16, h: 0.78, name: 'hat' });
    card(body, hatPiece, seed + 6, { y: 2.51, z: Z.hat, name: 'hat' });
  }

  const armArt = (isRight) => drawnPiece((gg, ink) => {
    gg.fillStyle = ink(robe); D.poly(gg, [[-0.13, 0.86], [0.13, 0.86], [0.22, 0.12], [-0.17, 0.12]]);
    gg.fillStyle = ink(skinCol); D.ell(gg, 0, 0.08, 0.08, 0.08);
    if (isRight && prop === 'scroll') {
      gg.fillStyle = ink('#efe5cc'); D.rect(gg, -0.06, -0.05, 0.46, 0.15, 0.03);
      gg.fillStyle = ink(PAL.cinnabar, 'print'); D.rect(gg, 0.36, -0.06, 0.07, 0.17);
    } else if (isRight && prop === 'hu_tablet') {
      gg.fillStyle = ink('#f6f0de'); D.poly(gg, [[-0.04, 0.02], [0.10, 0.02], [0.16, 0.94], [-0.02, 0.94]]);
      gg.fillStyle = ink(PAL.goldLeaf, 'print'); D.rect(gg, 0.0, 0.08, 0.09, 0.08);
    } else if (isRight && prop === 'fan') {
      gg.fillStyle = ink('#f5eedc'); D.poly(gg, [[0, 0.06], [0.44, 0.48], [0.12, 0.64], [-0.18, 0.50]]);
      gg.fillStyle = ink(PAL.timber, 'print'); D.rect(gg, -0.03, 0.02, 0.06, 0.24);
    }
  }, { w: 0.96, h: 2.1, name: isRight ? 'arm-r' : 'arm-l' });
  const shoulderX = jx.x1 + 0.17 + SIDE;
  const arms = [-shoulderX, shoulderX].map((x, i) => {
    const sh = new THREE.Group(); sh.position.set(x, 1.98, Z.robe); body.add(sh);
    card(body, armArt(i === 1), seed + 30 + i, { y: -0.82, parent: sh, name: `arm-${i}` });
    return sh;
  });

  const legLen = 0.82 * 1.15, stepLen = 1.12, R = stepLen / (2 * legLen);
  const legFn = (ph, gait) => {
    const u = ((ph / Math.PI) % 2 + 2) % 2, A = gait * R;
    if (u >= 1) return A * (3 - 2 * u);
    const e = u * u * (3 - 2 * u);
    return A * (2 * e - 1);
  };
  g.userData.stride = (walked, gait) => {
    const ph = walked / stepLen * Math.PI, l0 = legFn(ph, gait), l1 = legFn(ph + Math.PI, gait);
    legs[0].rotation.x = -l0; legs[1].rotation.x = -l1;
    arms[0].rotation.x = l0 * 0.42; arms[1].rotation.x = l1 * 0.26;
    body.position.y = Math.abs(Math.sin(ph)) * 0.028 * gait;
  };
  g.scale.setScalar(scale);
  return g;
}

export function buildModernDoll(paper, cfg = {}, PAL = BASE_PAL) {
  const seed = cfg.seed || 720;
  const coat = cfg.coat || cfg.robe || '#c85a44';
  const coatSide = cfg.robe_side || inkShade(coat, -0.14, true);
  const innerTop = cfg.inner_top || '#f3e9d2';
  const trousers = cfg.trousers || '#364454';
  const shoe = '#3e291c', skin = '#f5dec2';
  const hair = cfg.hair || '#26201c', hairStyle = cfg.hair_style || 'fluffy';
  const beanie = cfg.beanie || (cfg.hat === 'beanie' ? PAL.cinnabar : null);
  const glasses = !!cfg.glasses, guitar = cfg.prop === 'guitar';
  const scale = cfg.scale || 1.0;

  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  const PROFILE = -Math.PI / 2, T = 0.05, GAP = 0.036, SIDE = 0.016;
  const { ext, behind, band, card, plain } = dollHelpers(paper, T, GAP, 68);
  const Z = { hat: 0.18, face: 0.09, coat: 0, legs: -0.22 };

  const torsoFront = drawnPiece((gg, ink) => {
    gg.fillStyle = ink(coat); D.rect(gg, -0.37, 0, 0.74, 1.28, 0.2);
    gg.fillStyle = ink(innerTop); D.poly(gg, [[-0.2, 1.28], [0.2, 1.28], [0.13, 0.22], [-0.13, 0.22]]);
    gg.fillStyle = ink(inkShade(coat, -0.26, true), 'print');
    D.rect(gg, -0.31, 0.2, 0.18, 0.18, 0.04); D.rect(gg, 0.13, 0.2, 0.18, 0.18, 0.04);
    gg.fillStyle = ink(PAL.stageGold, 'print'); D.ell(gg, -0.18, 0.92, 0.032, 0.032); D.ell(gg, -0.18, 0.66, 0.032, 0.032);
  }, { w: 0.84, h: 1.32, name: 'torso' });
  const torsoY = 0.78, jx = ext(torsoFront), torsoTop = torsoY + jx.y1;
  card(body, torsoFront, seed + 1, { y: torsoY, z: Z.coat, back: plain(inkShade(coat, -0.06, true), PAL), name: 'torso' });

  const torsoSidePiece = drawnPiece((gg, ink) => {
    gg.fillStyle = ink(coatSide); D.rect(gg, -0.22, 0, 0.44, 1.22, 0.16);
  }, { w: 0.52, h: 1.28, name: 'torso-side' });
  const torsoSideZ = behind(torsoSidePiece, Z.coat), torsoBack = Z.coat - T / 2 - GAP - 0.30;
  card(body, torsoSidePiece, seed + 2, { y: 0.80, z: torsoSideZ, ry: PROFILE, name: 'torso-side', cut: band(torsoSidePiece[0], torsoBack - torsoSideZ, 9, 0) });

  const legF = (i) => drawnPiece((gg, ink) => {
    gg.fillStyle = ink(trousers); D.rect(gg, -0.10, 0.18, 0.20, 0.80, 0.05);
    gg.fillStyle = ink(shoe); D.rect(gg, -0.12, 0, 0.24, 0.22, 0.07);
  }, { w: 0.30, h: 1.02, name: `leg-${i}` });
  const hipX = ext(legF(0)).x1 + T / 2 + SIDE;
  const legs = [-hipX, hipX].map((x, i) => {
    const hip = new THREE.Group(); hip.position.set(x, 0.96, Z.legs); body.add(hip);
    card(body, legF(i), seed + 10 + i, { y: -0.98, parent: hip, name: `leg-${i}` });
    return hip;
  });

  const facePiece = drawnPiece((gg, ink) => {
    gg.fillStyle = ink(hair);
    if (hairStyle === 'bob' || hairStyle === 'long') {
      D.ell(gg, 0, 0.44, 0.48, 0.44); D.rect(gg, -0.46, 0.06, 0.92, 0.46, 0.16);
    } else if (hairStyle === 'spiky') {
      D.ell(gg, 0, 0.48, 0.44, 0.42); D.poly(gg, [[-0.42, 0.56], [-0.28, 0.94], [-0.08, 0.78], [0.12, 0.96], [0.3, 0.78], [0.44, 0.88], [0.42, 0.5]]);
    } else {
      D.ell(gg, 0, 0.46, 0.43, 0.42);
    }
    gg.fillStyle = ink(skin); D.ell(gg, 0, 0.36, 0.33, 0.35);
    gg.fillStyle = ink(hair, 'print'); D.poly(gg, [[-0.32, 0.52], [0.32, 0.52], [0.24, 0.7], [-0.26, 0.7]]);
    gg.fillStyle = ink('#26170e', 'print'); D.ell(gg, -0.11, 0.36, 0.038, 0.046); D.ell(gg, 0.11, 0.36, 0.038, 0.046);
    gg.fillStyle = ink('#dca088', 'print'); D.ell(gg, -0.2, 0.27, 0.045, 0.025); D.ell(gg, 0.2, 0.27, 0.045, 0.025);
    gg.fillStyle = ink('#9e4e3a', 'print'); D.rect(gg, -0.06, 0.17, 0.12, 0.03, 0.015);
    if (glasses) {
      gg.strokeStyle = ink('#52463e', 'print'); gg.lineWidth = 0.032;
      gg.beginPath(); gg.arc(-0.12, 0.36, 0.095, 0, Math.PI * 2); gg.stroke();
      gg.beginPath(); gg.arc(0.12, 0.36, 0.095, 0, Math.PI * 2); gg.stroke();
      gg.beginPath(); gg.moveTo(-0.025, 0.37); gg.lineTo(0.025, 0.37); gg.stroke();
    }
  }, { w: 1.05, h: 1.05, name: 'face' });
  card(body, facePiece, seed + 4, { y: 1.92, z: Z.face, back: plain(hair, PAL), name: 'face' });

  if (beanie) {
    const bn = drawnPiece((gg, ink) => {
      gg.fillStyle = ink(beanie); D.rect(gg, -0.34, 0, 0.68, 0.42, 0.2);
      gg.fillStyle = ink(inkShade(beanie, -0.2, true)); D.rect(gg, -0.36, 0, 0.72, 0.13, 0.05);
    }, { w: 0.78, h: 0.48, name: 'beanie' });
    card(body, bn, seed + 6, { y: 2.48, z: Z.hat, name: 'beanie' });
  }

  const armArt = (nm) => drawnPiece((gg, ink) => {
    gg.fillStyle = ink(coat); D.rect(gg, -0.095, 0.14, 0.19, 0.66, 0.08);
    gg.fillStyle = ink(skin); D.ell(gg, 0, 0.08, 0.085, 0.08);
  }, { w: 0.28, h: 0.86, name: nm });
  const shoulderX = jx.x1 + ext(armArt('a')).x1 + SIDE;
  const arms = [-shoulderX, shoulderX].map((x, i) => {
    const sh = new THREE.Group(); sh.position.set(x, 1.98, Z.coat); body.add(sh);
    card(body, armArt(`arm-${i}`), seed + 30 + i, { y: -0.80, parent: sh, name: `arm-${i}` });
    return sh;
  });

  if (guitar) {
    const gtr = drawnPiece((gg, ink) => {
      gg.fillStyle = ink('#c98642'); D.ell(gg, -0.08, 0.46, 0.42, 0.44); D.ell(gg, 0.04, 0.96, 0.3, 0.32);
      gg.fillStyle = ink('#683d20'); D.poly(gg, [[0.04, 1.15], [0.22, 1.12], [0.44, 2.08], [0.28, 2.12]]);
      gg.fillStyle = ink(PAL.inkDark, 'print'); D.ell(gg, 0, 0.8, 0.13, 0.13);
    }, { w: 1.1, h: 2.2, name: 'guitar' });
    card(body, gtr, seed + 50, { y: 0.88, z: torsoBack - T - GAP - 0.16, name: 'guitar' });
  }

  const legLen = 0.96 * 1.15, stepLen = 1.15, R = stepLen / (2 * legLen);
  const legFn = (ph, gait) => {
    const u = ((ph / Math.PI) % 2 + 2) % 2, A = gait * R;
    if (u >= 1) return A * (3 - 2 * u);
    const e = u * u * (3 - 2 * u);
    return A * (2 * e - 1);
  };
  g.userData.stride = (walked, gait) => {
    const ph = walked / stepLen * Math.PI, l0 = legFn(ph, gait), l1 = legFn(ph + Math.PI, gait);
    legs[0].rotation.x = -l0; legs[1].rotation.x = -l1;
    arms[0].rotation.x = l0 * 0.48; arms[1].rotation.x = l1 * 0.48;
    body.position.y = Math.abs(Math.sin(ph)) * 0.03 * gait;
  };
  g.scale.setScalar(scale);
  return g;
}

export function buildDollByArchetype(paper, archetype, stageCfg, PAL) {
  if (archetype === 'modern_person') return buildModernDoll(paper, stageCfg, PAL);
  return buildHistoricalDoll(paper, stageCfg, PAL);
}
