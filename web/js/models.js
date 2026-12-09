// Wireframe models. Local axes: x right, y up, z forward; units are metres.
import { mesh, merge, bounds, TAU } from './engine3d.js';

/** Box centred on (cx, cy, cz) with size w x h x d. */
export function box(w, h, d, cx = 0, cy = h / 2, cz = 0) {
  const x = w / 2, y = h / 2, z = d / 2;
  const v = [
    [cx - x, cy - y, cz - z], [cx + x, cy - y, cz - z], [cx + x, cy - y, cz + z], [cx - x, cy - y, cz + z],
    [cx - x, cy + y, cz - z], [cx + x, cy + y, cz - z], [cx + x, cy + y, cz + z], [cx - x, cy + y, cz + z],
  ];
  return mesh(v, [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
}

/**
 * A side profile [[z, y], ...] (convex, any order around) extruded along x
 * to width w.
 */
export function prism(profile, w, cx = 0) {
  const n = profile.length;
  const v = [];
  for (const [z, y] of profile) v.push([cx - w / 2, y, z]);
  for (const [z, y] of profile) v.push([cx + w / 2, y, z]);
  const f = [];
  f.push([...Array(n).keys()]);
  f.push([...Array(n).keys()].map((i) => i + n));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.push([i, j, j + n, i + n]);
  }
  return mesh(v, f);
}

/** Truncated pyramid: bottom w1 x d1 at y0, top w2 x d2 at y1 (top may be 0 = apex). */
export function frustum(w1, d1, w2, d2, y0, y1, cz = 0, topShift = 0) {
  if (w2 === 0 || d2 === 0) {
    const v = [
      [-w1 / 2, y0, cz - d1 / 2], [w1 / 2, y0, cz - d1 / 2], [w1 / 2, y0, cz + d1 / 2], [-w1 / 2, y0, cz + d1 / 2],
      [0, y1, cz + topShift],
    ];
    return mesh(v, [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]);
  }
  const v = [
    [-w1 / 2, y0, cz - d1 / 2], [w1 / 2, y0, cz - d1 / 2], [w1 / 2, y0, cz + d1 / 2], [-w1 / 2, y0, cz + d1 / 2],
    [-w2 / 2, y1, cz + topShift - d2 / 2], [w2 / 2, y1, cz + topShift - d2 / 2], [w2 / 2, y1, cz + topShift + d2 / 2], [-w2 / 2, y1, cz + topShift + d2 / 2],
  ];
  return mesh(v, [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
}

/** N-sided cylinder along z (a gun barrel or a missile body). */
export function tube(r, z0, z1, n = 6, cx = 0, cy = 0, r1 = r) {
  const v = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    v.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z0]);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    v.push([cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, z1]);
  }
  const f = [[...Array(n).keys()], [...Array(n).keys()].map((i) => i + n)];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.push([i, j, j + n, i + n]);
  }
  return mesh(v, f);
}

/** Vertical N-gon cone/cylinder: radius r0 at y0, r1 at y1 (r1 0 = apex). */
export function cone(r0, r1, y0, y1, n = 8, rot = 0) {
  const v = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    v.push([Math.cos(a) * r0, y0, Math.sin(a) * r0]);
  }
  const f = [[...Array(n).keys()]];
  if (r1 === 0) {
    v.push([0, y1, 0]);
    for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n]);
  } else {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      v.push([Math.cos(a) * r1, y1, Math.sin(a) * r1]);
    }
    f.push([...Array(n).keys()].map((i) => i + n));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      f.push([i, j, j + n, i + n]);
    }
  }
  return mesh(v, f);
}

/** Double pyramid (crystal). */
export function octa(r, h0, h1, n = 4, rot = 0) {
  const v = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    v.push([Math.cos(a) * r, h0, Math.sin(a) * r]);
  }
  v.push([0, 0, 0], [0, h1, 0]);
  const f = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.push([i, j, n]);
    f.push([i, j, n + 1]);
  }
  return mesh(v, f);
}

