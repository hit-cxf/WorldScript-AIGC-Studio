// style-kit.js — Unified 5-Preset Papercraft Material, Palette, Lighting Mood, Mountain & Wave Kit
// Presets: song_mudgold | song_qinglv | tang_crimson | modern_stage | editorial_warm
import * as P2 from './lib/paperkit-2d.js';

export const BASE_PAL = {
  // Silk / Cardstock grounds
  silkLight: '#efe4cb', silkWarm: '#e6d6b2', silkAged: '#d8c398', silkMist: '#f6f0df',
  // Azurite & Malachite mineral pigments
  azurite1: '#295872', azurite2: '#437996', azurite3: '#74a5ba',
  malachite1: '#286652', malachite2: '#428a6f', malachite3: '#72ae91', malachite4: '#a7ccb4',
  // Gold & Ochre
  goldDeep: '#a67534', goldLeaf: '#d9b256', goldSoft: '#ecd28a',
  ochreDeep: '#8f5e34', ochreMid: '#bc8a52', ochrePale: '#dec08c',
  // Inks
  inkBurn: '#1d2122', inkDark: '#2e3538', inkMid: '#566064', inkPale: '#858f92',
  // Accents
  cinnabar: '#b63b2b', cinnabarLit: '#cf5842',
  peachDeep: '#d87482', peachMid: '#ea9aa5', peachLight: '#f6cdd2', pearWhite: '#f7f2e4',
  mapleRed: '#c45632', mapleGold: '#de9742',
  robeWhite: '#ede6d5', robeGreen: '#32745d', robeCrimson: '#a6382b', robePurple: '#4e2f5e',
  // Water
  waterLight: '#9abbc0', waterMid: '#6895a0', waterDeep: '#3b6b7a', waterFoam: '#edf1e8',
  // Architecture & Modern accents
  tileCyan: '#42616a', tileGold: '#a8823c', tileInk: '#3a4850',
  plaster: '#f2ebd9', stoneLight: '#dcd5c2', stoneMid: '#b5ae9a', timber: '#6e4429',
  cream: '#f3e9d2', glow: '#ffc864', wood: '#8e5c3a', woodDark: '#5b3922',
  stageRed: '#c4523e', stageGold: '#dfa042', dormWall: '#ecdac0', dormRoof: '#a6543c',
  camphorA: '#6c8a56', camphorB: '#859c58', winterPine: '#3e545a', snowCap: '#eae7df',
  towerWall: '#526074', cabinWall: '#b98b60', cabinRoof: '#525f6e',
};

