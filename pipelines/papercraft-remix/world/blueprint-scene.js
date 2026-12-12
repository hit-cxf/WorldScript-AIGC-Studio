// blueprint-scene.js — Purely Declarative 3D Papercraft World Engine
// Reads ?blueprint=/project/blueprint.json (plus optional project pieces_override.js!)
// Exposes window.__papercraft = { ready, buildMs, pieces, duration, restart, seek, step, clips, cards, soundEvents }
import * as THREE from 'three';
import * as P2 from './lib/paperkit-2d.js';
import {
  paperMaterial, makeCard, crossCard, hinge,
  paperLights, enableSoftShadows, fitShadow, PaperPost, PAPER_LIGHT,
  setPrintScale, cardClips, windSway, clusterLayout,
} from './lib/paperkit-3d.js';
import { createLife } from './lib/paper-life.js';
import { resolvePreset, MOOD_PRESETS, makeStockSheet, paintSongWaves } from './style-kit.js';
import {
  TREE_KINDS, makeMountainPiece, makeFloraPiece,
  buildAscendingTerrace, buildSongStoneBridge, buildCourtPalaceHall,
  makeImperialStele, buildStagePavilion, buildModernHouse, buildParkedCar,
  buildModernArch, makeSignPiece, makeLanternPiece, buildDollByArchetype,
} from './pieces-library.js';

const T0 = performance.now();
const Q = new URLSearchParams(location.search);
const IS_TEST = Q.has('test');
const SS = Math.max(1, Number(Q.get('ss')) || 1);
const SIZE_Q = Q.get('size');
const [OUT_W, OUT_H] = SIZE_Q ? SIZE_Q.split('x').map(Number) : [innerWidth || 1600, innerHeight || 900];
const BP_URL = Q.get('blueprint') || '/project/blueprint.json';

async function loadBlueprint() {
  const resp = await fetch(BP_URL, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`Failed to fetch blueprint from ${BP_URL}: HTTP ${resp.status}`);
  return await resp.json();
}

async function loadOptionalOverrides(bp) {
  if (!bp.pieces_override_js) return {};
  try {
    const url = bp.pieces_override_js.startsWith('/') ? bp.pieces_override_js : `/project/${bp.pieces_override_js}`;
    return await import(url);
  } catch (err) {
    console.warn('Optional pieces_override_js skipped:', err.message);
    return {};
  }
}