function scaled(m, s, sy = s) {
  return mesh(m.v.map(([x, y, z]) => [x * s, y * sy, z * s]), m.f.map((f) => f.slice()), m.l.map((l) => l.slice()));
}

// --- vehicles -------------------------------------------------------------------------

function tankMesh() {
  const m = prism([[-3.3, 0.25], [3.1, 0.25], [3.9, 1.25], [-3.7, 1.25]], 4.2);
  merge(m, frustum(3.4, 5.0, 2.6, 3.4, 1.25, 1.95, -0.3));
  merge(m, frustum(2.3, 2.7, 1.5, 1.7, 1.95, 2.85, -0.5, 0.2));
  merge(m, tube(0.2, 0.7, 4.4, 5, 0, 2.4));
  // antenna and periscope
  const b = m.v.length;
  m.v.push([0.75, 2.85, -1.1], [0.95, 4.3, -1.5], [-0.5, 2.85, -0.2], [-0.5, 3.25, -0.2], [-0.5, 3.25, 0.15]);
  m.l.push([b, b + 1], [b + 2, b + 3], [b + 3, b + 4]);
  return m;
}

function raiderMesh() {
  // a hovering dart
  const v = [
    [0, 0.9, 4.6],      // 0 nose
    [-2.6, 0.7, -2.6],  // 1 back left
    [2.6, 0.7, -2.6],   // 2 back right
    [0, 1.9, -1.8],     // 3 top
    [0, 0.45, -2.0],    // 4 bottom
    [-1.2, 1.2, -3.1],  // 5 left exhaust
    [1.2, 1.2, -3.1],   // 6 right exhaust
  ];
  const f = [
    [0, 1, 3], [0, 3, 2], [0, 4, 1], [0, 2, 4],
    [1, 3, 5], [2, 6, 3], [3, 5, 6], [1, 5, 4], [2, 4, 6], [4, 5, 6],
  ];
  const m = mesh(v, f);
  // fins
  merge(m, mesh([[-2.6, 0.7, -2.6], [-2.9, 2.0, -3.3], [-2.4, 0.7, -1.6]], [[0, 1, 2]]));
  merge(m, mesh([[2.6, 0.7, -2.6], [2.9, 2.0, -3.3], [2.4, 0.7, -1.6]], [[0, 1, 2]]));
  // twin guns
  merge(m, tube(0.12, 0.5, 3.6, 4, -0.9, 0.9));
  merge(m, tube(0.12, 0.5, 3.6, 4, 0.9, 0.9));
  return m;
}

function heavyMesh() {
  const m = prism([[-4.0, 0.2], [3.8, 0.2], [4.6, 1.4], [-4.3, 1.5]], 5.4);
  // skirts
  merge(m, prism([[-4.2, 0.6], [4.4, 0.6], [4.0, 1.6], [-4.0, 1.6]], 0.35, -2.95));
  merge(m, prism([[-4.2, 0.6], [4.4, 0.6], [4.0, 1.6], [-4.0, 1.6]], 0.35, 2.95));
  merge(m, frustum(4.2, 6.0, 3.4, 4.6, 1.5, 2.3, -0.4));
  merge(m, frustum(3.2, 3.4, 2.2, 2.2, 2.3, 3.4, -0.6, 0.3));
  merge(m, tube(0.22, 0.8, 5.0, 5, -0.55, 2.85));
  merge(m, tube(0.22, 0.8, 5.0, 5, 0.55, 2.85));
  const b = m.v.length;
  m.v.push([1.2, 3.4, -1.6], [1.5, 5.2, -2.2], [-1.2, 3.4, -1.6], [-1.4, 4.6, -2.0]);
  m.l.push([b, b + 1], [b + 2, b + 3]);
  return m;
}