export const STYLE_PRESETS = {
  song_mudgold: {
    id: 'song_mudgold',
    isModern: false,
    palette: { ...BASE_PAL },
    stock: { kind: 'xuan_gold', color: '#efe4cb', fibres: 1.2, mottle: 0.075, grain: 0.034, tooth: 0.052, goldFlecks: 1.4 },
    defaultMood: 'yutang_gold',
    defaultMountainStyle: 'spring_qinglv',
    defaultFlora: ['pine', 'bamboo', 'willow', 'peach', 'peony', 'sedge', 'rock'],
    post: { exposure: 0.86, contrast: 1.13, saturation: 1.02, greenDesat: 0.07, focusBand: 0.34, ramp: 0.30, maxBlur: 15, nearGain: 1.50, depthWeight: 0.80, ao: 1.0, aoRadius: 1.5, aoTint: '#484232' },
    roadColor: '#f3ecda',
    routeDashColor: 'rgba(182, 59, 43, 0.42)',
  },
  song_qinglv: {
    id: 'song_qinglv',
    isModern: false,
    palette: {
      ...BASE_PAL,
      silkLight: '#ede2c8', silkWarm: '#e4d5b4', silkAged: '#d5c199', silkMist: '#f4eedc',
      azurite1: '#26526a', azurite2: '#3f748d', azurite3: '#6b9bad',
      malachite1: '#26614e', malachite2: '#3f836a', malachite3: '#6ea68a', malachite4: '#a3c6ae',
      waterMid: '#699094', waterDeep: '#3d636e',
      cinnabar: '#b43a28', tileCyan: '#4b646b',
    },
    stock: { kind: 'xuan_silk', color: '#ede2c8', fibres: 1.15, mottle: 0.085, grain: 0.038, tooth: 0.055, goldFlecks: 0.9 },
    defaultMood: 'dawn_jade',
    defaultMountainStyle: 'qinglv',
    defaultFlora: ['bamboo', 'pine', 'willow', 'pear', 'sedge', 'rock'],
    post: { exposure: 0.85, contrast: 1.14, saturation: 1.00, greenDesat: 0.08, focusBand: 0.34, ramp: 0.30, maxBlur: 15, nearGain: 1.50, depthWeight: 0.80, ao: 1.0, aoRadius: 1.5, aoTint: '#3e4238' },
    roadColor: '#efe7d4',
    routeDashColor: 'rgba(180, 58, 40, 0.40)',
  },
  tang_crimson: {
    id: 'tang_crimson',
    isModern: false,
    palette: {
      ...BASE_PAL,
      silkLight: '#f0dfc0', silkWarm: '#e5cc9c', silkAged: '#d6b47a', silkMist: '#f8efdc',
      azurite1: '#234670', azurite2: '#3d6898', azurite3: '#6e94be',
      malachite1: '#2a6c4e', malachite2: '#468d6c', malachite3: '#76b092',
      cinnabar: '#b83426', cinnabarLit: '#d8523c',
      goldLeaf: '#dfa93d', goldSoft: '#f2cf7e', tileGold: '#b88830', tileCyan: '#34586a',
    },
    stock: { kind: 'xuan_gold', color: '#f0dfc0', fibres: 1.1, mottle: 0.08, grain: 0.035, tooth: 0.05, goldFlecks: 1.7 },
    defaultMood: 'tang_palace',
    defaultMountainStyle: 'tang_gold',
    defaultFlora: ['peony', 'willow', 'peach', 'pine', 'bamboo', 'rock'],
    post: { exposure: 0.87, contrast: 1.13, saturation: 1.05, greenDesat: 0.06, focusBand: 0.34, ramp: 0.30, maxBlur: 15, nearGain: 1.50, depthWeight: 0.80, ao: 1.0, aoRadius: 1.5, aoTint: '#503d2a' },
    roadColor: '#f3e5c8',
    routeDashColor: 'rgba(184, 52, 38, 0.46)',
  },
  modern_stage: {
    id: 'modern_stage',
    isModern: true,
    palette: {
      ...BASE_PAL,
      silkLight: '#e4dac0', silkWarm: '#d5cda8', silkAged: '#bfb690', silkMist: '#f3e9d2',
      inkBurn: '#2a1d13', inkDark: '#342317', inkMid: '#645244',
      waterLight: '#8ab4b8', waterMid: '#659ea2', waterDeep: '#477b82',
      malachite1: '#4c7c6e', malachite2: '#6c8a56', malachite3: '#859c58',
    },
    stock: { kind: 'cardstock', color: '#f3e9d2', fibres: 1.25, mottle: 0.08, grain: 0.042, tooth: 0.065, goldFlecks: 0.0 },
    defaultMood: 'summer_sun',
    defaultMountainStyle: 'warm_hills',
    defaultFlora: ['camphor', 'bush_flower', 'peach', 'pine', 'rock'],
    post: { exposure: 0.88, contrast: 1.12, saturation: 1.02, greenDesat: 0.14, focusBand: 0.35, ramp: 0.30, maxBlur: 15, nearGain: 1.48, depthWeight: 0.78, ao: 1.0, aoRadius: 1.45, aoTint: '#4a3a2a' },
    roadColor: '#f0e2be',
    routeDashColor: 'rgba(142, 92, 58, 0.36)',
  },
  editorial_warm: {
    id: 'editorial_warm',
    isModern: true,
    palette: {
      ...BASE_PAL,
      silkLight: '#eee6d6', silkWarm: '#e3d8c2', silkAged: '#d2c3a8', silkMist: '#f6f1e6',
      inkBurn: '#202428', inkDark: '#2f353b', inkMid: '#5e666e',
      cinnabar: '#c24e3a', goldLeaf: '#c89b4b',
      malachite1: '#3d6962', malachite2: '#5c877c', malachite3: '#88aa9e',
      waterMid: '#5f8694', waterDeep: '#3d6170',
    },
    stock: { kind: 'kraft', color: '#eee6d6', fibres: 1.3, mottle: 0.07, grain: 0.045, tooth: 0.068, goldFlecks: 0.0 },
    defaultMood: 'editorial_day',
    defaultMountainStyle: 'warm_hills',
    defaultFlora: ['camphor', 'pine', 'birch', 'bush_flower', 'rock'],
    post: { exposure: 0.88, contrast: 1.12, saturation: 0.96, greenDesat: 0.12, focusBand: 0.35, ramp: 0.30, maxBlur: 14, nearGain: 1.45, depthWeight: 0.78, ao: 1.0, aoRadius: 1.4, aoTint: '#423c34' },
    roadColor: '#f2ead8',
    routeDashColor: 'rgba(194, 78, 58, 0.38)',
  },
};

