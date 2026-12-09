// Sound effects, synthesised with the Web Audio API (no sound files).
//
// Graph: sources -> sfx bus / music bus -> master -> compressor -> speakers.
// The context is created on the first user gesture (browsers keep audio
// muted until then).

export class Sound {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.6, sfx: 0.8 };
    this.on = { music: true, sounds: true };
    this.listeners = [];
  }

  /** Creates or resumes the audio context; call from a user gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.knee.value = 12;
      this.comp.ratio.value = 4;
      this.comp.attack.value = 0.004;
      this.comp.release.value = 0.2;
      this.master = ctx.createGain();
      this.master.connect(this.comp).connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
      for (const f of this.listeners) f(ctx);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  /** Runs f(ctx) once the context exists. */
  onReady(f) { if (this.ctx) f(this.ctx); else this.listeners.push(f); }

  setVolumes(v) { Object.assign(this.vol, v); this.apply(); }
  setEnabled(v) { Object.assign(this.on, v); this.apply(); }

  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.on.sounds ? this.vol.sfx : 0, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.on.music ? this.vol.music * 0.7 : 0, t, 0.1);
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  // --- building blocks --------------------------------------------------------------------

  out(pan = 0, gain = 1) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p).connect(this.sfx);
    } else g.connect(this.sfx);
    return g;
  }

  osc(type, f0, f1, t0, dur, dest, gain = 0.3, attack = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  noiseBurst(t0, dur, dest, gain, type = 'lowpass', f0 = 4000, f1 = 200, q = 0.7) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t0, Math.random() * 1.5);
    s.stop(t0 + dur + 0.05);
  }

  // --- effects -------------------------------------------------------------------------------

  /**
   * Plays a named effect. o: { pan (-1..1), dist (metres), power }.
   */
  play(name, o = {}) {
    if (!this.ctx || !this.on.sounds || this.ctx.state !== 'running') return;
    const c = this.ctx;
    const t = c.currentTime + 0.005;
    const near = o.dist !== undefined ? Math.max(0.12, 1 - o.dist / 320) : 1;
    const out = this.out(o.pan || 0, near);
    const p = o.power || 1;
    switch (name) {
      case 'fire':
        this.noiseBurst(t, 0.35, out, 0.55, 'bandpass', 1800, 180, 1.2);
        this.osc('square', 260, 50, t, 0.28, out, 0.16);
        this.osc('sine', 120, 38, t, 0.3, out, 0.5);
        break;
      case 'enemyFire':
        this.noiseBurst(t, 0.3, out, 0.4, 'bandpass', 1100, 150, 1.4);
        this.osc('sawtooth', 180, 45, t, 0.25, out, 0.1);
        break;
      case 'explode':
        this.noiseBurst(t, 1.3 * p, out, 0.8, 'lowpass', 3000, 60, 0.8);
        this.noiseBurst(t + 0.04, 0.5, out, 0.35, 'highpass', 3000, 1200, 0.5);
        this.osc('sine', 90, 24, t, 0.9 * p, out, 0.8);
        for (let i = 0; i < 5 * p; i++) this.noiseBurst(t + 0.1 + Math.random() * 0.6 * p, 0.05, out, 0.25, 'bandpass', 2500, 900, 3);
        break;
      case 'armor':
        this.osc('triangle', 1240, 1180, t, 0.4, out, 0.25);
        this.osc('triangle', 1873, 1800, t, 0.3, out, 0.18);
        this.osc('sine', 3150, 3000, t, 0.15, out, 0.1);
        this.noiseBurst(t, 0.08, out, 0.4, 'highpass', 5000, 3000, 0.7);
        break;
      case 'ricochet':
        this.osc('sine', 2600 + Math.random() * 800, 500, t, 0.3, out, 0.15);
        this.noiseBurst(t, 0.12, out, 0.3, 'bandpass', 3000, 1500, 2);
        break;
      case 'blocked':
        this.osc('square', 80, 55, t, 0.18, out, 0.2);
        this.noiseBurst(t, 0.15, out, 0.3, 'lowpass', 600, 100, 1);
        break;
      case 'spawn':
        this.osc('sine', 1500, 1500, t, 0.09, out, 0.12);
        this.osc('sine', 1500, 1500, t + 0.16, 0.09, out, 0.05);
        this.osc('triangle', 180, 720, t + 0.05, 0.7, out, 0.06, 0.3);
        break;
      case 'missile':
        for (let i = 0; i < 4; i++) this.osc('square', i % 2 ? 660 : 880, i % 2 ? 660 : 880, t + i * 0.16, 0.13, out, 0.1);
        break;
      case 'saucer':
        this.osc('sine', 600, 1200, t, 0.5, out, 0.1, 0.1);
        break;
      case 'powerup':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.osc('triangle', f, f, t + i * 0.06, 0.25, out, 0.2));
        this.osc('sine', 2093, 2093, t + 0.3, 0.4, out, 0.08);
        break;
      case 'shieldHit':
        this.osc('sawtooth', 300, 80, t, 0.45, out, 0.25);
        this.noiseBurst(t, 0.4, out, 0.4, 'bandpass', 900, 300, 4);
        this.osc('sine', 1600, 400, t, 0.3, out, 0.15);
        break;
      case 'death': {
        // glass and metal
        for (let i = 0; i < 18; i++) {
          this.noiseBurst(t + Math.random() * 0.45, 0.04 + Math.random() * 0.1, out, 0.35, 'bandpass', 5000 + Math.random() * 4000, 3000, 6);
        }
        this.noiseBurst(t, 2.2, out, 0.9, 'lowpass', 1500, 40, 0.8);
        this.osc('sine', 70, 20, t, 1.6, out, 0.9);
        this.osc('sawtooth', 400, 40, t + 0.1, 1.8, out, 0.12);
        break;
      }
      case 'thunder':
        this.noiseBurst(t + 0.3 + Math.random() * 0.6, 2.8, out, 0.8, 'lowpass', 400, 40, 0.5);
        this.noiseBurst(t + 0.25, 0.4, out, 0.4, 'lowpass', 2500, 300, 0.5);
        break;
      case 'bossSpawn':
        this.osc('sawtooth', 55, 52, t, 2.2, out, 0.35, 0.6);
        this.osc('sawtooth', 55.6, 52.5, t, 2.2, out, 0.35, 0.6);
        this.osc('sawtooth', 82.5, 78, t + 0.5, 1.8, out, 0.2, 0.5);
        break;
      case 'respawn':
        this.osc('sawtooth', 110, 880, t, 0.9, out, 0.08, 0.2);
        this.osc('sine', 220, 1760, t, 0.9, out, 0.12, 0.2);
        break;
      case 'clear':
        [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => {
          this.osc('square', f, f, t + i * 0.11, 0.3, out, 0.08);
          this.osc('triangle', f / 2, f / 2, t + i * 0.11, 0.3, out, 0.12);
        });
        break;
      case 'gameOver':
        [392, 349, 311, 262, 196].forEach((f, i) => this.osc('sawtooth', f, f * 0.98, t + i * 0.32, 0.5, out, 0.09, 0.02));
        break;
      case 'victory':
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => {
          this.osc('square', f, f, t + i * 0.14, 0.4, out, 0.07);
          this.osc('triangle', f / 2, f / 2, t + i * 0.14, 0.45, out, 0.14);
        });
        break;
      case 'tally':
        this.osc('square', 1400, 1400, t, 0.04, out, 0.05);
        break;
      case 'ui':
        this.osc('square', 880, 880, t, 0.05, out, 0.05);
        break;
      case 'uiMove':
        this.osc('sine', 660, 700, t, 0.06, out, 0.08);
        break;
      case 'uiBack':
        this.osc('sine', 500, 330, t, 0.1, out, 0.08);
        break;
      case 'start':
        this.osc('sawtooth', 220, 880, t, 0.5, out, 0.08, 0.05);
        this.osc('square', 440, 440, t + 0.15, 0.3, out, 0.06);
        this.osc('square', 880, 880, t + 0.3, 0.4, out, 0.06);
        break;
      case 'pause':
        this.osc('sine', 700, 350, t, 0.15, out, 0.1);
        break;
    }
  }

  // --- continuous sounds ------------------------------------------------------------------

  /** Engine drone; speed in m/s, active false to silence. */
  engine(speed, turn, active) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.eng) {
      const g = c.createGain(); g.gain.value = 0;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 3;
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 40;
      const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 20.5;
      const lfo = c.createOscillator(); lfo.frequency.value = 9;
      const lg = c.createGain(); lg.gain.value = 40;
      lfo.connect(lg).connect(f.frequency);
      o1.connect(f); o2.connect(f); f.connect(g).connect(this.sfx);
      o1.start(); o2.start(); lfo.start();
      this.eng = { g, f, o1, o2, lfo };
    }
    const t = c.currentTime;
    const s = Math.min(1, Math.abs(speed) / 17 + Math.abs(turn) * 0.4);
    this.eng.o1.frequency.setTargetAtTime(38 + s * 34, t, 0.15);
    this.eng.o2.frequency.setTargetAtTime(19 + s * 17.2, t, 0.15);
    this.eng.lfo.frequency.setTargetAtTime(6 + s * 14, t, 0.2);
    this.eng.f.frequency.setTargetAtTime(160 + s * 380, t, 0.15);
    this.eng.g.gain.setTargetAtTime(active ? 0.05 + s * 0.09 : 0, t, 0.12);
  }

  /** Saucer hum: level 0..1 (0 = off), pan -1..1. */
  hum(level, pan) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.hm) {
      const g = c.createGain(); g.gain.value = 0;
      const p = c.createStereoPanner ? c.createStereoPanner() : null;
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 520;
      const l = c.createOscillator(); l.frequency.value = 7;
      const lg = c.createGain(); lg.gain.value = 120;
      l.connect(lg).connect(o.frequency);
      o.connect(g);
      if (p) g.connect(p).connect(this.sfx); else g.connect(this.sfx);
      o.start(); l.start();
      this.hm = { g, p };
    }
    const t = c.currentTime;
    this.hm.g.gain.setTargetAtTime(level * 0.06, t, 0.1);
    if (this.hm.p) this.hm.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  }

  /** Silences the continuous sounds (pause, menus). */
  quiet() { this.engine(0, 0, false); this.hum(0, 0); }
}