function missileMesh() {
  const m = tube(0.55, -3.0, 2.2, 6, 0, 0);
  // nose cone
  const n = 6, b = m.v.length;
  m.v.push([0, 0, 3.8]);
  for (let i = 0; i < n; i++) m.f.push([n + i, n + ((i + 1) % n), b]);
  // fins
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + TAU / 8;
    const c = Math.cos(a), s = Math.sin(a);
    merge(m, mesh([[c * 0.5, s * 0.5, -3.0], [c * 1.6, s * 1.6, -3.4], [c * 1.5, s * 1.5, -2.2], [c * 0.5, s * 0.5, -1.2]], [[0, 1, 2, 3]]));
  }
  return m;
}

function saucerMesh() {
  const m = cone(3.4, 0, 0, 1.0, 10);
  merge(m, cone(3.4, 0, 0, -0.8, 10));
  merge(m, cone(1.2, 0.5, 1.0, 1.8, 8));
  return m;
}

function bossMesh() {
  const m = prism([[-6.5, 0.3], [6.0, 0.3], [7.4, 2.0], [-7.0, 2.2]], 8.5);
  merge(m, prism([[-7.0, 0.8], [7.2, 0.8], [6.6, 2.4], [-6.6, 2.4]], 0.6, -4.6));
  merge(m, prism([[-7.0, 0.8], [7.2, 0.8], [6.6, 2.4], [-6.6, 2.4]], 0.6, 4.6));
  merge(m, frustum(6.6, 9.4, 5.2, 7.0, 2.2, 3.4, -0.6));
  merge(m, frustum(4.4, 4.6, 3.0, 3.0, 3.4, 5.0, -1.0, 0.4));
  merge(m, tube(0.38, 1.0, 8.6, 6, 0, 4.2));
  // side turrets
  merge(m, frustum(1.8, 2.0, 1.2, 1.2, 3.4, 4.3, 0, 0), -2.6, 0, 1.6);
  merge(m, frustum(1.8, 2.0, 1.2, 1.2, 3.4, 4.3, 0, 0), 2.6, 0, 1.6);
  merge(m, tube(0.16, 0.5, 4.0, 4, 0, 3.9), -2.6, 0, 1.6);
  merge(m, tube(0.16, 0.5, 4.0, 4, 0, 3.9), 2.6, 0, 1.6);
  // spine fins
  merge(m, mesh([[0, 5.0, -2.2], [0, 7.2, -3.6], [0, 5.0, -0.2]], [[0, 1, 2]]));
  const b = m.v.length;
  m.v.push([1.8, 5.0, -2.0], [2.4, 8.0, -3.0], [-1.8, 5.0, -2.0], [-2.4, 8.0, -3.0]);
  m.l.push([b, b + 1], [b + 2, b + 3]);
  return m;
}

function shellMesh() { return octa(0.32, 0, 0.0001, 4); }

function powerupMesh() {
  const m = octa(1.1, 0, 0, 4);
  // octa() with h0=0 h1=0 is flat; build a proper diamond instead
  m.v = [[1.1, 0, 0], [0, 0, 1.1], [-1.1, 0, 0], [0, 0, -1.1], [0, -1.4, 0], [0, 1.4, 0]];
  m.f = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [0, 1, 5], [1, 2, 5], [2, 3, 5], [3, 0, 5]];
  return m;
}

// --- obstacles ----------------------------------------------------------------------------

