// Draws a frame: sky, panorama, ground, the 3D scene, weather, bloom and the
// canvas part of the HUD (sights, radar, compass, cracked glass).

import { N_, t } from './i18n.js';
import { Camera, FrameList, TAU, WORLD, wrap, angDiff, clamp, smoothstep, rotMatrix } from './engine3d.js';
import { MODELS, SIZES } from './models.js';
import { ENEMY, PLAYER } from './game.js';
import { rng } from './rng.js';
import { rgba, mix } from './themes.js';

const QUALITY = {
  low:    { scale: 0.6,  maxDpr: 1,   bloom: 0, sparks: 0.4, weather: 120, dots: 9 },
  medium: { scale: 0.85, maxDpr: 1.5, bloom: 1, sparks: 0.7, weather: 220, dots: 12 },
  high:   { scale: 1,    maxDpr: 2,   bloom: 2, sparks: 1,   weather: 340, dots: 14 },
};

const FAR = 340;
const cbuf = [0, 0, 0];
const sbuf = [0, 0];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = new Camera();
    this.list = new FrameList();
    this.bloomA = document.createElement('canvas');
    this.bloomB = document.createElement('canvas');
    this.filterOK = typeof this.ctx.filter === 'string';
    if (this.filterOK) {
      const t = this.bloomA.getContext('2d');
      t.filter = 'blur(2px)';
      this.filterOK = t.filter === 'blur(2px)';
    }
    this.quality = 'high';
    this.q = QUALITY.high;
    this.pal = null;
    this.levelId = 0;
    this.cracks = null;
    this.flash = 0;           // full screen flash (lightning, explosions)
    this.flashColor = '#ffffff';
    this.hurt = 0;            // red vignette
    this.shake = 0;
    this.time = 0;
    this.weatherParts = [];
    this.settings = { bloom: 1, scanlines: true, shake: true, xray: false, fov: 70, radarRange: 220 };
    this.resize();
  }

  setQuality(q) {
    this.quality = QUALITY[q] ? q : 'high';
    this.q = QUALITY[this.quality];
    this.resize();
    this.weatherParts = [];
  }

  setSettings(s) {
    Object.assign(this.settings, s);
    this.cam.fov = clamp(this.settings.fov, 55, 100) * Math.PI / 180;
    this.cam.resize(this.w, this.h);
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.maxDpr) * this.q.scale;
    const w = Math.max(160, Math.round(r.width * dpr)), h = Math.max(120, Math.round(r.height * dpr));
    if (w !== this.canvas.width || h !== this.canvas.height) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.w = w; this.h = h; this.dpr = dpr;
    this.unit = Math.max(1, Math.min(w, h) / 600); // line width unit
    this.cam.resize(w, h);
    const bw = Math.max(32, w >> 2), bh = Math.max(24, h >> 2);
    this.bloomA.width = bw; this.bloomA.height = bh;
    this.bloomB.width = Math.max(16, bw >> 1); this.bloomB.height = Math.max(12, bh >> 1);
    this.grad = null;
  }

  /** Prepares the sky and panorama of a level with a palette. */
  setScene(levelDef, pal) {
    this.pal = pal;
    this.grad = null;
    if (this.levelId === levelDef.id && this.panorama) return;
    this.levelId = levelDef.id;
    this.levelDef = levelDef;
    const r = rng(levelDef.id * 104729 + 3);
    this.stars = [];
    for (let i = 0; i < 420; i++) {
      this.stars.push({ az: r() * TAU, el: Math.asin(r() * 0.95) * 0.9 + 0.01, b: r() ** 2, tw: r() * TAU });
    }
    this.panorama = buildPanorama(levelDef.horizon, r);
    this.celestial = { az: r() * TAU, el: r.range(0.16, 0.32), kind: levelDef.celestial };
    this.weatherParts = [];
    this.eruption = [];
  }

  // --- the frame -------------------------------------------------------------------------

  /**
   * view: { game, x, z, y, yaw, pitch, roll, intro (0..1), time, dt, hud: bool,
   *         dead (seconds), cockpit: bool }
   */
  render(view) {
    const { ctx, w, h, cam } = this;
    const pal = this.pal;
    const g = view.game;
    this.time = view.time;
    const dt = view.dt || 0.016;
    cam.x = view.x; cam.z = view.z; cam.y = view.y; cam.yaw = view.yaw;
    cam.update();

    // camera shake and tilt as a 2D transform
    let sx = 0, sy = 0, rot = view.roll || 0;
    if (this.settings.shake && this.shake > 0) {
      const s = this.shake * this.unit;
      sx = (Math.random() - 0.5) * 14 * s;
      sy = (Math.random() - 0.5) * 14 * s;
      rot += (Math.random() - 0.5) * 0.012 * this.shake;
    }
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const pitchPx = Math.tan(view.pitch || 0) * cam.f;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = pal.sky[0];
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2 + sx, h / 2 + sy + pitchPx);
    ctx.rotate(rot);
    ctx.translate(-w / 2, -h / 2);

    this.drawSky(view);
    this.drawPanorama(view, dt);
    this.drawGround(view);
    this.drawScene(g, view);
    this.drawWeather(g, view, dt);
    if (this.cracks) this.drawCracks(view);
    ctx.restore();

    if (this.q.bloom && this.settings.bloom > 0) this.bloom(pal.bloom * this.settings.bloom);

    // full-screen flashes (not shaken)
    if (this.flash > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.85, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      this.flash = Math.max(0, this.flash - dt * 3);
    }
    if (this.hurt > 0.01) {
      const gr = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.7);
      gr.addColorStop(0, 'rgba(255,0,40,0)');
      gr.addColorStop(1, rgba(pal.danger, Math.min(0.7, this.hurt)));
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
      this.hurt = Math.max(0, this.hurt - dt * 1.2);
    }
    if (view.hud) this.drawHud(g, view);
    if (view.dead !== undefined) this.drawStatic(view.dead);
    if (view.boot !== undefined && view.boot < 1) this.drawBoot(view.boot);
  }

  // --- sky ---------------------------------------------------------------------------------

  gradients() {
    if (this.grad) return this.grad;
    const { ctx, h, pal, cam } = this;
    const hy = cam.cy;
    const sky = ctx.createLinearGradient(0, hy - cam.f * 0.9, 0, hy);
    sky.addColorStop(0, pal.sky[0]);
    sky.addColorStop(0.65, pal.sky[1]);
    sky.addColorStop(1, pal.sky[2]);
    const ground = ctx.createLinearGradient(0, hy, 0, h);
    ground.addColorStop(0, pal.ground[0]);
    ground.addColorStop(1, pal.ground[1]);
    const glow = ctx.createLinearGradient(0, hy - h * 0.08, 0, hy + h * 0.03);
    glow.addColorStop(0, rgba(pal.horizon, 0));
    glow.addColorStop(0.75, rgba(pal.horizon, 0.18));
    glow.addColorStop(1, rgba(pal.horizon, 0));
    this.grad = { sky, ground, glow };
    return this.grad;
  }

  drawSky(view) {
    const { ctx, w, h, cam, pal } = this;
    const gr = this.gradients();
    const m = w * 0.3;
    ctx.fillStyle = gr.sky;
    ctx.fillRect(-m, -h, w + 2 * m, cam.cy + h + 1);
    // stars
    const half = Math.atan((w / 2 + 20) / cam.f);
    ctx.fillStyle = pal.star;
    const t = this.time;
    for (const s of this.stars) {
      const rel = angDiff(cam.yaw, s.az);
      if (Math.abs(rel) > half) continue;
      const x = cam.bearingX(rel);
      const y = cam.cy - Math.tan(s.el) * cam.f;
      const a = (0.25 + 0.75 * s.b) * (0.75 + 0.25 * Math.sin(t * 2 + s.tw)) * smoothstep(0.0, 0.12, s.el);
      if (a < 0.05) continue;
      ctx.globalAlpha = a;
      const sz = (s.b > 0.85 ? 2 : 1.2) * this.unit;
      ctx.fillRect(x, y, sz, sz);
    }
    ctx.globalAlpha = 1;
    this.drawCelestial();
    if (this.levelDef.weather === 'aurora') this.drawAurora();
    if (this.lightning && this.lightning.t < 0.5) this.drawBolt();
  }

  drawCelestial() {
    const { ctx, cam, pal } = this;
    const c = this.celestial;
    if (!c || c.kind === 'none') return;
    const rel = angDiff(cam.yaw, c.az);
    const R = cam.f * (c.kind === 'planet' || c.kind === 'ringed' ? 0.2 : 0.075);
    if (Math.abs(rel) > Math.atan((this.w / 2 + R * 3) / cam.f)) return;
    const x = cam.bearingX(rel), y = cam.cy - Math.tan(c.el) * cam.f;
    const u = this.unit;
    ctx.save();
    ctx.lineWidth = 1.5 * u;
    ctx.strokeStyle = pal.celestial;
    const halo = ctx.createRadialGradient(x, y, R * 0.6, x, y, R * 3);
    halo.addColorStop(0, rgba(pal.celestial, 0.22));
    halo.addColorStop(1, rgba(pal.celestial, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, R * 3, 0, TAU); ctx.fill();
    switch (c.kind) {
      case 'sun': {
        // a striped sun
        ctx.beginPath(); ctx.arc(x, y, R, 0, TAU);
        ctx.fillStyle = rgba(pal.celestial, 0.9); ctx.fill();
        ctx.save();
        ctx.beginPath(); ctx.arc(x, y, R + 1, 0, TAU); ctx.clip();
        ctx.fillStyle = pal.sky[2];
        for (let i = 0; i < 6; i++) {
          const yy = y + R * (0.1 + i * 0.16);
          ctx.fillRect(x - R - 2, yy, R * 2 + 4, R * 0.035 * (i + 1));
        }
        ctx.restore();
        break;
      }
      case 'moon': {
        ctx.beginPath(); ctx.arc(x, y, R, 0, TAU);
        ctx.fillStyle = rgba(pal.celestial, 0.12); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 0.6;
        for (const [ox, oy, rr] of [[-0.3, -0.2, 0.22], [0.35, 0.1, 0.15], [0, 0.45, 0.18], [0.2, -0.45, 0.1]]) {
          ctx.beginPath(); ctx.arc(x + ox * R, y + oy * R, rr * R, 0, TAU); ctx.stroke();
        }
        break;
      }
      case 'planet':
      case 'ringed': {
        ctx.beginPath(); ctx.arc(x, y, R, 0, TAU);
        ctx.fillStyle = rgba(pal.celestial, 0.1); ctx.fill(); ctx.stroke();
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.clip();
        ctx.globalAlpha = 0.45;
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.ellipse(x, y + i * R * 0.27, R * 1.1, R * 0.08, -0.25, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
        if (c.kind === 'ringed') {
          ctx.globalAlpha = 0.85;
          for (const k of [1.55, 1.75, 1.9]) {
            ctx.beginPath(); ctx.ellipse(x, y, R * k, R * k * 0.22, -0.25, 0, TAU); ctx.stroke();
          }
        }
        break;
      }
      case 'eclipse': {
        const pulse = 1 + Math.sin(this.time * 1.3) * 0.04;
        const cor = ctx.createRadialGradient(x, y, R * 0.9, x, y, R * 2.2 * pulse);
        cor.addColorStop(0, rgba(pal.celestial, 0.9));
        cor.addColorStop(0.3, rgba(pal.enemy, 0.35));
        cor.addColorStop(1, rgba(pal.enemy, 0));
        ctx.fillStyle = cor;
        ctx.beginPath(); ctx.arc(x, y, R * 2.3, 0, TAU); ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill(); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  drawAurora() {
    const { ctx, cam, pal, w } = this;
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let band = 0; band < 3; band++) {
      const col = band === 1 ? pal.line : pal.horizon;
      ctx.strokeStyle = rgba(col, 0.07);
      ctx.lineWidth = 3 * this.unit;
      for (let k = 0; k < 14; k++) {
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 24) {
          const az = cam.yaw + Math.atan((x - cam.cx) / cam.f);
          const base = 0.28 + band * 0.07 + Math.sin(az * 3 + t * 0.2 + band) * 0.05;
          const y = cam.cy - Math.tan(base + k * 0.006 + Math.sin(az * 7 + t * 0.6 + k * 0.3) * 0.01) * cam.f;
          if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawBolt() {
    const { ctx, cam, pal } = this;
    const L = this.lightning;
    const rel = angDiff(cam.yaw, L.bearing);
    if (Math.abs(rel) > cam.fov) return;
    let x = cam.bearingX(rel), y = cam.cy - cam.f * 0.6;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5 * this.unit;
    ctx.globalAlpha = 1 - L.t * 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    const r = rng(L.seed);
    while (y < cam.cy - cam.f * 0.03) {
      x += (r() - 0.5) * cam.f * 0.08;
      y += cam.f * (0.03 + r() * 0.05);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
    void pal;
  }

  /** Lightning, from the game event. */
  strike(bearing, strength) {
    this.lightning = { bearing, t: 0, seed: (Math.random() * 1e9) | 0 };
    this.flash = Math.max(this.flash, 0.55 * strength);
    this.flashColor = '#cdd6ff';
  }

  // --- horizon ---------------------------------------------------------------------------

  drawPanorama(view, dt) {
    const { ctx, cam, pal, w } = this;
    const P = this.panorama;
    const N = P.near.length;
    const step = TAU / N;
    const half = Math.atan((w / 2 + 40) / cam.f) + step * 2;
    const i0 = Math.floor((cam.yaw - half) / step), i1 = Math.ceil((cam.yaw + half) / step);
    const hy = cam.cy;
    const layer = (arr, fill, stroke, lw, lift) => {
      ctx.beginPath();
      let first = true;
      for (let i = i0; i <= i1; i++) {
        const k = ((i % N) + N) % N;
        const rel = i * step - cam.yaw;
        const x = cam.bearingX(rel);
        const y = hy - Math.tan(arr[k] + lift) * cam.f;
        if (first) { ctx.moveTo(x, hy + 2); ctx.lineTo(x, y); first = false; } else ctx.lineTo(x, y);
      }
      ctx.lineTo(cam.bearingX(i1 * step - cam.yaw), hy + 2);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    };
    // glow band on the horizon
    const gr = this.gradients();
    ctx.fillStyle = gr.glow;
    ctx.fillRect(-w * 0.3, hy - this.h * 0.08, w * 1.6, this.h * 0.11);
    ctx.lineJoin = 'round';
    layer(P.far, mix(pal.horizonFill, pal.sky[2], 0.35), rgba(pal.horizonFar, 0.9), 1.2 * this.unit, 0);
    layer(P.near, pal.horizonFill, pal.horizon, 1.6 * this.unit, 0);
    // details: city lights, volcano glow
    if (P.lights) {
      ctx.fillStyle = pal.special;
      for (const l of P.lights) {
        const rel = angDiff(cam.yaw, l.az);
        if (Math.abs(rel) > half) continue;
        const a = 0.35 + 0.65 * ((Math.sin(this.time * l.sp + l.ph) + 1) / 2);
        ctx.globalAlpha = a * 0.8;
        const s = 1.6 * this.unit;
        ctx.fillRect(cam.bearingX(rel), hy - Math.tan(l.el) * cam.f, s, s);
      }
      ctx.globalAlpha = 1;
    }
    if (P.volcano !== undefined) this.drawEruption(P, dt, half);
    // horizon line
    ctx.strokeStyle = rgba(pal.horizon, 0.8);
    ctx.lineWidth = 1.2 * this.unit;
    ctx.beginPath(); ctx.moveTo(-w * 0.3, hy); ctx.lineTo(w * 1.3, hy); ctx.stroke();
  }

  drawEruption(P, dt, half) {
    const { ctx, cam, pal } = this;
    const az = P.volcano, top = P.volcanoTop;
    const parts = this.eruption;
    if (Math.random() < dt * 40) {
      parts.push({ a: az + (Math.random() - 0.5) * 0.01, e: top, va: (Math.random() - 0.5) * 0.04, ve: 0.05 + Math.random() * 0.1, t: 0, life: 1.5 + Math.random() * 2 });
    }
    for (const p of parts) { p.t += dt; p.a += p.va * dt; p.e += p.ve * dt; p.ve -= 0.07 * dt; }
    this.eruption = parts.filter((p) => p.t < p.life && p.e > 0);
    const rel0 = angDiff(cam.yaw, az);
    if (Math.abs(rel0) > half + 0.3) return;
    const x0 = cam.bearingX(rel0), y0 = cam.cy - Math.tan(top) * cam.f;
    const glow = ctx.createRadialGradient(x0, y0, 0, x0, y0, cam.f * 0.12);
    glow.addColorStop(0, rgba(pal.horizon, 0.5));
    glow.addColorStop(1, rgba(pal.horizon, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(x0 - cam.f * 0.12, y0 - cam.f * 0.12, cam.f * 0.24, cam.f * 0.24);
    ctx.fillStyle = pal.special;
    for (const p of this.eruption) {
      const rel = angDiff(cam.yaw, p.a);
      ctx.globalAlpha = 1 - p.t / p.life;
      const s = 2 * this.unit;
      ctx.fillRect(cam.bearingX(rel), cam.cy - Math.tan(p.e) * cam.f, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // --- ground ----------------------------------------------------------------------------

  drawGround(view) {
    const { ctx, w, h, cam, pal } = this;
    const gr = this.gradients();
    ctx.fillStyle = gr.ground;
    ctx.fillRect(-w * 0.3, cam.cy, w * 1.6, h * 1.2);
    const style = this.levelDef.ground;
    if (style === 'dots') this.drawDots(); else this.drawGrid();
    void view; void pal;
  }

  drawGrid() {
    const { ctx, cam, pal } = this;
    const g = 16, R = 256;
    const px = cam.x, pz = cam.z;
    const buckets = [[], [], [], []];
    const segs = 8, L = (2 * R) / segs;
    const near = cam.near;
    const s = cam.s, c = cam.c, cy = -cam.y;
    const addLine = (ax, az, bx, bz) => {
      // relative coordinates -> camera space
      let x1 = ax * c - az * s, z1 = ax * s + az * c;
      let x2 = bx * c - bz * s, z2 = bx * s + bz * c;
      if (z1 < near && z2 < near) return;
      if (z1 < near) { const t = (near - z1) / (z2 - z1); x1 += (x2 - x1) * t; z1 = near; }
      if (z2 < near) { const t = (near - z2) / (z1 - z2); x2 += (x1 - x2) * t; z2 = near; }
      const d = Math.hypot((ax + bx) / 2, (az + bz) / 2);
      const k = Math.min(3, Math.floor((d / R) * 4));
      buckets[k].push(cam.cx + x1 * cam.f / z1, cam.cy - cy * cam.f / z1, cam.cx + x2 * cam.f / z2, cam.cy - cy * cam.f / z2);
    };
    const startX = Math.floor((px - R) / g) * g, startZ = Math.floor((pz - R) / g) * g;
    for (let wx = startX; wx <= px + R; wx += g) {
      const rx = wx - px;
      const span = Math.sqrt(Math.max(0, R * R - rx * rx));
      for (let i = 0; i < segs; i++) {
        const a = -R + i * L, b = a + L;
        if (b < -span || a > span) continue;
        addLine(rx, Math.max(a, -span), rx, Math.min(b, span));
      }
    }
    for (let wz = startZ; wz <= pz + R; wz += g) {
      const rz = wz - pz;
      const span = Math.sqrt(Math.max(0, R * R - rz * rz));
      for (let i = 0; i < segs; i++) {
        const a = -R + i * L, b = a + L;
        if (b < -span || a > span) continue;
        addLine(Math.max(a, -span), rz, Math.min(b, span), rz);
      }
    }
    const alphas = [0.55, 0.35, 0.18, 0.07];
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1 * this.unit;
    for (let k = 0; k < 4; k++) {
      const b = buckets[k];
      if (!b.length) continue;
      ctx.globalAlpha = alphas[k];
      ctx.beginPath();
      for (let i = 0; i < b.length; i += 4) { ctx.moveTo(b[i], b[i + 1]); ctx.lineTo(b[i + 2], b[i + 3]); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawDots() {
    const { ctx, cam, pal } = this;
    const g = this.q.dots, R = 170;
    const px = cam.x, pz = cam.z;
    const startX = Math.floor((px - R) / g) * g, startZ = Math.floor((pz - R) / g) * g;
    ctx.fillStyle = pal.grid;
    const s = cam.s, c = cam.c;
    for (let wx = startX; wx <= px + R; wx += g) {
      const rx = wx - px;
      for (let wz = startZ; wz <= pz + R; wz += g) {
        const rz = wz - pz;
        const z = rx * s + rz * c;
        if (z < 1.5) continue;
        const d = Math.hypot(rx, rz);
        if (d > R) continue;
        const x = rx * c - rz * s;
        const k = cam.f / z;
        const a = 1 - d / R;
        ctx.globalAlpha = a * 0.9;
        const sz = Math.max(1, 2.2 * k * 0.06) * this.unit;
        ctx.fillRect(cam.cx + x * k - sz / 2, cam.cy + cam.y * k - sz / 2, sz, sz * 0.6);
      }
    }
    ctx.globalAlpha = 1;
  }

  // --- scene ---------------------------------------------------------------------------------

  drawScene(g, view) {
    const { ctx, cam, pal, list } = this;
    list.reset();
    const u = this.unit;
    const fog = [FAR * 0.55, FAR];
    const st = this._st || (this._st = {});
    const style = (stroke, lw, alpha = 1, fill = pal.fill, radius = 20) => {
      st.stroke = stroke; st.lw = lw * u; st.alpha = alpha; st.fill = fill; st.fog = fog; st.far = FAR; st.radius = radius;
      return st;
    };
    // obstacles
    for (const o of g.obstacles) {
      list.mesh(cam, MODELS[o.kind], o.x, 0, o.z, o.yaw, style(pal.line, 1.4, 1, pal.fill, o.r + 30));
    }
    // enemies
    for (const e of g.enemies) {
      const T = ENEMY[e.kind];
      let col = e.kind === 'boss' ? pal.boss : e.kind === 'saucer' ? pal.special : e.kind === 'missile' ? pal.missile : pal.enemy;
      if (e.hitFlash > 0) col = '#ffffff';
      let alpha = 1;
      if (e.spawnT < 1.2 && e.kind !== 'missile') {
        alpha = smoothstep(0, 1.2, e.spawnT);
        this.spawnBeam(e, col);
      }
      if ((e.kind === 'saucer') && e.life < 2) alpha = Math.max(0, e.life / 2);
      const yaw = e.kind === 'saucer' ? e.spin || 0 : e.yaw;
      const lw = e.kind === 'boss' ? 2.2 : 1.8;
      list.mesh(cam, MODELS[T.model], e.x, e.y, e.z, yaw, style(col, lw, alpha, pal.fill, e.r + 10), e.scale);
      if (e.kind === 'saucer') {
        // pulsing rim lights
        const n = 10;
        for (let i = 0; i < n; i++) {
          const a = (e.spin || 0) * 1.5 + (i / n) * TAU;
          if ((i + Math.floor(g.time * 8)) % 3) continue;
          const x = e.x + Math.sin(a) * 3.5, z = e.z + Math.cos(a) * 3.5;
          list.line(cam, x, e.y, z, x, e.y + 0.35, z, '#ffffff', alpha, 3 * u);
        }
      }
      if (e.kind === 'missile') {
        // exhaust flame
        const bx = e.x - Math.sin(e.yaw) * 3.2, bz = e.z - Math.cos(e.yaw) * 3.2;
        const fl = 1.5 + Math.random() * 1.5;
        list.line(cam, bx, e.y, bz, bx - Math.sin(e.yaw) * fl, e.y, bz - Math.cos(e.yaw) * fl, pal.special, 1, 3 * u);
      }
    }
    // power-ups
    const pcol = { shield: pal.good, rapid: pal.special, life: '#ffffff' };
    for (const p of g.powerups) {
      const blink = p.life - p.t < 5 ? (Math.sin(g.time * 18) > 0 ? 1 : 0.3) : 1;
      list.mesh(cam, MODELS.powerup, p.x, p.y, p.z, p.t * 2, style(pcol[p.kind], 2, blink, pal.fill, 4));
      list.line(cam, p.x, 0, p.z, p.x, 30, p.z, pcol[p.kind], 0.25 * blink, 2 * u);
      list.mesh(cam, MODELS.powerup, p.x, p.y, p.z, -p.t * 3, style(pcol[p.kind], 1, 0.6 * blink, null, 4), 0.5);
    }
    // shells: streaks and a bright core
    for (const s of g.shells) {
      const col = s.owner === 'player' ? pal.shot : pal.enemyShot;
      const k = 0.05;
      list.line(cam, s.x, s.y, s.z, s.x - s.vx * k, s.y, s.z - s.vz * k, col, 0.9, 3 * u);
      list.mesh(cam, MODELS.shell, s.x, s.y, s.z, g.time * 9, style(col, 2, 1, col, 2));
    }
    // debris
    const rm = this._rm || (this._rm = new Float64Array(9));
    for (const d of g.debris) {
      const a = 1 - smoothstep(d.life * 0.6, d.life, d.t);
      const col = d.kind === 'boss' ? pal.boss : d.kind === 'saucer' ? pal.special : d.kind === 'missile' ? pal.missile : pal.enemy;
      const hot = d.t < 0.25 ? '#ffffff' : col;
      rotMatrix(d.ry, d.rp, d.rr, rm);
      list.mesh(cam, d.m, d.x, d.y, d.z, d.yaw, style(hot, 1.6, a, pal.fill, 6), d.scale, rm);
    }
    // smoke and dust puffs (camera-facing rings)
    const cp = this._cp || (this._cp = new Float64Array(32 * 3));
    for (const p of g.puffs) {
      cam.toCam(p.x, p.y, p.z, cbuf);
      if (cbuf[2] < 1 || cbuf[2] > FAR) continue;
      const a = (1 - p.t / p.life) * (p.hot ? 0.7 : 0.35);
      const n = 8;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        cp[i * 3] = cbuf[0] + Math.cos(t) * p.r;
        cp[i * 3 + 1] = cbuf[1] + Math.sin(t) * p.r;
        cp[i * 3 + 2] = cbuf[2];
      }
      list.polyCam(cam, cp, n, cbuf[2], p.hot ? null : rgba(pal.fill, 0.5), p.hot ? pal.missile : pal.horizonFar, a, 1.2 * u);
    }
    // explosion rings on the ground
    for (const r of g.rings) {
      const n = 28;
      const a = 1 - r.t / r.life;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        cam.toCam(r.x + Math.sin(t) * r.r, 0.15, r.z + Math.cos(t) * r.r, cbuf);
        cp[i * 3] = cbuf[0]; cp[i * 3 + 1] = cbuf[1]; cp[i * 3 + 2] = cbuf[2];
      }
      cam.toCam(r.x, 0, r.z, cbuf);
      list.polyCam(cam, cp, n, cbuf[2] + r.r, null, pal.special, a, 2 * u);
    }
    // sparks
    const sparkCol = { player: pal.shot, enemy: pal.enemyShot, boom: pal.special, armor: '#ffffff', '#dust': pal.horizonFar };
    const keep = this.q.sparks;
    let i = 0;
    for (const s of g.sparks) {
      if (keep < 1 && (i++ % 10) >= keep * 10) continue;
      const a = 1 - s.t / s.life;
      const k = 0.03;
      list.line(cam, s.x, s.y, s.z, s.x - s.vx * k, s.y - s.vy * k, s.z - s.vz * k, sparkCol[s.type] || pal.special, a, 1.6 * u);
    }
    list.draw(ctx, this.settings.xray);
    this.drawFlashes(g);
    if (view.cockpit) this.drawCockpit(g, view);
  }

  spawnBeam(e, col) {
    const { cam, list, unit } = this;
    const h = 40 * (1 - smoothstep(0.3, 1.2, e.spawnT));
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + e.spawnT * 4;
      const x = e.x + Math.sin(a) * e.r, z = e.z + Math.cos(a) * e.r;
      list.line(cam, x, 0, z, x, h, z, col, 0.6, 1.5 * unit);
    }
  }

  drawFlashes(g) {
    const { ctx, cam } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of g.flashes) {
      cam.toCam(f.x, f.y, f.z, cbuf);
      if (!cam.project(cbuf[0], cbuf[1], cbuf[2], sbuf)) continue;
      const a = 1 - f.t / f.life;
      const r = (f.size * cam.f) / cbuf[2] * (f.fade ? a : 0.6 + f.t / f.life);
      if (r < 1) continue;
      const gr = ctx.createRadialGradient(sbuf[0], sbuf[1], 0, sbuf[0], sbuf[1], r);
      gr.addColorStop(0, rgba('#ffffff', a));
      gr.addColorStop(0.25, rgba(this.pal.special, a * 0.7));
      gr.addColorStop(1, rgba(this.pal.enemy, 0));
      ctx.fillStyle = gr;
      ctx.fillRect(sbuf[0] - r, sbuf[1] - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  /** The front of the player's tank: deck edges and the gun barrel. */
  drawCockpit(g, view) {
    const { ctx, w, h, pal } = this;
    const p = g.player;
    const u = this.unit;
    const rec = p.recoil * p.recoil;
    const bob = Math.sin(p.treadPhase * 2.2) * Math.min(1, Math.abs(p.speed) / 10) * 2 * u;
    const cx = w / 2, by = h + 4 * u + bob;
    ctx.save();
    ctx.lineJoin = 'round';
    // barrel
    const top = h * 0.84 + rec * h * 0.04 + bob;
    const bw0 = w * 0.05, bw1 = w * 0.022;
    ctx.beginPath();
    ctx.moveTo(cx - bw0, by); ctx.lineTo(cx - bw1, top); ctx.lineTo(cx + bw1, top); ctx.lineTo(cx + bw0, by);
    ctx.closePath();
    ctx.fillStyle = pal.fill;
    ctx.fill();
    ctx.strokeStyle = rgba(pal.hud, 0.85);
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - bw1 * 1.25, top + h * 0.018); ctx.lineTo(cx + bw1 * 1.25, top + h * 0.018);
    ctx.stroke();
    if (p.recoil > 0.6) {
      const r = w * 0.04 * p.recoil;
      const gr = ctx.createRadialGradient(cx, top, 0, cx, top, r);
      gr.addColorStop(0, rgba('#ffffff', 0.9));
      gr.addColorStop(1, rgba(pal.special, 0));
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = gr;
      ctx.fillRect(cx - r, top - r, 2 * r, 2 * r);
      ctx.globalCompositeOperation = 'source-over';
    }
    // hull edges in the corners
    ctx.strokeStyle = rgba(pal.hud, 0.5);
    ctx.beginPath();
    ctx.moveTo(-10, h * 0.9 + bob); ctx.lineTo(w * 0.22, h * 0.965 + bob); ctx.lineTo(w * 0.3, h + 10);
    ctx.moveTo(w + 10, h * 0.9 + bob); ctx.lineTo(w * 0.78, h * 0.965 + bob); ctx.lineTo(w * 0.7, h + 10);
    ctx.stroke();
    ctx.restore();
    void view;
  }

  // --- weather -----------------------------------------------------------------------------

  drawWeather(g, view, dt) {
    const kind = this.levelDef.weather;
    if (this.lightning) this.lightning.t += dt;
    if (kind === 'none' || kind === 'aurora') return;
    const { ctx, cam, pal } = this;
    const parts = this.weatherParts;
    const n = this.q.weather;
    const B = 70;
    const cfg = {
      snow:   { vy: -3,  drift: 1.2, col: pal.weather, size: 2,   a: 0.8 },
      rain:   { vy: -38, drift: 0.5, col: pal.weather, size: 1,   a: 0.45, streak: true },
      ash:    { vy: -1.2, drift: 1.5, col: pal.weather, size: 1.8, a: 0.55 },
      dust:   { vy: -0.2, drift: 5,  col: pal.weather, size: 1.4, a: 0.35 },
      embers: { vy: 2.5, drift: 1.6, col: pal.weather, size: 1.8, a: 0.9 },
    }[kind];
    if (!cfg) return;
    while (parts.length < n) {
      parts.push({ x: (Math.random() - 0.5) * 2 * B, y: Math.random() * 30, z: (Math.random() - 0.5) * 2 * B, ph: Math.random() * TAU });
    }
    ctx.save();
    ctx.fillStyle = cfg.col;
    ctx.strokeStyle = cfg.col;
    ctx.lineWidth = this.unit;
    const t = this.time;
    if (cfg.streak) ctx.beginPath();
    for (const p of parts) {
      p.y += cfg.vy * dt;
      p.x += Math.sin(t * 0.7 + p.ph) * cfg.drift * dt + (kind === 'dust' ? cfg.drift * dt : 0);
      if (p.y < 0) p.y += 30;
      if (p.y > 30) p.y -= 30;
      // keep the particles in a box around the camera
      const rx = wrapBox(p.x + 0 - 0, B), rz = wrapBox(p.z, B);
      const wx = cam.x + rx - (cam.x % (2 * B)), wz = cam.z + rz - (cam.z % (2 * B));
      cam.toCam(wx, p.y, wz, cbuf);
      if (cbuf[2] < 1) continue;
      const k = cam.f / cbuf[2];
      const x = cam.cx + cbuf[0] * k, y = cam.cy - cbuf[1] * k;
      const a = cfg.a * (1 - cbuf[2] / (B * 1.4));
      if (a <= 0) continue;
      if (cfg.streak) {
        ctx.moveTo(x, y); ctx.lineTo(x + k * 0.05, y + k * 1.3);
      } else {
        ctx.globalAlpha = a;
        const s = Math.max(1, cfg.size * k * 0.03) * this.unit;
        ctx.fillRect(x, y, s, s);
      }
    }
    if (cfg.streak) { ctx.globalAlpha = cfg.a; ctx.stroke(); }
    ctx.restore();
    void g; void view;
  }

  // --- cracked glass, static, boot -----------------------------------------------------------

  /** Starts the cracked-screen effect at a point (fractions of the screen). */
  crack(fx = 0.5, fy = 0.5) {
    const r = rng((Math.random() * 1e9) | 0);
    const lines = [];
    const ox = this.w * fx, oy = this.h * fy;
    const L = Math.hypot(this.w, this.h);
    const branch = (x, y, a, len, depth) => {
      const pts = [x, y];
      let cx = x, cy = y;
      const steps = 6 + Math.floor(r() * 6);
      for (let i = 0; i < steps; i++) {
        a += (r() - 0.5) * 0.7;
        const d = (len / steps) * (0.6 + r() * 0.8);
        cx += Math.cos(a) * d; cy += Math.sin(a) * d;
        pts.push(cx, cy);
        if (depth < 2 && r() < 0.22) branch(cx, cy, a + (r() < 0.5 ? -1 : 1) * r.range(0.5, 1.2), len * 0.45, depth + 1);
      }
      lines.push({ pts, depth });
    };
    const n = 9 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) branch(ox, oy, (i / n) * TAU + r() * 0.4, L * r.range(0.3, 0.7), 0);
    // concentric rings around the impact
    const rings = [];
    for (let k = 1; k <= 3; k++) {
      const pts = [];
      const rad = L * 0.035 * k * k;
      const m = 14;
      for (let i = 0; i <= m; i++) {
        const a = (i / m) * TAU;
        const rr = rad * (0.8 + r() * 0.4);
        pts.push(ox + Math.cos(a) * rr, oy + Math.sin(a) * rr);
      }
      rings.push({ pts, depth: 1 });
    }
    this.cracks = { lines: lines.concat(rings), t: 0, ox, oy };
  }

  clearCracks() { this.cracks = null; }

  drawCracks() {
    const { ctx, pal } = this;
    const c = this.cracks;
    c.t += 1 / 60;
    const grow = Math.min(1, c.t / 0.35);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.lineJoin = 'miter';
    for (const l of c.lines) {
      const n = l.pts.length / 2;
      const m = Math.max(2, Math.ceil(n * grow));
      ctx.strokeStyle = l.depth === 0 ? '#ffffff' : pal.hud;
      ctx.globalAlpha = l.depth === 0 ? 0.95 : 0.6;
      ctx.lineWidth = (l.depth === 0 ? 2 : 1.2) * this.unit;
      ctx.beginPath();
      ctx.moveTo(l.pts[0], l.pts[1]);
      for (let i = 1; i < m; i++) ctx.lineTo(l.pts[i * 2], l.pts[i * 2 + 1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const gr = ctx.createRadialGradient(c.ox, c.oy, 0, c.ox, c.oy, this.w * 0.08);
    gr.addColorStop(0, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(c.ox - this.w * 0.08, c.oy - this.w * 0.08, this.w * 0.16, this.w * 0.16);
    ctx.restore();
  }

  drawStatic(t) {
    const { ctx, w, h } = this;
    const a = smoothstep(1.2, 2.6, t);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a * 0.5;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = a * 0.35;
    ctx.fillStyle = '#ffffff';
    const n = 220;
    for (let i = 0; i < n; i++) {
      const y = Math.random() * h;
      ctx.fillRect(Math.random() * w, y, Math.random() * w * 0.2, this.unit);
    }
    ctx.restore();
  }

  drawBoot(t) {
    const { ctx, w, h, pal } = this;
    const y = h * smoothstep(0, 1, t);
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.globalAlpha = 1 - smoothstep(0.6, 1, t) * 0.3;
    ctx.fillRect(0, y, w, h - y);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.hud;
    ctx.lineWidth = 2 * this.unit;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.restore();
  }

  // --- bloom ---------------------------------------------------------------------------------

  bloom(strength) {
    const { ctx, w, h, bloomA, bloomB } = this;
    const a = bloomA.getContext('2d'), b = bloomB.getContext('2d');
    a.globalCompositeOperation = 'copy';
    if (this.filterOK) a.filter = `blur(${this.q.bloom > 1 ? 3 : 2}px)`;
    a.drawImage(this.canvas, 0, 0, bloomA.width, bloomA.height);
    if (this.filterOK) a.filter = 'none';
    b.globalCompositeOperation = 'copy';
    if (this.filterOK) b.filter = 'blur(3px)';
    b.drawImage(bloomA, 0, 0, bloomB.width, bloomB.height);
    if (this.filterOK) b.filter = 'none';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 * strength;
    ctx.drawImage(bloomA, 0, 0, w, h);
    ctx.globalAlpha = 0.7 * strength;
    ctx.drawImage(bloomB, 0, 0, w, h);
    ctx.restore();
  }

  // --- HUD -------------------------------------------------------------------------------------

  drawHud(g, view) {
    const { ctx, w, h, pal } = this;
    const u = this.unit;
    ctx.save();
    ctx.lineCap = 'round';
    const rel = g.relative();
    const inSights = this.drawReticle(g, rel, view);
    this.drawRadar(g, rel, view);
    this.drawIndicators(g, rel);
    // shield ring around the edges
    const p = g.player;
    if (p.shield > 0) {
      ctx.strokeStyle = rgba(pal.good, 0.25 + 0.1 * Math.sin(g.time * 4));
      ctx.lineWidth = 4 * u * p.shield;
      ctx.strokeRect(4 * u, 4 * u, w - 8 * u, h - 8 * u);
    }
    if (p.invuln > 0 && p.alive && g.state === 'play') {
      ctx.strokeStyle = rgba(pal.hud, (Math.sin(g.time * 20) > 0 ? 0.3 : 0.1));
      ctx.lineWidth = 2 * u;
      ctx.strokeRect(10 * u, 10 * u, w - 20 * u, h - 20 * u);
    }
    ctx.restore();
    return inSights;
  }

  drawReticle(g, rel, view) {
    const { ctx, w, h, cam, pal } = this;
    const u = this.unit;
    const cx = w / 2, cy = cam.cy - h * 0.02;
    let target = null;
    for (const r of rel) {
      const width = Math.atan2(r.e.r * 0.9, r.dist);
      if (Math.abs(r.rel) < Math.max(0.02, width) && r.dist < PLAYER.range && (!target || r.dist < target.dist)) target = r;
    }
    this.target = target;
    const lock = !!target;
    const col = lock ? pal.danger : pal.hud;
    const s = Math.min(w, h) * 0.07;
    const pulse = lock ? 1 + Math.sin(g.time * 18) * 0.06 : 1;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6 * u;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    // the classic split sights: two horizontal bars with end ticks
    const a = s * pulse, gap = s * 0.35;
    ctx.moveTo(cx - a * 2, cy); ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + a * 2, cy);
    ctx.moveTo(cx - a * 2, cy - a * 0.3); ctx.lineTo(cx - a * 2, cy + a * 0.3);
    ctx.moveTo(cx + a * 2, cy - a * 0.3); ctx.lineTo(cx + a * 2, cy + a * 0.3);
    // vertical ticks
    ctx.moveTo(cx, cy - a * 1.4); ctx.lineTo(cx, cy - a * 0.7);
    ctx.moveTo(cx, cy + a * 0.7); ctx.lineTo(cx, cy + a * 1.4);
    // range marks
    for (let i = 1; i <= 3; i++) {
      const y = cy + a * 0.7 + i * a * 0.25;
      ctx.moveTo(cx - a * 0.12 * (4 - i), y); ctx.lineTo(cx + a * 0.12 * (4 - i), y);
    }
    ctx.stroke();
    if (lock) {
      // brackets around the target
      cam.toCam(target.e.x, target.e.y + target.e.top * 0.5, target.e.z, cbuf);
      if (cam.project(cbuf[0], cbuf[1], cbuf[2], sbuf)) {
        const r = Math.max(10 * u, (target.e.r * 1.3 * cam.f) / cbuf[2]);
        const k = r * 0.35;
        ctx.beginPath();
        for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const x = sbuf[0] + dx * r, y = sbuf[1] + dy * r;
          ctx.moveTo(x, y - dy * k); ctx.lineTo(x, y); ctx.lineTo(x - dx * k, y);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // reload bar under the sights
    const p = g.player;
    if (p.reload > 0) {
      const full = (p.rapid > 0 ? PLAYER.rapid : PLAYER.reload) / g.diff.reload;
      const f = 1 - p.reload / full;
      ctx.fillStyle = rgba(pal.hud, 0.6);
      ctx.fillRect(cx - s * 0.6, cy + s * 1.65, s * 1.2 * f, 2 * u);
    }
    void view;
    return lock;
  }

  /** Arrows at the screen edge pointing to enemies outside the view. */
  drawIndicators(g, rel) {
    const { ctx, w, h, cam, pal } = this;
    const u = this.unit;
    const half = Math.atan((w / 2) / cam.f);
    for (const r of rel) {
      if (Math.abs(r.rel) < half * 0.95 || r.dist > 260) continue;
      if (r.e.kind === 'saucer') continue;
      const left = r.rel < 0;
      const x = left ? 18 * u : w - 18 * u;
      const y = cam.cy + clamp(r.rel / Math.PI, -1, 1) * 0 + (Math.abs(r.rel) > Math.PI * 0.6 ? h * 0.12 : 0);
      const near = 1 - clamp(r.dist / 260, 0, 1);
      const col = r.e.kind === 'missile' ? pal.missile : pal.danger;
      ctx.fillStyle = rgba(col, 0.35 + 0.6 * near * (r.e.kind === 'missile' && Math.sin(g.time * 16) > 0 ? 1 : 0.8));
      const s = (8 + 8 * near) * u;
      ctx.beginPath();
      if (left) { ctx.moveTo(x, y); ctx.lineTo(x + s, y - s * 0.7); ctx.lineTo(x + s, y + s * 0.7); }
      else { ctx.moveTo(x, y); ctx.lineTo(x - s, y - s * 0.7); ctx.lineTo(x - s, y + s * 0.7); }
      ctx.fill();
    }
  }

  radarGeometry() {
    const { w, h } = this;
    const R = clamp(Math.min(w, h) * 0.13, 46 * this.unit, 120 * this.unit);
    // in portrait the HUD text takes the top corners: the radar goes below it
    const top = h > w * 1.2 ? 132 * this.dpr : Math.max(10, h * 0.02);
    return { x: w / 2, y: R + top + this.safeTop * this.dpr, R };
  }

  drawRadar(g, rel, view) {
    const { ctx, pal } = this;
    const u = this.unit;
    const { x, y, R } = this.radarGeometry();
    const range = this.settings.radarRange;
    const t = g.time;
    const sweep = (t * 2.4) % TAU; // 0 = up (ahead), clockwise
    ctx.save();
    // glass
    ctx.fillStyle = rgba(pal.fill, 0.75);
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(pal.hud, 0.9);
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();
    ctx.strokeStyle = rgba(pal.hud, 0.25);
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.arc(x, y, R * 0.5, 0, TAU);
    ctx.moveTo(x - R, y); ctx.lineTo(x + R, y);
    ctx.moveTo(x, y - R); ctx.lineTo(x, y + R);
    ctx.stroke();
    // field of view wedge
    const half = this.cam.fov / 2;
    ctx.strokeStyle = rgba(pal.hud, 0.45);
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(-half) * R, y - Math.cos(-half) * R); ctx.lineTo(x, y);
    ctx.lineTo(x + Math.sin(half) * R, y - Math.cos(half) * R);
    ctx.stroke();
    // sweep with a fading tail
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.clip();
    const tail = 0.9;
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const a0 = sweep - (tail * (i + 1)) / steps, a1 = sweep - (tail * i) / steps;
      ctx.fillStyle = rgba(pal.hud, 0.22 * (1 - i / steps));
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.arc(x, y, R, a0 - Math.PI / 2, a1 - Math.PI / 2);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = pal.hud;
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(sweep) * R, y - Math.cos(sweep) * R); ctx.stroke();
    ctx.restore();
    // blips
    for (const r of rel) {
      if (r.dist > range) {
        // far contacts sit on the rim
        if (r.dist > range * 1.6 || r.e.kind === 'saucer') continue;
      }
      const d = Math.min(r.dist, range) / range * R * 0.95;
      const bx = x + Math.sin(r.rel) * d, by = y - Math.cos(r.rel) * d;
      let age = ((sweep - ((r.rel + TAU) % TAU)) + TAU) % TAU;
      let a = Math.exp(-age * 1.1);
      const k = r.e.kind;
      if (k === 'missile') a = Math.sin(t * 14) > 0 ? 1 : 0.4;
      const col = k === 'missile' ? pal.missile : k === 'saucer' ? pal.special : k === 'boss' ? pal.boss : pal.danger;
      ctx.fillStyle = rgba(col, 0.25 + 0.75 * a);
      const s = (k === 'boss' ? 4.5 : 3) * u * (r.dist > range ? 0.7 : 1);
      ctx.beginPath(); ctx.arc(bx, by, s, 0, TAU); ctx.fill();
    }
    // power-ups as small diamonds
    const p = g.player;
    for (const pu of g.powerups) {
      const dx = wrap(pu.x - p.x), dz = wrap(pu.z - p.z);
      const dist = Math.hypot(dx, dz);
      if (dist > range) continue;
      const rr = angDiff(p.yaw, Math.atan2(dx, dz));
      const d = dist / range * R * 0.95;
      const bx = x + Math.sin(rr) * d, by = y - Math.cos(rr) * d;
      ctx.fillStyle = pal.good;
      ctx.beginPath(); ctx.moveTo(bx, by - 3 * u); ctx.lineTo(bx + 3 * u, by); ctx.lineTo(bx, by + 3 * u); ctx.lineTo(bx - 3 * u, by); ctx.fill();
    }
    // own tank
    ctx.fillStyle = pal.hud;
    ctx.beginPath(); ctx.moveTo(x, y - 4 * u); ctx.lineTo(x + 3 * u, y + 3 * u); ctx.lineTo(x - 3 * u, y + 3 * u); ctx.fill();
    // compass strip below
    this.drawCompass(x, y + R + 8 * u, R * 1.6, g.player.yaw);
    ctx.restore();
    void view;
  }

  drawCompass(cx, y, width, yaw) {
    const { ctx, pal } = this;
    const u = this.unit;
    const span = Math.PI * 0.6;
    ctx.save();
    ctx.font = `${Math.round(9 * u)}px Orbitron, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.strokeStyle = rgba(pal.hud, 0.6);
    ctx.fillStyle = rgba(pal.hud, 0.9);
    ctx.lineWidth = u;
    ctx.beginPath();
    const names = [N_('N'), N_('NE'), N_('E'), N_('SE'), N_('S'), N_('SW'), N_('W'), N_('NW')];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const d = angDiff(yaw, a);
      if (Math.abs(d) > span / 2) continue;
      const x = cx + (d / (span / 2)) * (width / 2);
      const major = i % 3 === 0;
      ctx.moveTo(x, y); ctx.lineTo(x, y + (major ? 6 : 3) * u);
      if (major) {
        ctx.globalAlpha = 1 - Math.abs(d) / (span / 2);
        ctx.fillText(t(names[i / 3]), x, y + 8 * u);
        ctx.globalAlpha = 1;
      }
    }
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, y - 2 * u); ctx.lineTo(cx - 3 * u, y - 6 * u); ctx.lineTo(cx + 3 * u, y - 6 * u); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

Renderer.prototype.safeTop = 0;

function wrapBox(v, B) {
  const s = 2 * B;
  v = ((v + B) % s + s) % s;
  return v - B;
}

// --- panoramas ------------------------------------------------------------------------------------

/**
 * Builds the horizon silhouettes of a level: two layers of elevation angles
 * (radians), one sample per half degree, plus decorations.
 */
function buildPanorama(kind, r) {
  const N = 720;
  const near = new Float32Array(N), far = new Float32Array(N);
  const waves = (arr, amp, base, octaves) => {
    const ph = Array.from({ length: octaves }, () => r() * TAU);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      let v = 0;
      for (let o = 0; o < octaves; o++) {
        const f = 2 + o * 3;
        v += Math.abs(Math.sin(a * f + ph[o])) / (o + 1);
      }
      arr[i] = base + amp * v;
    }
  };
  const out = { near, far };
  switch (kind) {
    case 'mountains':
    case 'volcano': {
      waves(far, 0.03, 0.012, 5);
      waves(near, 0.024, 0.004, 6);
      // sharpen peaks
      for (let i = 0; i < N; i++) near[i] = Math.pow(near[i] / 0.07, 1.6) * 0.07;
      if (kind === 'volcano') {
        const c = Math.floor(r() * N);
        out.volcano = (c / N) * TAU;
        const width = 60, top = 0.11;
        for (let k = -width; k <= width; k++) {
          const i = (c + k + N) % N;
          const t = 1 - Math.abs(k) / width;
          let v = top * Math.pow(t, 0.9);
          if (Math.abs(k) < 6) v = top * 0.93; // crater rim notch
          near[i] = Math.max(near[i], v);
        }
        out.volcanoTop = top * 0.93;
      }
      break;
    }
    case 'mesas': {
      waves(far, 0.015, 0.01, 3);
      let i = 0;
      while (i < N) {
        const w = 10 + Math.floor(r() * 50), gap = 6 + Math.floor(r() * 40);
        const hgt = 0.02 + r() * 0.05;
        for (let k = 0; k < w && i + k < N; k++) {
          const edge = Math.min(k, w - k);
          near[i + k] = edge < 4 ? hgt * (edge / 4) : hgt;
        }
        for (let k = 0; k < gap && i + w + k < N; k++) near[i + w + k] = 0.004;
        i += w + gap;
      }
      break;
    }
    case 'craters': {
      waves(far, 0.012, 0.006, 4);
      for (let i = 0; i < N; i++) near[i] = 0.004 + 0.008 * Math.abs(Math.sin(i * 0.05));
      for (let k = 0; k < 9; k++) {
        const c = Math.floor(r() * N), w = 15 + Math.floor(r() * 30), hgt = 0.015 + r() * 0.02;
        for (let j = -w; j <= w; j++) {
          const i = (c + j + N) % N;
          const t = Math.abs(j) / w;
          const v = t > 0.7 ? hgt * (1 - (t - 0.7) / 0.3) : hgt * (0.6 + 0.4 * t / 0.7);
          near[i] = Math.max(near[i], v);
        }
      }
      break;
    }
    case 'ice': {
      waves(far, 0.04, 0.01, 4);
      for (let i = 0; i < N; i++) near[i] = 0.006;
      let i = 0;
      while (i < N) {
        const w = 4 + Math.floor(r() * 14), hgt = 0.01 + r() * 0.06;
        for (let k = 0; k < w && i + k < N; k++) near[i + k] = Math.max(near[i + k], hgt * (1 - Math.abs(k - w / 2) / (w / 2)));
        i += Math.floor(w * (0.5 + r()));
      }
      break;
    }
    case 'city': {
      waves(far, 0.01, 0.006, 3);
      out.lights = [];
      let i = 0;
      while (i < N) {
        const w = 3 + Math.floor(r() * 9), hgt = 0.012 + r() * r() * 0.09;
        for (let k = 0; k < w && i + k < N; k++) near[i + k] = hgt;
        for (let k = 0; k < w * hgt * 60; k++) {
          out.lights.push({ az: ((i + r() * w) / N) * TAU, el: r() * hgt * 0.95, sp: 0.2 + r() * 1.5, ph: r() * TAU });
        }
        if (r() < 0.15 && i + 1 < N) near[i + 1] = hgt + 0.03; // antenna
        i += w + Math.floor(r() * 3);
      }
      break;
    }
    case 'spires': {
      waves(far, 0.02, 0.008, 4);
      for (let i = 0; i < N; i++) near[i] = 0.005 + 0.004 * Math.sin(i * 0.1);
      for (let k = 0; k < 40; k++) {
        const c = Math.floor(r() * N), w = 2 + Math.floor(r() * 4), hgt = 0.03 + r() * 0.1;
        for (let j = -w; j <= w; j++) {
          const i = (c + j + N) % N;
          near[i] = Math.max(near[i], hgt * (1 - Math.abs(j) / (w + 0.5)));
        }
      }
      break;
    }
    case 'station': {
      for (let i = 0; i < N; i++) far[i] = 0.004;
      out.lights = [];
      let i = 0;
      while (i < N) {
        const w = 6 + Math.floor(r() * 20), hgt = 0.008 + r() * 0.04;
        const step = r() < 0.5;
        for (let k = 0; k < w && i + k < N; k++) near[i + k] = step && k > w / 3 && k < (2 * w) / 3 ? hgt * 1.6 : hgt;
        for (let k = 0; k < 4; k++) out.lights.push({ az: ((i + r() * w) / N) * TAU, el: hgt * r(), sp: 2 + r() * 3, ph: r() * TAU });
        if (r() < 0.3 && i + 2 < N) { near[i + 2] = hgt + 0.05; far[i + 2] = 0.004; }
        i += w + Math.floor(r() * 8);
      }
      break;
    }
    default:
      waves(far, 0.03, 0.01, 4);
      waves(near, 0.02, 0.004, 5);
  }
  return out;
}