export const MOOD_PRESETS = {
  dawn_jade: {
    key: '#ffe8c6', ki: 3.05, fill: '#e8e4d4', fi: 0.92, sky: '#faf4e2', skyG: '#aea892', si: 0.48,
    leak: '#5e624a', wrap: 0.31, glow: 0.48, lamp: 0.55,
    haze: '#e6dec6', hazeStart: 34, hazeEnd: 102, hazeAmt: 0.30,
    exp: 0.86, sat: 1.02, tint: [1.018, 0.996, 0.980], vig: 0.040, vigCol: '#28302a', shTint: '#2c3d3a', bg: '#e6dcc2',
  },
  spring_blossom: {
    key: '#ffe6c4', ki: 3.12, fill: '#f2e0d4', fi: 0.94, sky: '#fcf3e4', skyG: '#b8a894', si: 0.50,
    leak: '#6c5a4c', wrap: 0.31, glow: 0.55, lamp: 0.70,
    haze: '#eae0cc', hazeStart: 34, hazeEnd: 104, hazeAmt: 0.28,
    exp: 0.87, sat: 1.04, tint: [1.024, 0.994, 0.982], vig: 0.042, vigCol: '#302824', shTint: '#363a38', bg: '#eae0c6',
  },
  yutang_gold: {
    key: '#ffe0b2', ki: 3.18, fill: '#f0dec4', fi: 0.92, sky: '#fcf0d8', skyG: '#bda684', si: 0.48,
    leak: '#7c5d3c', wrap: 0.32, glow: 0.72, lamp: 1.15,
    haze: '#e8dab8', hazeStart: 33, hazeEnd: 100, hazeAmt: 0.30,
    exp: 0.86, sat: 1.05, tint: [1.028, 0.994, 0.974], vig: 0.046, vigCol: '#32261a', shTint: '#3a3428', bg: '#e8d8b6',
  },
  autumn_gold: {
    key: '#ffd49c', ki: 3.25, fill: '#ded8dc', fi: 0.90, sky: '#fae8cc', skyG: '#b29674', si: 0.46,
    leak: '#825434', wrap: 0.32, glow: 0.92, lamp: 1.85,
    haze: '#e6cfa4', hazeStart: 32, hazeEnd: 98, hazeAmt: 0.32,
    exp: 0.86, sat: 1.06, tint: [1.032, 0.992, 0.970], vig: 0.052, vigCol: '#342416', shTint: '#3e2f22', bg: '#e6cfa8',
  },
  tang_palace: {
    key: '#ffdca8', ki: 3.22, fill: '#f4dcc2', fi: 0.94, sky: '#fdf0d4', skyG: '#be9e74', si: 0.50,
    leak: '#885836', wrap: 0.32, glow: 0.82, lamp: 1.40,
    haze: '#ebd4a8', hazeStart: 33, hazeEnd: 102, hazeAmt: 0.30,
    exp: 0.87, sat: 1.06, tint: [1.034, 0.992, 0.968], vig: 0.048, vigCol: '#3a2216', shTint: '#422c20', bg: '#e8d0a2',
  },
  ink_rain: {
    key: '#e6e8e2', ki: 2.65, fill: '#cfd8da', fi: 0.98, sky: '#e2e6e0', skyG: '#9aa4a2', si: 0.54,
    leak: '#4b5a62', wrap: 0.34, glow: 0.65, lamp: 1.10,
    haze: '#d8ded8', hazeStart: 30, hazeEnd: 96, hazeAmt: 0.38,
    exp: 0.84, sat: 0.88, tint: [0.990, 1.002, 1.012], vig: 0.050, vigCol: '#243036', shTint: '#263640', bg: '#d4dad4',
  },
  red_cliff: {
    key: '#ffca8e', ki: 3.10, fill: '#d6c8bc', fi: 0.88, sky: '#f4dec2', skyG: '#9e7c5c', si: 0.44,
    leak: '#7c4e36', wrap: 0.31, glow: 0.88, lamp: 1.60,
    haze: '#dfc4a0', hazeStart: 32, hazeEnd: 98, hazeAmt: 0.32,
    exp: 0.85, sat: 1.04, tint: [1.034, 0.990, 0.966], vig: 0.056, vigCol: '#342018', shTint: '#3c2820', bg: '#dcc29e',
  },
  sea_night: {
    key: '#bcd6ec', ki: 2.15, fill: '#7c96b2', fi: 0.86, sky: '#88a8c4', skyG: '#44586c', si: 0.46,
    leak: '#2a425e', wrap: 0.34, glow: 1.35, lamp: 2.60,
    haze: '#647d94', hazeStart: 28, hazeEnd: 94, hazeAmt: 0.36,
    exp: 0.82, sat: 0.92, tint: [0.965, 0.992, 1.038], vig: 0.075, vigCol: '#121d2b', shTint: '#182840', bg: '#627a92',
  },
  summer_sun: {
    key: '#ffe6be', ki: 3.12, fill: '#e8dec8', fi: 0.92, sky: '#fff5e0', skyG: '#b8aa8a', si: 0.48,
    leak: '#745e42', wrap: 0.31, glow: 0.60, lamp: 0.70,
    haze: '#e5dac0', hazeStart: 34, hazeEnd: 104, hazeAmt: 0.28,
    exp: 0.87, sat: 1.04, tint: [1.022, 0.996, 0.978], vig: 0.044, vigCol: '#2e241a', shTint: '#3c3024', bg: '#dfd4b8',
  },
  winter_rift: {
    key: '#c4d8ee', ki: 2.25, fill: '#8ba2bc', fi: 0.92, sky: '#9cb2c8', skyG: '#58687a', si: 0.48,
    leak: '#384c66', wrap: 0.34, glow: 1.25, lamp: 2.40,
    haze: '#8c9eb0', hazeStart: 30, hazeEnd: 96, hazeAmt: 0.34,
    exp: 0.84, sat: 0.86, tint: [0.968, 0.992, 1.035], vig: 0.068, vigCol: '#162234', shTint: '#1f2e46', bg: '#8a9caf',
  },
  highland_dusk: {
    key: '#ffd6a6', ki: 2.95, fill: '#cad4dc', fi: 0.90, sky: '#f0e4d2', skyG: '#9aa4a0', si: 0.48,
    leak: '#605a52', wrap: 0.32, glow: 0.95, lamp: 1.60,
    haze: '#d8d8ce', hazeStart: 34, hazeEnd: 104, hazeAmt: 0.30,
    exp: 0.86, sat: 0.98, tint: [1.018, 0.998, 0.988], vig: 0.050, vigCol: '#242a30', shTint: '#2b3642', bg: '#d4d6cc',
  },
  editorial_day: {
    key: '#fff0d8', ki: 3.05, fill: '#e8e2d4', fi: 0.94, sky: '#faf5ea', skyG: '#b8ae9c', si: 0.50,
    leak: '#685e50', wrap: 0.31, glow: 0.50, lamp: 0.60,
    haze: '#eae2d2', hazeStart: 36, hazeEnd: 106, hazeAmt: 0.25,
    exp: 0.88, sat: 0.96, tint: [1.012, 0.998, 0.988], vig: 0.038, vigCol: '#282622', shTint: '#363430', bg: '#e8dfd0',
  },
};