function obstacleMeshes() {
  const crystal = octa(2.2, 3.0, 9.5, 5);
  for (const p of crystal.v) if (p[1] === 0) p[1] = -0.5;
  const obelisk = frustum(2.6, 2.6, 1.6, 1.6, 0, 11);
  merge(obelisk, frustum(1.6, 1.6, 0, 0, 11, 13.2));
  const tower = frustum(7, 7, 5, 5, 0, 26);
  merge(tower, box(5.6, 1.2, 5.6, 0, 26.6));
  {
    const b = tower.v.length;
    tower.v.push([0, 27.2, 0], [0, 33, 0]);
    tower.l.push([b, b + 1]);
  }
  const block = box(8, 14, 8);
  merge(block, box(5, 3, 5, 0, 15.5));
  const dome = cone(6, 4.6, 0, 2.6, 10);
  merge(dome, cone(4.6, 2.2, 2.6, 4.4, 10));
  merge(dome, cone(2.2, 0, 4.4, 5.2, 10));
  const pylon = frustum(1.8, 1.8, 0.6, 0.6, 0, 12);
  {
    const b = pylon.v.length;
    pylon.v.push([-3.5, 9, 0], [3.5, 9, 0], [-2.5, 6, 0], [2.5, 6, 0]);
    pylon.l.push([b, b + 1], [b + 2, b + 3]);
  }
  const ruin = box(3, 9, 3, -4);
  merge(ruin, box(3, 6, 3, 4));
  merge(ruin, box(11, 1.8, 3, 0, 9.9));
  for (const p of ruin.v) if (p[1] > 9 && p[0] > 4.5) p[1] -= 2.6; // broken lintel
  const spike = frustum(4, 4, 0, 0, 0, 12, 0, 0.8);
  const rock = cone(4.5, 2.4, 0, 3.2, 7, 0.4);
  merge(rock, cone(2.4, 0.8, 3.2, 4.4, 7, 0.9));
  const dish = cone(0.8, 0.8, 0, 6, 6);
  merge(dish, cone(4.5, 1.0, 9.5, 6.5, 10));
  return {
    cube: box(6.5, 6.5, 6.5),
    pyramid: frustum(9, 9, 0, 0, 0, 9),
    slab: box(12, 3.2, 5),
    crystal, obelisk, tower, block, dome, pylon, ruin, spike, rock, dish,
  };
}

const obs = obstacleMeshes();

export const MODELS = {
  tank: tankMesh(),
  raider: raiderMesh(),
  heavy: heavyMesh(),
  missile: missileMesh(),
  saucer: saucerMesh(),
  boss: bossMesh(),
  shell: shellMesh(),
  powerup: powerupMesh(),
  ...obs,
};

/** Collision radius and height of each model. */
export const SIZES = {};
for (const [k, m] of Object.entries(MODELS)) {
  const b = bounds(m);
  SIZES[k] = { r: b.r, top: b.top };
}
// boxes are square: their circle is a little generous; tighten
SIZES.cube.r *= 0.82; SIZES.block.r *= 0.8; SIZES.slab.r *= 0.7; SIZES.tower.r *= 0.8;
SIZES.ruin.r *= 0.85; SIZES.tank.r *= 0.8; SIZES.heavy.r *= 0.8; SIZES.boss.r *= 0.8;

export const OBSTACLE_KINDS = Object.keys(obs);

/**
 * Splits a mesh into its faces, each centred on its own middle, for
 * explosion debris. Returns [{ m, ox, oy, oz }].
 */
export function shatter(m, scale = 1) {
  const out = [];
  for (const face of m.f) {
    let cx = 0, cy = 0, cz = 0;
    for (const i of face) { cx += m.v[i][0]; cy += m.v[i][1]; cz += m.v[i][2]; }
    cx /= face.length; cy /= face.length; cz /= face.length;
    const v = face.map((i) => [(m.v[i][0] - cx) * scale, (m.v[i][1] - cy) * scale, (m.v[i][2] - cz) * scale]);
    out.push({ m: mesh(v, [v.map((_, i) => i)]), ox: cx * scale, oy: cy * scale, oz: cz * scale });
  }
  return out;
}

/** Cached shattered versions (fragments) of each vehicle. */
const shards = {};
export function shardsOf(kind) {
  if (!shards[kind]) shards[kind] = shatter(MODELS[kind]);
  return shards[kind];
}

export { scaled };