async function boot() {
  const BP = await loadBlueprint();
  const OVERRIDES = await loadOptionalOverrides(BP);
  const PRESET = resolvePreset(BP.style_preset || 'song_mudgold', BP.palette_override || {});
  const PAL = PRESET.palette;
  const WCFG = BP.world || {};
  const SEED = Number(BP.seed || 1005);
  const TOTAL_DUR = Number(BP.duration || 60);
  const FOLD_END = Number(WCFG.fold_end_sec ?? Math.max(2, TOTAL_DUR - 6.0));

  const BOUNDS = {
    x0: -146, x1: 146, z0: -52, z1: 42,
    ...(WCFG.bounds || {}),
  };
  const HERO_H = 3.55;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Trail centerline
  const trCfg = WCFG.trail || {};
  const amp1 = trCfg.amp1 ?? 1.9, freq1 = trCfg.freq1 ?? 0.048;
  const amp2 = trCfg.amp2 ?? 0.85, freq2 = trCfg.freq2 ?? 0.095;
  const trailZ = (x) => Math.sin(x * freq1 + 0.35) * amp1 + Math.cos(x * freq2 - 0.6) * amp2;

  // Zones helper
  const ZONES = (WCFG.zones && WCFG.zones.length)
    ? WCFG.zones
    : [{
      x0: BOUNDS.x0, x1: BOUNDS.x1,
      ground_color: PAL.silkLight,
      wash_colors: ['rgba(122,174,148,0.16)', 'rgba(218,192,138,0.16)'],
      mood: PRESET.defaultMood,
      mountain_style: PRESET.defaultMountainStyle,
      flora: PRESET.defaultFlora,
      petal_scatter: 'none',
      life: PRESET.isModern ? 'golden_motes' : 'spring_petals',
    }];

  function zoneAtX(x) {
    for (const z of ZONES) if (x >= z.x0 && x <= z.x1) return z;
    return x < ZONES[0].x0 ? ZONES[0] : ZONES[ZONES.length - 1];
  }

  // Water bodies
  const WATERS = WCFG.water || [];
  const canalXAt = (w, z) => w.x + z * (w.slope ?? 0.18) + Math.sin(z * 0.14) * 1.5;

  // Walkable Structures registry (for elevation & landmark mounting)
  const STRUCT_MAP = {};
  const STRUCT_ELEV = [];
  for (const st of (WCFG.structures || [])) {
    const w = st.w || 12.0, d = st.d || 8.0, h = st.h ?? 1.0, steps = st.steps ?? 3;
    const ramp = st.kind === 'stone_bridge' || st.kind === 'wood_bridge' ? 1.4 : Math.max(1.5, steps * 1.05);
    const rec = { ...st, w, d, h, steps, hw: w / 2, ramp };
    STRUCT_MAP[st.id] = rec;
    STRUCT_ELEV.push(rec);
  }
  function surfaceElevation(x) {
    let y = 0;
    for (const s of STRUCT_ELEV) {
      const dist = Math.abs(x - s.x);
      if (dist <= s.hw) y = Math.max(y, s.h);
      else if (dist < s.hw + s.ramp) {
        const u = (s.hw + s.ramp - dist) / s.ramp;
        y = Math.max(y, u * u * (3 - 2 * u) * s.h);
      }
    }
    return y;
  }

  // ---- Renderer, Scene, Camera, Stock Paper ----
  document.body.style.background = PAL.silkWarm;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.setPixelRatio(SS);
  renderer.setSize(OUT_W, OUT_H, false);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.silkWarm);

  const aspect = OUT_W / OUT_H;
  const IS_PORTRAIT = aspect < 0.9;
  const view = {
    yaw: 0,
    pitch: IS_PORTRAIT ? 47 : 41,
    dist: IS_TEST ? 32 : (IS_PORTRAIT ? 60 : 58),
    fov: IS_PORTRAIT ? 31 : 25.5,
  };
  const camera = new THREE.PerspectiveCamera(view.fov, aspect, 5, 700);
  const startKey = (BP.camera_keys && BP.camera_keys[0]) || { hero_x: BOUNDS.x0 + 20, cam_x: BOUNDS.x0 + 26 };
  const target = new THREE.Vector3(IS_TEST ? 0 : startKey.cam_x, 2.0, IS_TEST ? -2 : 0);

  const printScaleVal = Number(Q.get('res')) || Math.min(1.8, Math.max(1, Math.min(OUT_W, OUT_H) / 900));
  setPrintScale(printScaleVal);

  const sheet = makeStockSheet({ ...PRESET.stock, color: PAL.silkLight }, SEED);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const mapTex = new THREE.CanvasTexture(sheet);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.wrapS = mapTex.wrapT = THREE.RepeatWrapping;
  mapTex.anisotropy = aniso;
  mapTex.repeat.set(1 / 5.5, 1 / 5.5);
  const nrmTex = new THREE.CanvasTexture(P2.normalMap(sheet, 2.0));
  nrmTex.wrapS = nrmTex.wrapT = THREE.RepeatWrapping;
  nrmTex.anisotropy = aniso;
  nrmTex.repeat.set(1 / 5.5, 1 / 5.5);
  const paper = { sheet, map: mapTex, normalMap: nrmTex, unitsPerTile: 5.5 };

  function placeCamera(tVec, yawDeg = view.yaw, pitchDeg = view.pitch, dist = view.dist) {
    const yaw = THREE.MathUtils.degToRad(yawDeg), pit = THREE.MathUtils.degToRad(pitchDeg);
    camera.position.set(
      tVec.x + Math.sin(yaw) * Math.cos(pit) * dist,
      tVec.y + Math.sin(pit) * dist,
      tVec.z + Math.cos(yaw) * Math.cos(pit) * dist
    );
    camera.lookAt(tVec);
    camera.updateMatrixWorld();
  }
  placeCamera(target);

  // ---- Build Ground Canvas ----
  function buildGround() {
    const G = BOUNDS, gw = G.x1 - G.x0, gd = G.z1 - G.z0;
    const ppu = Math.max(8, Math.min(16, Math.floor(4096 / Math.max(gw, 1))));
    const W = Math.round(gw * ppu), H = Math.round(gd * ppu);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rnd = P2.rng(SEED);
    const X = (x) => (x - G.x0) * ppu, Z = (z) => (z - G.z0) * ppu;

    g.fillStyle = PAL.silkLight; g.fillRect(0, 0, W, H);

    const torn = (pts, fill, fringe = 'rgba(248,242,224,0.72)') => {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
        const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 0.55));
        for (let k = 0; k < n; k++) {
          const t = k / n, j = (rnd() - 0.5) * 0.18 + Math.sin((x0 + z0 + t * L) * 1.2) * 0.08;
          out.push([x0 + (x1 - x0) * t + j, z0 + (z1 - z0) * t + j]);
        }
      }
      g.beginPath();
      out.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
      g.closePath();
      g.fillStyle = fill; g.fill();
      if (fringe) { g.strokeStyle = fringe; g.lineWidth = 0.16 * ppu; g.stroke(); }
    };

    const zonePoly = (xLeft, xRight, amp = 3.4) => {
      const pts = [];
      for (let z = G.z0 - 2; z <= G.z1 + 2; z += 2.6) pts.push([xLeft + Math.sin(z * 0.15 + xLeft * 0.08) * amp, z]);
      for (let z = G.z1 + 2; z >= G.z0 - 2; z -= 2.6) pts.push([xRight + Math.sin(z * 0.14 + xRight * 0.08) * amp, z]);
      return pts;
    };

    for (const zn of ZONES) {
      torn(zonePoly(zn.x0 - 3, zn.x1 + 3), zn.ground_color || PAL.silkLight, 'rgba(248,242,226,0.58)');
      const cols = zn.wash_colors || ['rgba(122,174,148,0.14)', 'rgba(218,192,138,0.14)'];
      const nW = Math.max(10, Math.round((zn.x1 - zn.x0) * 0.4));
      for (let i = 0; i < nW; i++) {
        const wx = zn.x0 + rnd() * (zn.x1 - zn.x0), wz = G.z0 + 4 + rnd() * (gd - 8);
        const rx = (5.5 + rnd() * 10) * ppu, ry = (3.5 + rnd() * 6.0) * ppu;
        const gr = g.createRadialGradient(X(wx), Z(wz), 2, X(wx), Z(wz), rx);
        gr.addColorStop(0, cols[i % cols.length]); gr.addColorStop(1, 'rgba(239,228,203,0)');
        g.save(); g.translate(X(wx), Z(wz)); g.scale(1, ry / rx);
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }

    // Water bodies
    for (const wb of WATERS) {
      if (wb.kind === 'canal' || wb.kind === 'braided_river') {
        const hw = (wb.width || 8.8) / 2;
        const poly = [], core = [];
        for (let z = G.z0 - 2; z <= G.z1 + 2; z += 2.2) poly.push([canalXAt(wb, z) - hw, z]);
        for (let z = G.z1 + 2; z >= G.z0 - 2; z -= 2.2) poly.push([canalXAt(wb, z) + hw, z]);
        torn(poly, PAL.waterMid, 'rgba(242,238,224,0.85)');
        for (let z = G.z0 - 2; z <= G.z1 + 2; z += 2.2) core.push([canalXAt(wb, z) - hw * 0.48, z]);
        for (let z = G.z1 + 2; z >= G.z0 - 2; z -= 2.2) core.push([canalXAt(wb, z) + hw * 0.48, z]);
        torn(core, PAL.waterDeep, null);
        paintSongWaves(g, { x0: wb.x - hw - 4, z0: G.z0 + 2, x1: wb.x + hw + 4, z1: G.z1 - 2, X, Z, ppu, seed: SEED + Math.round(wb.x), density: 1.0 });
      } else if (wb.kind === 'pond' || wb.kind === 'sea') {
        const rx = wb.rx || 16.0, rz = wb.rz || 5.4, cz = wb.z ?? 11.2;
        const pts = [];
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          pts.push([wb.x + Math.cos(a) * (rx + Math.sin(a * 3) * 1.8), cz + Math.sin(a) * (rz + Math.cos(a * 2) * 0.9)]);
        }
        torn(pts, PAL.waterMid, 'rgba(244,238,220,0.88)');
        torn(pts.map(([px, pz]) => [wb.x + (px - wb.x) * 0.62, cz + (pz - cz) * 0.58]), PAL.waterDeep, null);
        paintSongWaves(g, { x0: wb.x - rx, z0: cz - rz, x1: wb.x + rx, z1: cz + rz, X, Z, ppu, seed: SEED + 202, density: 1.1 });
        if (wb.lotus) {
          for (let k = 0; k < 12; k++) {
            const lx = wb.x + (rnd() - 0.5) * rx * 1.3, lz = cz + (rnd() - 0.5) * rz * 1.1;
            g.fillStyle = 'rgba(72,138,108,0.68)';
            g.beginPath(); g.ellipse(X(lx), Z(lz), 0.52 * ppu, 0.34 * ppu, rnd() * Math.PI, 0, Math.PI * 2); g.fill();
            if (k % 3 === 0) { g.fillStyle = 'rgba(242,162,172,0.82)'; g.beginPath(); g.arc(X(lx + 0.1), Z(lz), 0.16 * ppu, 0, Math.PI * 2); g.fill(); }
          }
        }
      }
    }

    // Ceremonial road
    const rw = (trCfg.width ?? 4.7) / 2;
    const roadPoly = [];
    for (let x = G.x0; x <= G.x1; x += 2.0) roadPoly.push([x, trailZ(x) - rw]);
    for (let x = G.x1; x >= G.x0; x -= 2.0) roadPoly.push([x, trailZ(x) + rw]);
    torn(roadPoly, trCfg.road_color || PRESET.roadColor, 'rgba(218,204,174,0.65)');

    if (trCfg.route_dash !== false) {
      g.save();
      g.strokeStyle = trCfg.route_dash_color || PRESET.routeDashColor;
      g.lineWidth = 0.24 * ppu;
      g.setLineDash([0.95 * ppu, 0.72 * ppu]);
      g.lineCap = 'round';
      g.beginPath();
      for (let x = G.x0 + 8; x <= G.x1 - 8; x += 1.5) {
        const px = X(x), pz = Z(trailZ(x));
        if (x === G.x0 + 8) g.moveTo(px, pz); else g.lineTo(px, pz);
      }
      g.stroke(); g.restore();
    }

    // Plazas under structures/landmarks
    for (const s of STRUCT_ELEV) {
      const pts = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        pts.push([s.x + Math.cos(a) * (s.w * 0.85), trailZ(s.x) - 1.2 + Math.sin(a) * (s.d * 0.95)]);
      }
      torn(pts, '#ede4ce', 'rgba(208,194,162,0.52)');
    }

    // Zone petal/leaf ground scatter
    for (const zn of ZONES) {
      if (!zn.petal_scatter || zn.petal_scatter === 'none') continue;
      const nP = Math.round((zn.x1 - zn.x0) * 1.4);
      for (let i = 0; i < nP; i++) {
        const gx = zn.x0 + rnd() * (zn.x1 - zn.x0), gz = -18 + rnd() * 34;
        g.fillStyle = zn.petal_scatter === 'peach'
          ? (i % 2 ? 'rgba(236,158,168,0.45)' : 'rgba(246,238,224,0.55)')
          : zn.petal_scatter === 'autumn'
            ? (i % 2 ? 'rgba(218,144,62,0.42)' : 'rgba(196,86,50,0.34)')
            : 'rgba(240,244,248,0.55)';
        g.beginPath(); g.ellipse(X(gx), Z(gz), 0.15 * ppu, 0.09 * ppu, rnd() * 3, 0, Math.PI * 2); g.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    const mat = paperMaterial({ map: tex, paper, tileRepeat: [gw / paper.unitsPerTile, gd / paper.unitsPerTile], shadowBias: 0.002 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), mat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((G.x0 + G.x1) / 2, 0, (G.z0 + G.z1) / 2);
    ground.receiveShadow = true;
    scene.add(ground);
  }
  buildGround();

  // ---- Hinge Registry ----
  const hinges = [], soundEvents = [], glowers = [], lamps = [], chimneys = [];
  let seedN = SEED;
  const turnRng = P2.rng(SEED), leanRng = P2.rng(SEED + 50);
  const DEG = Math.PI / 180;
  const CROSS = { full: { halves: 'both', main: 'full' }, half: { halves: 'back', main: 'full' } };
  const autoYaw = (kind) => (kind === 'full' || kind === 'half')
    ? (turnRng() < 0.5 ? -1 : 1) * (24 + (turnRng() - 0.5) * 14) * DEG
    : (turnRng() - 0.5) * 2 * 11 * DEG;

  function popup(pts, paint, {
    x = 0, y = 0, z = 0, yaw = null, cross = false, sway = 0, scale = 1,
    node = null, height = 0, edge = 0.055, self = false, level = false,
    res = 1, materials = null, revealX = null,
  } = {}) {
    const box = pts ? P2.bbox(pts) : { h: height };
    const opts = { paint, paper, seed: seedN++, thickness: 0.06, edgeWidth: edge / scale, pxPerUnit: 38 * res / scale, effects: 1, materials };
    const kind = cross === true ? 'full' : cross || null;
    if (yaw === null) yaw = node ? 0 : autoYaw(kind);
    const card = node || (kind ? crossCard(pts, { ...opts, ...CROSS[kind], angle: 90 }) : makeCard(pts, opts));
    card.scale.setScalar(scale);
    const size = Math.min(1, (box.h * scale) / 13);
    const h = hinge(card, {
      at: new THREE.Vector3(x, y + 0.02 + (z - BOUNDS.z0) * 0.0004, z),
      yaw, open: 0, size,
      ...(self ? { flat: 0, rest: 0 } : { rest: level ? 0 : (leanRng() - 0.5) * 0.055 }),
    });
    h.swayAmp = sway; h.size = size; h.x = x; h.z = z; h.jit = leanRng() * 0.04;
    h.id = hinges.length;
    h.revealX = revealX ?? x;
    h.risen = false;
    h.onStart = (hh) => { soundEvents.push({ t: +simTime.toFixed(3), size: +hh.size.toFixed(2), up: hh.target === 1, x: +hh.x.toFixed(1) }); };
    hinges.push(h);
    scene.add(h.group);
    return h;
  }

  const registerGlow = (group) => { glowers.push(group); group.traverse((o) => o.userData.setGlow?.(0.5)); };
  const registerLamp = (x, y, z, basePow = 1.0, dist = 15) => {
    const pl = new THREE.PointLight('#ffc878', 0, dist, 1.0); pl.position.set(x, y, z); scene.add(pl); lamps.push({ pl, basePow, x });
  };

  // ---- Lazy Flora Stamp Pools (only prints kinds actually referenced in zones/hero_flora = fast build!) ----
  const neededFlora = new Set(PRESET.defaultFlora);
  for (const zn of ZONES) for (const fk of (zn.flora || [])) neededFlora.add(fk);
  for (const hf of (WCFG.hero_flora || [])) neededFlora.add(hf.kind);

  const POOL = {};
  for (const kind of neededFlora) {
    const isTree = TREE_KINDS.has(kind);
    const nVar = isTree ? 4 : 3;
    const list = [];
    for (let i = 0; i < nVar; i++) {
      const [pts, paint] = OVERRIDES[`flora_${kind}`]
        ? OVERRIDES[`flora_${kind}`](i + 1, PAL)
        : makeFloraPiece(kind, (SEED % 500) + i * 17 + kind.length * 13, PAL, PRESET.isModern);
      const sample = isTree
        ? crossCard(pts, { paint, paper, seed: seedN++, thickness: 0.06, edgeWidth: 0.055, pxPerUnit: 38, effects: 1, ...CROSS.full, angle: 90 })
        : makeCard(pts, { paint, paper, seed: seedN++, thickness: 0.06, edgeWidth: 0.055, pxPerUnit: 38, effects: 1 });
      list.push({ pts, paint, materials: sample.userData.materials });
    }
    POOL[kind] = list;
  }
  const placePooled = (kind, idx, opts) => {
    const list = POOL[kind] || Object.values(POOL)[0];
    const item = list[idx % list.length];
    return popup(item.pts, item.paint, { ...opts, materials: item.materials });
  };

  // ---- Build Hero Doll Stages (1 or 2 protagonists!) ----
  const heroCfg = WCFG.hero || { archetype: PRESET.isModern ? 'modern_person' : 'song_official', stages: [{}] };
  const heroRoot = new THREE.Group();
  const heroStages = (heroCfg.stages && heroCfg.stages.length ? heroCfg.stages : [{}]).map((st, idx) => {
    const doll = buildDollByArchetype(paper, heroCfg.archetype || 'song_official', { seed: SEED + 700 + idx * 20, ...st }, PAL);
    doll.visible = idx === 0;
    heroRoot.add(doll);
    return { untilX: st.until_x ?? 9999, doll };
  });
  const heroH = hinge(heroRoot, { at: new THREE.Vector3(startKey.hero_x, 0.02, trailZ(startKey.hero_x)), yaw: 0.36, open: 1, size: 0.35, flat: 0, rest: 0 });
  heroH.risen = true;
  if (!IS_TEST) scene.add(heroH.group);

  let hero2Root = null, hero2Stages = [], hero2H = null;
  if (WCFG.companion_hero) {
    const h2Cfg = WCFG.companion_hero;
    hero2Root = new THREE.Group();
    hero2Stages = (h2Cfg.stages && h2Cfg.stages.length ? h2Cfg.stages : [{}]).map((st, idx) => {
      const doll = buildDollByArchetype(paper, h2Cfg.archetype || 'modern_person', { seed: SEED + 820 + idx * 20, ...st }, PAL);
      doll.visible = idx === 0;
      hero2Root.add(doll);
      return { untilX: st.until_x ?? 9999, doll };
    });
    const x2Init = startKey.hero2_x ?? (startKey.hero_x - 2.2);
    hero2H = hinge(hero2Root, { at: new THREE.Vector3(x2Init, 0.02, trailZ(x2Init) + 1.1), yaw: 0.34, open: 1, size: 0.35, flat: 0, rest: 0 });
    hero2H.risen = true;
    if (!IS_TEST) scene.add(hero2H.group);
  }

  // ---- Build Scene Content (either ?test lineup card OR full world from blueprint!) ----
  if (IS_TEST) {
    const [pkPts, pkPaint] = makeMountainPiece(1, { w: 22, h: 11, style: ZONES[0].mountain_style || PRESET.defaultMountainStyle }, PAL);
    popup(pkPts, pkPaint, { x: 0, z: -12, yaw: 0, level: true, res: 1.0 });
    const sampleBuilding = PRESET.isModern
      ? buildStagePavilion(paper, { seed: 10 }, PAL)
      : buildCourtPalaceHall(paper, { seed: 10, w: 8.2, d: 4.8, wall_h: 3.4, roof_h: 2.3, tiers: 2, imperial_gold: true }, PAL);
    registerGlow(sampleBuilding);
    popup(null, null, { node: sampleBuilding, height: 8.0, x: -3.5, z: -4.2, level: true, self: true });
    const sampleKeys = [...neededFlora].filter((k) => TREE_KINDS.has(k));
    if (sampleKeys[0]) placePooled(sampleKeys[0], 0, { x: 5.5, z: -4.0, cross: true, scale: 1.05 });
    if (sampleKeys[1]) placePooled(sampleKeys[1], 0, { x: 8.2, z: -2.0, cross: true, scale: 0.95 });
    const allTestDolls = [...heroStages.map((s) => s.doll), ...hero2Stages.map((s) => s.doll)];
    const spacing = Math.min(3.6, 13.0 / Math.max(1, allTestDolls.length));
    const startDx = -((allTestDolls.length - 1) * spacing) / 2;
    allTestDolls.forEach((d, idx) => {
      d.visible = true;
      d.position.set(startDx + idx * spacing, 0.02, 2.8);
      d.rotation.y = 0.25;
      scene.add(d);
    });
  } else {
    // 1. Mountains
    if (WCFG.mountains !== 'none') {
      let mList = Array.isArray(WCFG.mountains) ? WCFG.mountains : null;
      if (!mList) {
        mList = [];
        let mSeed = 1;
        for (let mx = BOUNDS.x0 + 12; mx <= BOUNDS.x1 - 10; mx += 32) {
          const zn = zoneAtX(mx);
          const st = zn.mountain_style || PRESET.defaultMountainStyle;
          mList.push({ x: mx, z: (mSeed % 2 ? -29 : -32), w: 36, h: 17.5 + (mSeed % 3) * 0.9, peaks: 4, style: st });
          mList.push({ x: mx + 14, z: (mSeed % 2 ? -19 : -21), w: 27, h: 11.4 + (mSeed % 3) * 0.7, peaks: 4, style: st });
          mSeed++;
        }
      }
      mList.forEach((m, idx) => {
        const [pts, paint] = makeMountainPiece((idx + 1) * 17 + SEED % 100, {
          w: m.w || 34, h: m.h || 16.5, peaks: m.peaks || 4,
          style: m.style || zoneAtX(m.x).mountain_style || PRESET.defaultMountainStyle,
          goldRim: !PRESET.isModern,
        }, PAL);
        popup(pts, paint, { x: m.x, z: m.z ?? -29, yaw: (leanRng() - 0.5) * 0.14, level: true, res: 0.72, revealX: m.x - 10 });
      });
    }

    // 2. Built-Ground Structures
    const blockedBoxes = [];
    for (const s of STRUCT_ELEV) {
      let node;
      if (s.kind === 'stone_bridge') node = buildSongStoneBridge(paper, { ...s, seed: seedN++ }, PAL);
      else if (s.kind === 'wood_bridge') node = buildSongStoneBridge(paper, { ...s, wood: true, seed: seedN++ }, PAL);
      else if (s.kind === 'stage_deck') node = buildStagePavilion(paper, { ...s, seed: seedN++ }, PAL);
      else node = buildAscendingTerrace(paper, { ...s, seed: seedN++ }, PAL);
      const zPos = (s.kind === 'stone_bridge' || s.kind === 'wood_bridge') ? trailZ(s.x) + s.d * 0.5 : trailZ(s.x) + 2.6;
      popup(null, null, { node, height: s.h + 1.2, x: s.x, z: zPos, level: true, self: true, revealX: s.x - 9 });
    }

    // 3. Landmarks
    for (const lm of (WCFG.landmarks || [])) {
      const parentSt = lm.on_structure ? STRUCT_MAP[lm.on_structure] : null;
      const baseY = parentSt ? parentSt.h : 0;
      const zPos = lm.z !== undefined ? lm.z : (trailZ(lm.x) + (lm.z_offset ?? -4.6));
      const sc = lm.scale ?? 1.0;

      if (lm.kind === 'imperial_stele') {
        const [pts, paint] = makeImperialStele(seedN++, lm, PAL);
        popup(pts, paint, { x: lm.x, y: baseY, z: zPos, yaw: lm.yaw ?? -0.10, scale: sc, level: true, res: 1.35, revealX: lm.x - 8 });
        if (lm.lamp) registerLamp(lm.x, baseY + 4.0, zPos + 2.0, 1.3, 16);
        blockedBoxes.push([lm.x, zPos, 4.2 * sc, 4.0 * sc]);
      } else if (OVERRIDES[`landmark_${lm.kind}`]) {
        const node = OVERRIDES[`landmark_${lm.kind}`](paper, { ...lm, seed: seedN++ }, PAL);
        registerGlow(node);
        popup(null, null, { node, height: 6.5, x: lm.x, y: baseY, z: zPos, yaw: lm.yaw ?? 0, scale: sc, level: true, self: true, revealX: lm.x - 8 });
        blockedBoxes.push([lm.x, zPos, (lm.w || 7) * 0.75, 4.8]);
      } else {
        let node, hEst = 7.0;
        if (lm.kind === 'stage_pavilion') { node = buildStagePavilion(paper, { ...lm, seed: seedN++ }, PAL); hEst = 7.5; }
        else if (lm.kind === 'dorm_house' || lm.kind === 'alpine_cabin' || lm.kind === 'tower_block') { node = buildModernHouse(paper, { ...lm, seed: seedN++ }, PAL); hEst = (lm.wall_h || 4) + 2.5; }
        else if (lm.kind === 'parked_car') { node = buildParkedCar(paper, { ...lm, seed: seedN++ }, PAL); hEst = 2.4; }
        else if (lm.kind === 'modern_arch') { node = buildModernArch(paper, { ...lm, seed: seedN++ }, PAL); hEst = lm.wall_h || 5.4; }
        else { node = buildCourtPalaceHall(paper, { ...lm, seed: seedN++ }, PAL); hEst = (lm.tiers || 1) * 3.5 + 2.5; }
        registerGlow(node);
        popup(null, null, { node, height: hEst, x: lm.x, y: baseY, z: zPos, yaw: lm.yaw ?? 0, scale: sc, level: true, self: true, revealX: lm.x - 8 });
        if (lm.lamp) registerLamp(lm.x, baseY + Math.min(6.0, hEst * 0.6), zPos + 2.2, 1.25, 18);
        if (lm.chimney) chimneys.push([lm.x + (lm.w || 7) * 0.24, baseY + hEst * 0.85, zPos]);
        blockedBoxes.push([lm.x, zPos, ((lm.w || 7.5) * 0.55 + 2.4) * sc, ((lm.d || 4.8) * 0.55 + 2.2) * sc]);
      }
    }

    // 4. Static Companion NPC Dolls
    for (const cp of (WCFG.companions || [])) {
      const parentSt = cp.on_structure ? STRUCT_MAP[cp.on_structure] : null;
      const baseY = parentSt ? parentSt.h : surfaceElevation(cp.x);
      const zPos = cp.z !== undefined ? cp.z : (trailZ(cp.x) + (cp.z_offset ?? -1.7));
      const doll = buildDollByArchetype(paper, cp.archetype || (PRESET.isModern ? 'modern_person' : 'song_official'), { seed: seedN++, ...cp }, PAL);
      popup(null, null, { node: doll, height: 3.3, x: cp.x, y: baseY, z: zPos, yaw: cp.yaw ?? -0.55, level: true, self: true, revealX: cp.x - 7 });
    }

    // 5. Roadside Signs & Props
    for (const sg of (WCFG.signs || [])) {
      const [sPts, sPaint] = makeSignPiece(sg, PAL);
      const sz = sg.z ?? (trailZ(sg.x) - 3.1);
      popup(sPts, sPaint, { x: sg.x, y: surfaceElevation(sg.x), z: sz, yaw: 0.08, level: true, res: 1.2, revealX: sg.x - 5 });
    }

    // 6. Lanterns / Street Lamps
    for (const item of (WCFG.lanterns || [])) {
      const cfg = typeof item === 'number' ? { x: item, kind: PRESET.isModern ? 'street_lamp' : 'palace_lantern', warm: true } : item;
      const lz = trailZ(cfg.x) - 2.8;
      const [lPts, lPaint] = makeLanternPiece(cfg.kind, cfg.warm !== false, PAL);
      const card = makeCard(lPts, {
        paint: (P) => {
          lPaint(P);
          P.glow((gg) => {
            gg.fillStyle = '#fff';
            if (cfg.kind === 'street_lamp') gg.fillRect(-0.22, 3.22, 0.44, 0.48);
            else gg.fillRect(0.32, 1.80, 0.48, 0.58);
          });
        },
        paper, thickness: 0.055, edgeWidth: 0.04, seed: seedN++, pxPerUnit: 46, glow: 0.9,
      });
      registerGlow(card);
      const ly = surfaceElevation(cfg.x);
      popup(null, null, { node: card, height: 3.0, x: cfg.x, y: ly, z: lz, level: true, self: true, revealX: cfg.x - 4 });
      registerLamp(cfg.x, 2.2 + ly, lz + 0.5, 0.55, 11);
    }

    // 7. Botanical Flora (explicit hero_flora + dense natural clusters + blurred foreground cues)
    const placeRng = P2.rng(SEED + 22);
    const blocked = (x, z) => {
      if (Math.abs(z - trailZ(x)) < 3.4) return true;
      for (const wb of WATERS) {
        if ((wb.kind === 'canal' || wb.kind === 'braided_river') && Math.abs(x - canalXAt(wb, z)) < (wb.width || 8.8) * 0.58) return true;
        if ((wb.kind === 'pond' || wb.kind === 'sea')) {
          const dx = (x - wb.x) / ((wb.rx || 16) + 1.2), dz = (z - (wb.z ?? 11.2)) / ((wb.rz || 5.4) + 1.2);
          if (dx * dx + dz * dz < 1.0) return true;
        }
      }
      for (const [bx, bz, rx, rz] of blockedBoxes) {
        if (Math.abs(x - bx) < rx && Math.abs(z - bz) < rz) return true;
      }
      return false;
    };

    (WCFG.hero_flora || []).forEach((hf, idx) => {
      const isTree = TREE_KINDS.has(hf.kind);
      placePooled(hf.kind, idx, { x: hf.x, z: hf.z, cross: isTree, scale: hf.scale ?? 1.08, sway: isTree ? 0.62 : 0.24, revealX: hf.x - 6 });
    });

    const spanW = BOUNDS.x1 - BOUNDS.x0;
    const density = WCFG.flora_density ?? 1.0;
    const nCenters = Math.max(22, Math.round((spanW / 4.2) * density));
    const placedPts = [];
    const clusters = [];
    const farOk = (x, z, minD) => !placedPts.some(([px, pz]) => Math.hypot(px - x, pz - z) < minD);

    // 1) Curated flanking botanical clusters near every landmark & structure so hero frames stay lush!
    const anchors = [
      ...STRUCT_ELEV.map((s) => [s.x, trailZ(s.x)]),
      ...(WCFG.landmarks || []).map((lm) => [lm.x, lm.z ?? (trailZ(lm.x) - 4.5)]),
    ];
    for (const [ax, az] of anchors) {
      for (const [dx, dz] of [[-9.5, -5.5], [9.5, -5.5], [-8.5, 5.2], [8.5, 5.2], [-14.0, -2.5], [14.0, -2.5]]) {
        const fx = ax + dx + (placeRng() - 0.5) * 2.2;
        const fz = az + dz + (placeRng() - 0.5) * 1.8;
        if (fx > BOUNDS.x0 + 4 && fx < BOUNDS.x1 - 4 && fz > -16 && fz < 20 && !blocked(fx, fz) && farOk(fx, fz, 2.8)) {
          placedPts.push([fx, fz]);
          clusters.push({ x: fx, z: fz });
        }
      }
    }

    // 2) Organic multi-piece botanical groups across midground & background clearings
    for (let c = 0; c < nCenters; c++) {
      let cx = 0, cz = 0, ok = false;
      for (let tries = 0; tries < 24; tries++) {
        cx = BOUNDS.x0 + 6 + placeRng() * (spanW - 12);
        cz = -16.5 + placeRng() * 36.0;
        if (!blocked(cx, cz) && farOk(cx, cz, 4.6)) { ok = true; break; }
      }
      if (!ok) continue;
      const kCount = 3 + Math.floor(placeRng() * 3); // 3-5 varied pieces per tight group!
      for (let k = 0; k < kCount; k++) {
        const ang = (k / kCount) * Math.PI * 2 + placeRng() * 0.8;
        const rad = k === 0 ? 0 : (1.9 + placeRng() * 2.6);
        const px = cx + Math.cos(ang) * rad;
        const pz = cz + Math.sin(ang) * rad * 0.78;
        if (px <= BOUNDS.x0 + 3 || px >= BOUNDS.x1 - 3 || pz < -17.5 || pz > 23.0) continue;
        if (!blocked(px, pz) && farOk(px, pz, 1.85)) {
          placedPts.push([px, pz]);
          clusters.push({ x: px, z: pz });
        }
      }
    }

    let cIdx = 0;
    for (const pt of clusters) {
      const { x, z } = pt;
      const zn = zoneAtX(x);
      const flist = (zn.flora && zn.flora.length) ? zn.flora : PRESET.defaultFlora;
      const kind = flist[cIdx % flist.length];
      const isTree = TREE_KINDS.has(kind);
      const sc = (z > 10.0 ? 1.12 : 0.88) + placeRng() * 0.26;
      placePooled(kind, cIdx++, { x, z, cross: isTree, scale: sc, sway: isTree ? 0.65 : 0.25, revealX: x - 6 });
    }

    // Foreground tilt-shift framing pieces overlapping bottom edge
    for (let x = BOUNDS.x0 + 10; x <= BOUNDS.x1 - 10; x += 9.5) {
      const fz = 15.8 + (placeRng() - 0.5) * 4.2;
      if (blocked(x, fz)) continue;
      const zn = zoneAtX(x);
      const flist = (zn.flora && zn.flora.length) ? zn.flora : PRESET.defaultFlora;
      const kind = flist[cIdx % flist.length];
      const isTree = TREE_KINDS.has(kind);
      placePooled(kind, cIdx++, {
        x: x + (placeRng() - 0.5) * 2.6, z: fz, cross: isTree,
        scale: isTree ? (1.18 + placeRng() * 0.24) : (1.26 + placeRng() * 0.22),
        sway: 0.70, revealX: x - 8,
      });
    }
  }

  // ---- Lighting & Post-Processing ----
  const lights = paperLights(scene, {
    key: '#ffe6c2', keyIntensity: 3.05, keyDir: [-0.82, 0.96, 0.54],
    fill: '#f2e2c8', fillIntensity: 0.90,
    sky: '#fff4df', ground: '#c4b494', skyIntensity: 0.48,
    target: target.clone(), shadowExtent: 48, mapSize: 4096, distance: 105,
  });
  PAPER_LIGHT.leak.value.set('#5e624a');
  enableSoftShadows(lights.key, { softness: 0.25, maxPenumbra: 1.15 });
  fitShadow(lights, target);

  const post = new PaperPost(renderer, scene, camera, {
    exposure: PRESET.post.exposure, contrast: PRESET.post.contrast, saturation: PRESET.post.saturation,
    tint: [1.02, 0.995, 0.978], greenDesat: PRESET.post.greenDesat,
    vignette: 0.042, vignetteColor: '#2c2820', shadowTint: '#2b3838',
    haze: '#e6dcc2', hazeStart: 34, hazeEnd: 102, hazeAmount: 0.30,
    focusBand: PRESET.post.focusBand, ramp: PRESET.post.ramp, maxBlur: PRESET.post.maxBlur,
    nearGain: PRESET.post.nearGain, depthWeight: PRESET.post.depthWeight,
    ao: PRESET.post.ao, aoRadius: PRESET.post.aoRadius, aoTint: PRESET.post.aoTint,
  });
  post.setSize(OUT_W, OUT_H);
  post.bandScale = 1;
  post.magnify = 1;

  // Build Mood control points from Zones
  const MOOD_STOPS = ZONES.map((zn) => ({
    x: (zn.x0 + zn.x1) / 2,
    ...(MOOD_PRESETS[zn.mood || PRESET.defaultMood] || MOOD_PRESETS.yutang_gold),
  })).sort((a, b) => a.x - b.x);

  const _cA = new THREE.Color(), _cB = new THREE.Color(), _cOut = new THREE.Color();
  const lerpHex = (a, b, t) => _cOut.copy(_cA.set(a)).lerp(_cB.set(b), t);
  const lerpNum = (a, b, t) => a + (b - a) * t;

  function applyMoodAtX(camX) {
    let i = 0;
    while (i < MOOD_STOPS.length - 2 && camX > MOOD_STOPS[i + 1].x) i++;
    const A = MOOD_STOPS[i], B = MOOD_STOPS[Math.min(i + 1, MOOD_STOPS.length - 1)];
    const raw = A === B ? 0 : clamp((camX - A.x) / Math.max(1e-3, B.x - A.x), 0, 1);
    const t = raw * raw * (3 - 2 * raw);

    lights.key.color.copy(lerpHex(A.key, B.key, t));
    lights.key.intensity = lerpNum(A.ki, B.ki, t);
    lights.fill.color.copy(lerpHex(A.fill, B.fill, t));
    lights.fill.intensity = lerpNum(A.fi, B.fi, t);
    lights.sky.color.copy(lerpHex(A.sky, B.sky, t));
    lights.sky.groundColor.copy(lerpHex(A.skyG, B.skyG, t));
    lights.sky.intensity = lerpNum(A.si, B.si, t);
    PAPER_LIGHT.leak.value.copy(lerpHex(A.leak, B.leak, t));
    PAPER_LIGHT.wrap.value = lerpNum(A.wrap, B.wrap, t);

    const gw = lerpNum(A.glow, B.glow, t);
    for (const gr of glowers) gr.traverse((o) => o.userData.setGlow?.(gw));
    const lpPow = lerpNum(A.lamp, B.lamp, t);
    for (const L of lamps) L.pl.intensity = L.basePow * lpPow * Math.max(0, 1 - Math.abs(L.x - camX) / 56);

    scene.background.copy(lerpHex(A.bg, B.bg, t));
    post.o.haze = '#' + lerpHex(A.haze, B.haze, t).getHexString();
    post.o.hazeStart = lerpNum(A.hazeStart, B.hazeStart, t);
    post.o.hazeEnd = lerpNum(A.hazeEnd, B.hazeEnd, t);
    post.o.hazeAmount = lerpNum(A.hazeAmt, B.hazeAmt, t);
    post.o.exposure = lerpNum(A.exp, B.exp, t);
    post.o.saturation = lerpNum(A.sat, B.sat, t);
    post.o.tint = [lerpNum(A.tint[0], B.tint[0], t), lerpNum(A.tint[1], B.tint[1], t), lerpNum(A.tint[2], B.tint[2], t)];
    post.o.vignette = lerpNum(A.vig, B.vig, t);
    post.o.vignetteColor = '#' + lerpHex(A.vigCol, B.vigCol, t).getHexString();
    post.o.shadowTint = '#' + lerpHex(A.shTint, B.shTint, t).getHexString();
    post.apply();
  }

  // ---- Living Atmosphere Layers ----
  const lifeCfg = WCFG.life || {};
  const lifeBase = createLife({ scene, camera, heroHeight: HERO_H, seed: SEED, wind: [0.80, 0.22] });
  const lifeBuckets = {};
  if (!IS_TEST) {
    if (lifeCfg.mist !== false) lifeBase.mist({ count: 9, size: [6.5, 9.5], y: 1.15, alpha: 0.16, drift: 0.20, color: PAL.silkMist });
    if (lifeCfg.puffs !== false && chimneys.length) lifeBase.puffs({ at: chimneys, perEmitter: 3, life: 5.0, rise: 0.42, size: [0.22, 0.44], colors: ['#f6f0e0', '#eae2cc'] });
    if (lifeCfg.flock && lifeCfg.flock !== 'none') {
      const fCols = lifeCfg.flock === 'cranes' ? ['#f8f4ea', '#242a2e'] : ['#22272c', '#f4eee0'];
      lifeBase.flock({ size: 4, every: 11, cross: 12, height: 3.4, wing: 0.30, colors: fCols });
    }
    const neededLife = new Set(ZONES.map((z) => z.life || 'none').filter((l) => l !== 'none'));
    for (const lKind of neededLife) {
      const L = createLife({ scene, camera, heroHeight: HERO_H, seed: SEED + lKind.length * 31, wind: [0.85, 0.24] });
      if (lKind === 'spring_petals') {
        L.fallers({ count: 64, cut: 'petal', colors: [PAL.peachLight, PAL.peachMid, PAL.pearWhite, PAL.goldSoft], size: [0.14, 0.23], fall: [0.48, 0.82], sway: 0.65, land: 5 });
        L.flyers({ count: 9, colors: ['#f9f0d8', '#ecc67a'], size: 0.20, roam: 2.3 });
      } else if (lKind === 'autumn_leaves') {
        L.fallers({ count: 68, cut: 'leaf', colors: [PAL.mapleGold, PAL.mapleRed, PAL.goldLeaf, '#b86832'], size: [0.16, 0.25], fall: [0.58, 0.95], sway: 0.72, land: 5 });
        L.motes({ count: 44, colors: ['#ffe698', '#f6dca0'], size: [0.05, 0.085], height: [0.5, 3.8], rise: 0.08, glow: 1.5 });
      } else if (lKind === 'snow_flakes') {
        L.fallers({ count: 72, cut: 'snow', colors: ['#f6f8fa', '#e4ecf4'], size: [0.10, 0.18], fall: [0.55, 0.90], sway: 0.50, land: 4 });
      } else if (lKind === 'stage_sparkles' || lKind === 'golden_motes') {
        L.motes({ count: 54, colors: ['#ffe89e', '#ffd470', '#fff4d2'], size: [0.05, 0.09], height: [0.6, 4.2], rise: 0.14, glow: 1.7 });
      } else if (lKind === 'rain_mist') {
        L.mist({ count: 12, size: [7.0, 10.0], y: 1.4, alpha: 0.22, drift: 0.30, color: '#dce2de' });
      }
      lifeBuckets[lKind] = L;
    }
  }

  // ---- Timeline Keyframe Interpolation ----
  const KEYS = (BP.camera_keys && BP.camera_keys.length >= 2)
    ? BP.camera_keys
    : [
      { t: 0, hero_x: BOUNDS.x0 + 20, cam_x: BOUNDS.x0 + 26, mode: 'walk' },
      { t: TOTAL_DUR, hero_x: BOUNDS.x1 - 24, cam_x: BOUNDS.x1 - 22, mode: 'pause' },
    ];

  function sampleTimeline(t) {
    let i = 0;
    while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const u = clamp((t - a.t) / Math.max(0.001, b.t - a.t), 0, 1);
    const smooth = (a.mode !== b.mode || i === 0 || i >= KEYS.length - 2);
    const e = smooth ? u * u * (3 - 2 * u) : u;
    return {
      heroX: lerpNum(a.hero_x, b.hero_x, e),
      hero2X: lerpNum(a.hero2_x ?? (a.hero_x - 2.2), b.hero2_x ?? (b.hero_x - 2.2), e),
      camX: lerpNum(a.cam_x, b.cam_x, e),
      towerLift: lerpNum(a.tower_lift || 0, b.tower_lift || 0, e),
    };
  }

  let simTime = 0, walked1 = 0, walked2 = 0;
  let prev1 = new THREE.Vector3(KEYS[0].hero_x, 0, trailZ(KEYS[0].hero_x));
  let prev2 = new THREE.Vector3(KEYS[0].hero2_x ?? (KEYS[0].hero_x - 2.2), 0, trailZ(KEYS[0].hero_x) + 1.1);
  let head1 = 0.36, head2 = 0.34;
  let shadowAt = new THREE.Vector3(target.x, 0, target.z);
  let foldingDone = false, manualLook = false;

  function triggerReveals(camX, t) {
    if (IS_TEST) { for (const h of hinges) if (!h.risen) { h.risen = true; h.set(1, 0.08 + h.jit * 3); } return; }
    if (t >= FOLD_END && !foldingDone) {
      foldingDone = true;
      for (const h of hinges) {
        if (Math.abs(h.x - camX) < 62) {
          const delay = 0.05 + Math.max(0, (h.z - BOUNDS.z0) / 88) * 0.45 + h.jit * 2;
          h.set(0, delay);
        }
      }
      return;
    }
    if (foldingDone) return;
    const edgeRight = camX + (IS_PORTRAIT ? 15.0 : 30.0);
    for (const h of hinges) {
      if (!h.risen && h.revealX <= edgeRight) {
        h.risen = true;
        const baseDelay = t < 0.5 ? 0.14 + Math.max(0, (24 - h.z) / 5) * 0.08 + h.jit : 0.04 + h.jit * 2.5;
        h.set(1, baseDelay);
      }
    }
  }

  function updateDoll(stages, hNode, xPos, zPos, prevVec, walkedRef, headRef, dt) {
    const found = stages.find((s) => xPos <= s.untilX);
    const active = (found || stages[stages.length - 1]).doll;
    for (const s of stages) s.doll.visible = (s.doll === active);
    const elevY = surfaceElevation(xPos);
    const dd = Math.hypot(xPos - prevVec.x, zPos - prevVec.z);
    const newWalked = walkedRef + dd;
    const gait = clamp(dd / Math.max(dt, 1e-4) / 2.2, 0, 1);
    const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const wantHead = dd > 1e-4 ? Math.atan2(xPos - prevVec.x, zPos - prevVec.z) * 0.42 : 0.30;
    const newHead = wrapA(headRef + wrapA(wantHead - headRef) * (1 - Math.exp(-8 * dt)));
    hNode.group.position.set(xPos, elevY + 0.02, zPos);
    hNode.group.rotation.y = newHead;
    active.userData.stride(newWalked, gait);
    prevVec.set(xPos, elevY, zPos);
    return { walked: newWalked, head: newHead, elevY };
  }

  function step(dt) {
    simTime += dt;
    const st = IS_TEST ? null : sampleTimeline(simTime);
    const camX = IS_TEST ? 0 : st.camX;

    triggerReveals(camX, simTime);
    for (const h of hinges) {
      h.update(dt);
      h.sway = h.swayAmp ? windSway(simTime, h.x, h.z, { amp: 1.45 * h.swayAmp, heroHeight: HERO_H }) : 0;
    }

    if (!IS_TEST) {
      const hz = trailZ(st.heroX);
      const r1 = updateDoll(heroStages, heroH, st.heroX, hz, prev1, walked1, head1, dt);
      walked1 = r1.walked; head1 = r1.head;
      if (hero2H) {
        const r2 = updateDoll(hero2Stages, hero2H, st.hero2X, trailZ(st.hero2X) + 1.1, prev2, walked2, head2, dt);
        walked2 = r2.walked; head2 = r2.head;
      }

      if (!manualLook) {
        target.set(camX, 2.05 + r1.elevY * 0.45 + st.towerLift, hz - 2.3);
        placeCamera(target, Math.sin(simTime * 0.16) * 0.42, view.pitch + Math.sin(simTime * 0.12) * 0.22, view.dist);
        post.focus.set(st.heroX, 1.95 + r1.elevY * 0.45, hz);
      }
      if (target.distanceTo(shadowAt) > 1.5) { shadowAt.copy(target); fitShadow(lights, shadowAt); }
      applyMoodAtX(target.x);

      const activeLife = zoneAtX(target.x).life || 'none';
      lifeBase.update(dt, target);
      for (const [k, L] of Object.entries(lifeBuckets)) {
        L.group.visible = (k === activeLife);
        L.update(dt, target);
      }
    } else {
      post.focus.set(0, 1.8, -1.5);
      applyMoodAtX(MOOD_STOPS[0].x);
    }
  }

  function restart() {
    simTime = 0; walked1 = 0; walked2 = 0; foldingDone = false; manualLook = false;
    soundEvents.length = 0;
    for (const h of hinges) { h.reset(0); h.risen = false; }
    prev1.set(KEYS[0].hero_x, 0, trailZ(KEYS[0].hero_x)); head1 = 0.36;
    const x2 = KEYS[0].hero2_x ?? (KEYS[0].hero_x - 2.2);
    prev2.set(x2, 0, trailZ(x2) + 1.1); head2 = 0.34;
    target.set(IS_TEST ? 0 : KEYS[0].cam_x, 2.0, IS_TEST ? -2 : 0);
    shadowAt.copy(target); fitShadow(lights, shadowAt);
    lifeBase.reset(target);
    for (const L of Object.values(lifeBuckets)) L.reset(target);
    triggerReveals(target.x, 0);
  }

  function seek(sec) {
    restart();
    const st = sampleTimeline(sec);
    simTime = sec;
    const edgeR = IS_PORTRAIT ? 15.0 : 30.0;
    for (const h of hinges) {
      if (h.revealX <= st.camX + edgeR && sec < FOLD_END) { h.reset(1); h.risen = true; }
    }
    prev1.set(st.heroX, surfaceElevation(st.heroX), trailZ(st.heroX)); head1 = 0.34;
    prev2.set(st.hero2X, surfaceElevation(st.hero2X), trailZ(st.hero2X) + 1.1); head2 = 0.34;
    step(1 / 30);
    post.render(simTime);
  }

  function checkAllDolls() {
    const all = [];
    const list = [
      ...heroStages.map((s, i) => [`hero_${i}`, s.doll]),
      ...hero2Stages.map((s, i) => [`hero2_${i}`, s.doll]),
    ];
    for (const [label, node] of list) {
      const pv = node.visible; node.visible = true;
      node.userData.stride(0, 0);
      for (const c of cardClips(node)) all.push({ ...c, at: `${label} standing` });
      for (let i = 0; i < 6; i++) {
        node.userData.stride(i * 0.4, 1);
        for (const c of cardClips(node)) all.push({ ...c, at: `${label} walk ${i}` });
      }
      node.userData.stride(0, 0);
      node.visible = pv;
    }
    return all;
  }

  const buildMs = Math.round(performance.now() - T0);
  restart();
  if (Q.has('t')) seek(Number(Q.get('t')));

  let auto = !Q.has('capture'), last = performance.now();
  renderer.setAnimationLoop((now) => {
    if (!auto) return;
    step(Math.min(0.05, Math.max(0, (now - last) / 1000)));
    last = now;
    post.render(simTime);
  });

  window.__papercraft = {
    ready: true, buildMs, pieces: hinges.length, duration: TOTAL_DUR, preset: PRESET.id,
    frame: { w: OUT_W, h: OUT_H, fovY: view.fov, printScale: printScaleVal },
    restart, seek,
    step(sec, fps = 30) {
      auto = false;
      const n = Math.max(1, Math.round(sec * fps));
      for (let i = 0; i < n; i++) step(1 / fps);
      post.render(simTime);
      return simTime;
    },
    clips: checkAllDolls,
    cards() {
      scene.updateMatrixWorld(true);
      let n = 0; const v = new THREE.Vector3();
      scene.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || !o.visible) return;
        for (let q = o; q; q = q.parent) if (q.name === 'life') return;
        if (o.geometry && o.geometry.type === 'PlaneGeometry' && o.parent === scene) return;
        v.setFromMatrixPosition(o.matrixWorld).project(camera);
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) n++;
      });
      return n;
    },
    soundEvents, scene, camera, post,
  };
}

boot().catch((err) => {
  console.error('blueprint-scene boot failed:', err);
  window.__papercraft_error = String(err);
});