export function resolvePreset(presetId = 'song_mudgold', paletteOverride = {}) {
  const base = STYLE_PRESETS[presetId] || STYLE_PRESETS.song_mudgold;
  return {
    ...base,
    palette: { ...base.palette, ...(paletteOverride || {}) },
  };
}

export function inkShade(hex, k, isModern = false) {
  const darkTarget = isModern ? '#2a1d13' : '#1d2529';
  const lightTarget = isModern ? '#faf4e6' : '#faf4e4';
  return k < 0 ? P2.mix(hex, darkTarget, Math.min(1, -k)) : P2.mix(hex, lightTarget, Math.min(1, k));
}

export function makeStockSheet(stockCfg = {}, seed = 1005) {
  const {
    kind = 'xuan_gold',
    size = 512,
    color = '#efe4cb',
    fibres = 1.15,
    mottle = 0.075,
    grain = 0.036,
    tooth = 0.055,
    goldFlecks = 1.35,
  } = stockCfg;
  const isSilk = kind === 'xuan_gold' || kind === 'xuan_silk';
  const c = P2.paperSheet({
    size, color, seed, fibres, mottle, grain, tooth,
    inclusions: isSilk ? 0.65 : 0.85,
    direction: isSilk ? 0.76 : 0.25,
  });
  const g = c.getContext('2d');
  const r = P2.rng(seed * 41 + 17);
  g.save();
  if (isSilk) {
    g.lineWidth = 0.6;
    for (let y = 0; y < size; y += 4) {
      const a = 0.024 + r() * 0.022;
      g.strokeStyle = r() < 0.5 ? `rgba(118,94,58,${a})` : `rgba(255,251,238,${a * 1.1})`;
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(size, y + 0.5); g.stroke();
    }
    for (let x = 0; x < size; x += 6) {
      const a = 0.014 + r() * 0.014;
      g.strokeStyle = `rgba(124,102,68,${a})`;
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, size); g.stroke();
    }
  }
  if (goldFlecks > 0) {
    const nGold = Math.round(34 * goldFlecks);
    for (let i = 0; i < nGold; i++) {
      const x = r() * size, y = r() * size, w = 0.9 + r() * 2.1, h = 0.6 + r() * 1.4;
      g.fillStyle = `rgba(217, 178, 86, ${0.15 + r() * 0.23})`;
      g.save(); g.translate(x, y); g.rotate(r() * Math.PI);
      g.fillRect(-w / 2, -h / 2, w, h);
      g.restore();
    }
  }
  g.restore();
  return c;
}

