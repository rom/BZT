// A tiny 3D engine for vector graphics on a 2D canvas.
//
// The world is a flat plane: x to the east, z to the north, y up. It wraps
// around (a torus of WORLD units on each side), so the battlefield has no
// edges: every position is compared through wrap().
//
// Rendering is a painter's algorithm: every face of every mesh is moved
// into camera space, clipped against the near plane, projected and put in
// one list that is sorted far to near. Each face is filled with a dark
// colour and outlined with a glowing one, which hides the lines behind it
// (or, in "x-ray" mode, is not filled, like the classic vector displays).

export const TAU = Math.PI * 2;
export const WORLD = 1024;
const HALF = WORLD / 2;

/** Shortest signed distance on the wrapped world axis. */
export function wrap(d) {
  d = (d + HALF) % WORLD;
  if (d < 0) d += WORLD;
  return d - HALF;
}

/** Normalises a coordinate into [0, WORLD). */
export function wrapPos(v) {
  v %= WORLD;
  return v < 0 ? v + WORLD : v;
}

/** Signed difference b - a of two angles, in (-PI, PI]. */
export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Heading (radians, 0 = north/+z, clockwise) from a direction vector. */
export function heading(dx, dz) { return Math.atan2(dx, dz); }

/** The camera: position, heading and a perspective projection. */
export class Camera {
  constructor() {
    this.x = 0; this.y = 2.2; this.z = 0; this.yaw = 0;
    this.fov = 70 * Math.PI / 180;
    this.near = 0.35;
    this.w = 1; this.h = 1; this.f = 1; this.cx = 0; this.cy = 0;
    this.s = 0; this.c = 1;
  }

  resize(w, h) {
    this.w = w; this.h = h;
    this.cx = w / 2;
    this.cy = h * 0.52;
    let f = (w / 2) / Math.tan(this.fov / 2);
    // On tall (portrait) screens keep the vertical field of view sane.
    const fv = (h / 2) / Math.tan(this.fov * 0.42);
    if (f < fv * 0.75) f = fv * 0.75;
    this.f = f;
  }

  /** Call after moving the camera. */
  update() { this.s = Math.sin(this.yaw); this.c = Math.cos(this.yaw); }

  /** World point -> camera space, written to out[0..2] (x right, y up, z ahead). */
  toCam(x, y, z, out) {
    const dx = wrap(x - this.x), dz = wrap(z - this.z);
    out[0] = dx * this.c - dz * this.s;
    out[1] = y - this.y;
    out[2] = dx * this.s + dz * this.c;
    return out;
  }

  /** Camera-space point -> screen. Returns false behind the near plane. */
  project(cx, cy, cz, out) {
    if (cz < this.near) return false;
    const k = this.f / cz;
    out[0] = this.cx + cx * k;
    out[1] = this.cy - cy * k;
    return true;
  }

  /** Screen x of a direction at infinity (for the horizon panorama). */
  bearingX(rel) { return this.cx + Math.tan(rel) * this.f; }
}

// --- meshes ---------------------------------------------------------------------

/**
 * A mesh is { v: [[x,y,z], ...], f: [[i,j,k,...], ...], l: [[i,j], ...] }:
 * vertices, faces (polygons, any winding) and extra lines that belong to no
 * face (antennas). Local axes: x right, y up, z forward.
 */
export function mesh(v = [], f = [], l = []) { return { v, f, l }; }

/** Appends mesh b (optionally offset) to mesh a. */
export function merge(a, b, ox = 0, oy = 0, oz = 0) {
  const base = a.v.length;
  for (const p of b.v) a.v.push([p[0] + ox, p[1] + oy, p[2] + oz]);
  for (const face of b.f) a.f.push(face.map((i) => i + base));
  for (const ln of b.l) a.l.push(ln.map((i) => i + base));
  return a;
}

/** Bounding radius in the ground plane and height of a mesh. */
export function bounds(m) {
  let r = 0, top = 0, bottom = Infinity;
  for (const p of m.v) {
    r = Math.max(r, Math.hypot(p[0], p[2]));
    top = Math.max(top, p[1]);
    bottom = Math.min(bottom, p[1]);
  }
  return { r, top, bottom };
}

// --- the frame's face list ---------------------------------------------------------

const tmp = [0, 0, 0];

/**
 * Collects projected polygons and lines for one frame and draws them sorted
 * far to near.
 */
export class FrameList {
  constructor() { this.items = []; this.pool = []; this.count = 0; }

  reset() { this.count = 0; }

  next() {
    let it = this.pool[this.count];
    if (!it) { it = { pts: [], n: 0, depth: 0, fill: null, stroke: null, alpha: 1, lw: 1, closed: true }; this.pool[this.count] = it; }
    this.count++;
    it.n = 0;
    return it;
  }