export function songPeakOutline(seed, { w = 24, h = 13, peaks = 4, steepness = 1.0, n = 120 } = {}) {
  const r = P2.rng(seed);
  const centers = [];
  for (let p = 0; p < peaks; p++) {
    const u = (p + 0.5) / peaks + (r() - 0.5) * (0.28 / peaks);
    const isMain = p === Math.floor(peaks / 2);
    centers.push({
      x: (u - 0.5) * w * 0.80,
      ht: h * (isMain ? (0.94 + r() * 0.08) : (0.54 + r() * 0.34)),
      sig: (w / (peaks + 0.25)) * (0.60 + r() * 0.26) / steepness,
    });
  }
  const top = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = -w / 2 + u * w;
    let y = 0;
    for (const c of centers) {
      const dx = (x - c.x) / c.sig;
      const lobe = c.ht * Math.exp(-0.46 * Math.pow(Math.abs(dx), 1.75));
      y = Math.max(y, lobe);
    }
    const edge = Math.sin(Math.PI * Math.min(1, Math.min(u, 1 - u) * 4.5) / 2);
    const crag = (Math.sin(u * 18 + seed) * 0.044 + Math.cos(u * 35 + seed * 2) * 0.022) * h;
    y = Math.max(h * 0.08, (y + crag * edge) * (0.28 + 0.72 * edge));
    top.push([x, y]);
  }
  return [[-w / 2, 0], ...top, [w / 2, 0]];
}

export function paintMountain(P, { style = 'spring_qinglv', seed = 1, goldRim = true, PAL = BASE_PAL } = {}) {
  const r = P2.rng(seed * 97 + 13);
  const { x0, y0, x1, y1, w, h } = P.box;

  if (style === 'alpine_snow' || style === 'warm_hills') {
    const baseCol = style === 'alpine_snow' ? '#7b90a6' : '#8b9d7c';
    P.gradient(inkShade(baseCol, 0.16, true), inkShade(baseCol, -0.18, true), 0.55);
    P.felt(0.75);
    P.layer((g) => {
      g.beginPath();
      g.moveTo(x0 + w * 0.48, y1 + 0.1);
      g.lineTo(x1 + 0.2, y0 - 0.1);
      g.lineTo(x0 + w * 0.36, y0 - 0.1);
      g.closePath();
      g.fill();
    }, inkShade(baseCol, -0.22, true), { lip: 0.6, depth: 0.85 });
    if (style === 'alpine_snow') {
      P.layer((g) => {
        const topPts = P.pts.filter(([, y]) => y > h * 0.50);
        if (topPts.length > 2) {
          g.beginPath();
          topPts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          for (let i = topPts.length - 1; i >= 0; i--) {
            const [x, y] = topPts[i];
            g.lineTo(x, y - h * (0.18 + 0.07 * Math.sin(x * 1.4)));
          }
          g.closePath();
          g.fill();
        }
      }, PAL.snowCap, { rim: 0.7, lip: 0.7, depth: 0.8 });
    }
    P.marks('hatch', { color: inkShade(baseCol, -0.4, true), alpha: 0.22, size: 0.06, angle: 0.65 });
    P.innerShade(inkShade(baseCol, -0.58, true), { alpha: 0.30, blurPx: 12 });
    return;
  }

  // Classical Chinese Song / Tang mineral mountains
  const STOPS = {
    spring_qinglv: [[0.00, PAL.silkWarm], [0.18, PAL.ochrePale], [0.44, PAL.malachite3], [0.72, PAL.malachite1], [0.90, PAL.azurite2], [1.00, PAL.azurite1]],
    qinglv:        [[0.00, PAL.silkWarm], [0.18, PAL.ochrePale], [0.42, PAL.malachite3], [0.68, PAL.malachite1], [0.88, PAL.azurite2], [1.00, PAL.azurite1]],
    blossom_jade:  [[0.00, '#efe2ca'], [0.20, '#d8c59e'], [0.46, '#7cb798'], [0.74, '#3e8068'], [1.00, '#2e6478']],
    yutang_gold:   [[0.00, '#ede0be'], [0.24, '#d9b56e'], [0.48, '#6ca480'], [0.76, '#2f6f58'], [1.00, '#285670']],
    autumn_gold:   [[0.00, '#ebdab5'], [0.24, '#d8a660'], [0.52, '#b97b44'], [0.76, '#487662'], [1.00, '#2c586c']],
    tang_gold:     [[0.00, '#f0d8a8'], [0.24, '#dfa54a'], [0.50, '#5a9470'], [0.78, '#286454'], [1.00, '#234670']],
    redcliff:      [[0.00, '#c89b6e'], [0.28, '#a85a3a'], [0.62, '#7d3f2c'], [0.84, '#44534d'], [1.00, '#2a4a52']],
    ink_rain:      [[0.00, '#d8d5c8'], [0.28, '#9aa2a4'], [0.60, '#5a666c'], [0.86, '#34414a'], [1.00, '#202b34']],
    lingnan:       [[0.00, '#e5d4b0'], [0.22, '#c8a56e'], [0.48, '#6da37f'], [0.76, '#39775e'], [1.00, '#285858']],
    sea_night:     [[0.00, '#6c8590'], [0.30, '#3a596c'], [0.65, '#254258'], [1.00, '#182d42']],
  };
  const stops = STOPS[style] || STOPS.spring_qinglv;

  P.draw((g) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    for (const [u, col] of stops) gr.addColorStop(u, col);
    g.fillStyle = gr;
    g.fillRect(x0 - 0.5, y0 - 0.5, w + 1, h + 1);

    const ridges = 3 + Math.floor(r() * 2);
    for (let k = 0; k < ridges; k++) {
      const rx = x0 + w * (0.18 + k * 0.24 + (r() - 0.5) * 0.08);
      const ry = y0 + h * (0.38 + r() * 0.42);
      const rw = w * (0.28 + r() * 0.22);
      g.beginPath();
      g.moveTo(rx - rw * 0.55, y0);
      g.quadraticCurveTo(rx - rw * 0.12, ry * 0.72, rx, ry);
      g.quadraticCurveTo(rx + rw * 0.2, ry * 0.64, rx + rw * 0.58, y0);
      g.closePath();
      const rg = g.createLinearGradient(rx - rw * 0.4, ry, rx + rw * 0.4, y0);
      if (style === 'autumn_gold' || style === 'redcliff') {
        rg.addColorStop(0, 'rgba(232,188,104,0.38)');
        rg.addColorStop(0.55, 'rgba(164,98,52,0.22)');
        rg.addColorStop(1, 'rgba(34,68,78,0.30)');
      } else {
        rg.addColorStop(0, k % 2 ? 'rgba(230,198,128,0.36)' : 'rgba(138,194,160,0.30)');
        rg.addColorStop(0.55, 'rgba(42,102,86,0.20)');
        rg.addColorStop(1, 'rgba(30,64,84,0.32)');
      }
      g.fillStyle = rg; g.fill();
      g.strokeStyle = goldRim ? 'rgba(234,198,108,0.50)' : 'rgba(244,238,218,0.38)';
      g.lineWidth = Math.max(0.06, h * 0.0085);
      g.beginPath();
      g.moveTo(rx - rw * 0.46, y0 + h * 0.08);
      g.quadraticCurveTo(rx - rw * 0.14, ry * 0.70, rx, ry);
      g.stroke();
    }

    const isAxe = style === 'redcliff';
    const nStrokes = Math.round(w * h * (isAxe ? 0.55 : 0.68));
    g.lineCap = 'round';
    for (let i = 0; i < nStrokes; i++) {
      const sx = x0 + r() * w, sy = y0 + h * (0.08 + r() * 0.84);
      const fracY = (sy - y0) / h, side = sx < (x0 + x1) * 0.5 ? -1 : 1;
      const len = (isAxe ? 0.46 : 0.62) + r() * (h * 0.10);
      const ang = -Math.PI * 0.5 + side * (isAxe ? 0.26 : 0.40) + (r() - 0.5) * 0.24;
      g.strokeStyle = `rgba(30,46,50,${0.11 + fracY * 0.16})`;
      g.lineWidth = isAxe ? (0.042 + r() * 0.045) : (0.028 + r() * 0.028);
      g.beginPath(); g.moveTo(sx, sy);
      g.quadraticCurveTo(sx + Math.cos(ang) * len * 0.5 + side * 0.08, sy + Math.sin(ang) * len * 0.5, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      g.stroke();
    }

    const nDots = Math.round(w * 2.2);
    for (let i = 0; i < nDots; i++) {
      const dx = x0 + w * (0.08 + r() * 0.84), dy = y0 + h * (0.50 + r() * 0.44);
      g.fillStyle = `rgba(28,46,42,${0.26 + r() * 0.34})`;
      g.save(); g.translate(dx, dy); g.rotate((r() - 0.5) * 0.6);
      g.beginPath(); g.ellipse(0, 0, 0.08 + r() * 0.11, 0.04 + r() * 0.055, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }

    const mistG = g.createLinearGradient(0, y0, 0, y0 + h * 0.30);
    const mistRgb = style === 'sea_night' ? '146,168,178' : style === 'ink_rain' ? '220,220,210' : '244,237,218';
    mistG.addColorStop(0.0, `rgba(${mistRgb},0.74)`);
    mistG.addColorStop(0.55, `rgba(${mistRgb},0.22)`);
    mistG.addColorStop(1.0, `rgba(${mistRgb},0.0)`);
    g.fillStyle = mistG;
    g.fillRect(x0 - 0.5, y0 - 0.5, w + 1, h * 0.32);
  });
  P.felt(0.55);
  P.innerShade(style === 'sea_night' ? '#101e2e' : '#263638', { alpha: 0.22, blurPx: 12 });
}

export function paintSongWaves(g, { x0, z0, x1, z1, X, Z, ppu, seed = 42, density = 1.0, stroke = 'rgba(238,242,232,0.44)' } = {}) {
  const r = P2.rng(seed);
  g.save();
  g.strokeStyle = stroke;
  g.lineCap = 'round';
  const rows = Math.max(4, Math.round((z1 - z0) * 1.15 * density));
  for (let row = 0; row < rows; row++) {
    const z = z0 + (row + 0.5) / rows * (z1 - z0) + (r() - 0.5) * 0.35;
    let x = x0 + r() * 1.4;
    while (x < x1 - 1.0) {
      const segW = 2.0 + r() * 3.0;
      const amp = 0.16 + r() * 0.16;
      g.lineWidth = (0.045 + r() * 0.03) * ppu;
      g.beginPath();
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const wx = x + u * segW;
        const wz = z + Math.sin(u * Math.PI * 2) * amp * Math.sin(u * Math.PI);
        if (i === 0) g.moveTo(X(wx), Z(wz)); else g.lineTo(X(wx), Z(wz));
      }
      g.stroke();
      x += segW + 0.9 + r() * 1.6;
    }
  }
  g.restore();
}