  /**
   * Adds a polygon given in camera space (flat array x,y,z,...) after
   * clipping it at the near plane.
   */
  polyCam(cam, cp, n, depth, fill, stroke, alpha, lw, closed = true) {
    const near = cam.near;
    let allIn = true, anyIn = false;
    for (let i = 0; i < n; i++) {
      if (cp[i * 3 + 2] < near) allIn = false; else anyIn = true;
    }
    if (!anyIn) return;
    const it = this.next();
    it.depth = depth; it.fill = fill; it.stroke = stroke; it.alpha = alpha; it.lw = lw; it.closed = closed;
    const pts = it.pts;
    const push = (x, y, z) => {
      const k = cam.f / z;
      pts[it.n * 2] = cam.cx + x * k;
      pts[it.n * 2 + 1] = cam.cy - y * k;
      it.n++;
    };
    if (allIn) {
      for (let i = 0; i < n; i++) push(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2]);
      return;
    }
    // Sutherland-Hodgman against z = near (open polylines are not wrapped).
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % n;
      const ax = cp[i * 3], ay = cp[i * 3 + 1], az = cp[i * 3 + 2];
      const bx = cp[j * 3], by = cp[j * 3 + 1], bz = cp[j * 3 + 2];
      const ain = az >= near, bin = bz >= near;
      if (ain) push(ax, ay, az);
      if (ain !== bin) {
        const t = (near - az) / (bz - az);
        push(ax + (bx - ax) * t, ay + (by - ay) * t, near);
      }
      if (!closed && i === last - 1 && bin) push(bx, by, bz);
    }
    if (it.n < 2) this.count--;
  }

  /** Adds a world-space line segment. */
  line(cam, x1, y1, z1, x2, y2, z2, stroke, alpha, lw) {
    const cp = this._lineBuf || (this._lineBuf = new Float64Array(6));
    cam.toCam(x1, y1, z1, tmp); cp[0] = tmp[0]; cp[1] = tmp[1]; cp[2] = tmp[2];
    cam.toCam(x2, y2, z2, tmp); cp[3] = tmp[0]; cp[4] = tmp[1]; cp[5] = tmp[2];
    this.polyCam(cam, cp, 2, Math.max(cp[2], cp[5]), null, stroke, alpha, lw, false);
  }

  /**
   * Adds every face of a mesh placed at (x, y, z) with heading yaw. rot,
   * when given, is a 3x3 row-major matrix applied before the heading
   * (tumbling debris).
   */
  mesh(cam, m, x, y, z, yaw, style, scale = 1, rot = null) {
    const vs = m.v;
    const n = vs.length;
    let cv = this._cv;
    if (!cv || cv.length < n * 3) cv = this._cv = new Float64Array(Math.max(n * 3, 256));
    cam.toCam(x, y, z, tmp);
    const ox = tmp[0], oy = tmp[1], oz = tmp[2];
    // Cull whole meshes far behind or out of range.
    if (oz < -style.radius || oz > style.far) return;
    if (Math.abs(ox) > oz * 2.2 + style.radius * 2 && oz > 0) return;
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const cs = cam.s, cc = cam.c;
    for (let i = 0; i < n; i++) {
      let lx = vs[i][0] * scale, ly = vs[i][1] * scale, lz = vs[i][2] * scale;
      if (rot) {
        const rx = rot[0] * lx + rot[1] * ly + rot[2] * lz;
        const ry = rot[3] * lx + rot[4] * ly + rot[5] * lz;
        const rz = rot[6] * lx + rot[7] * ly + rot[8] * lz;
        lx = rx; ly = ry; lz = rz;
      }
      // local -> world offset (heading), then world -> camera (camera yaw)
      const wx = lx * cy + lz * sy;
      const wz = -lx * sy + lz * cy;
      cv[i * 3] = ox + wx * cc - wz * cs;
      cv[i * 3 + 1] = oy + ly;
      cv[i * 3 + 2] = oz + wx * cs + wz * cc;
    }
    const fog = style.fog;
    let fb = this._fb;
    if (!fb) fb = this._fb = new Float64Array(64 * 3);
    for (const face of m.f) {
      let depth = 0;
      const k = face.length;
      for (let i = 0; i < k; i++) {
        const vi = face[i] * 3;
        fb[i * 3] = cv[vi]; fb[i * 3 + 1] = cv[vi + 1]; fb[i * 3 + 2] = cv[vi + 2];
        depth += cv[vi + 2];
      }
      depth /= k;
      const a = fog ? style.alpha * (1 - smoothstep(fog[0], fog[1], depth)) : style.alpha;
      if (a <= 0.01) continue;
      this.polyCam(cam, fb, k, depth, style.fill, style.stroke, a, style.lw, true);
    }
    for (const ln of m.l) {
      const a0 = ln[0] * 3, a1 = ln[1] * 3;
      fb[0] = cv[a0]; fb[1] = cv[a0 + 1]; fb[2] = cv[a0 + 2];
      fb[3] = cv[a1]; fb[4] = cv[a1 + 1]; fb[5] = cv[a1 + 2];
      const depth = (fb[2] + fb[5]) / 2 - 0.01;
      const a = fog ? style.alpha * (1 - smoothstep(fog[0], fog[1], depth)) : style.alpha;
      this.polyCam(cam, fb, 2, depth, null, style.stroke, a, style.lw, false);
    }
  }

  /** Sorts and draws everything. */
  draw(ctx, xray) {
    const items = this.pool;
    const n = this.count;
    const order = this._order || (this._order = []);
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = items[i];
    order.sort((a, b) => b.depth - a.depth);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const it = order[i];
      const p = it.pts;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      for (let j = 1; j < it.n; j++) ctx.lineTo(p[j * 2], p[j * 2 + 1]);
      if (it.closed) ctx.closePath();
      ctx.globalAlpha = it.alpha;
      if (it.fill && !xray && it.closed) {
        ctx.fillStyle = it.fill;
        ctx.fill();
      }
      if (it.stroke) {
        ctx.strokeStyle = it.stroke;
        ctx.lineWidth = it.lw;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Row-major rotation matrix from yaw (y), pitch (x) and roll (z). */
export function rotMatrix(yaw, pitch, roll, out = new Float64Array(9)) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry * Rx * Rz
  out[0] = cy * cr + sy * sp * sr; out[1] = -cy * sr + sy * sp * cr; out[2] = sy * cp;
  out[3] = cp * sr;                out[4] = cp * cr;                 out[5] = -sp;
  out[6] = -sy * cr + cy * sp * sr; out[7] = sy * sr + cy * sp * cr; out[8] = cy * cp;
  return out;
}
