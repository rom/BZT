// Procedural background music: a small step sequencer with synthesised
// drums, bass, pad, arpeggio and lead. Every level has a song descriptor
// (levels.js: tempo, root, scale, chord progression, style, seed); the notes
// are generated from it with a seeded random generator, so each level always
// has its own tune.

import { rng } from './rng.js';

const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

// Per style: drum patterns (16 steps; strings of x/.), instruments and mix.
const STYLES = {
  drive:      { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: '8oct', arp: false, pad: 0.5, lead: 'saw',    leadDensity: 0.55, delay: 0.25 },
  march:      { kick: 'x...x...x...x...', snare: '....x.......x.xx', hat: '..x...x...x...x.', bass: 'root5', arp: false, pad: 0.4, lead: 'square', leadDensity: 0.5, delay: 0.15 },
  ambient:    { kick: 'x...............', snare: '................', hat: '..x...x...x...xx', bass: 'long',  arp: 'slow', pad: 0.9, lead: 'sine',  leadDensity: 0.25, delay: 0.45 },
  arp:        { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: '8oct', arp: 'fast', pad: 0.5, lead: 'square', leadDensity: 0.35, delay: 0.3 },
  boss:       { kick: 'x.x.x...x.x.x..x', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', bass: '16',   arp: false, pad: 0.35, lead: 'saw',   leadDensity: 0.6, delay: 0.2, stabs: true },
  synthwave:  { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: '8oct', arp: 'fast', pad: 0.8, lead: 'saw',    leadDensity: 0.45, delay: 0.4 },
  industrial: { kick: 'x..x..x.x..x....', snare: '....x.......x..x', hat: '.xx..xx..xx..xx.', bass: '16acc', arp: false, pad: 0.3, lead: 'square', leadDensity: 0.4, delay: 0.25 },
  title:      { kick: 'x.........x.....', snare: '........x.......', hat: '..x...x...x...x.', bass: 'long', arp: 'fast', pad: 0.8, lead: 'saw',    leadDensity: 0.35, delay: 0.45 },
};

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Turns a descriptor into four-bar patterns of notes (MIDI numbers). */
export function compose(desc) {
  const r = rng(desc.seed || 1);
  const scale = SCALES[desc.scale] || SCALES.minor;
  const style = STYLES[desc.style] || STYLES.drive;
  const root = desc.root;
  const deg = (d, oct = 0) => {
    const n = scale.length;
    const o = Math.floor(d / n);
    return root + scale[((d % n) + n) % n] + 12 * (o + oct);
  };
  const bars = desc.prog.length; // one chord per bar
  const chords = desc.prog.map((d) => [deg(d), deg(d + 2), deg(d + 4)]);

  // lead: two-bar motif, repeated with a varied ending, then a B section
  const rhythm = () => {
    const steps = new Array(32).fill(false);
    for (let i = 0; i < 32; i++) {
      const strong = i % 4 === 0 ? 1 : i % 2 === 0 ? 0.6 : 0.25;
      steps[i] = r() < style.leadDensity * strong * 1.3;
    }
    steps[0] = true;
    return steps;
  };
  const melody = (rh, chordOf, start) => {
    const out = [];
    let d = start;
    for (let i = 0; i < 32; i++) {
      if (!rh[i]) { out.push(null); continue; }
      const step = r.pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]);
      d = Math.max(-2, Math.min(9, d + step));
      // land on a chord tone on strong beats
      if (i % 8 === 0) {
        const ch = chordOf(i);
        const choices = [ch, ch + 2, ch + 4, ch + 7];
        d = choices.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a));
      }
      let len = 1;
      while (i + len < 32 && !rh[i + len] && len < 6) len++;
      out.push({ note: deg(d, 1), len });
    }
    return out;
  };
  const chordDeg = (bar) => desc.prog[bar % bars];
  const motifRh = rhythm();
  const a1 = melody(motifRh, (i) => chordDeg(Math.floor(i / 16)), 4);
  const a2 = melody(motifRh, (i) => chordDeg(2 + Math.floor(i / 16)), 2);
  const bRh = rhythm();
  const b1 = melody(bRh, (i) => chordDeg(Math.floor(i / 16)), 6);
  const b2 = melody(bRh, (i) => chordDeg(2 + Math.floor(i / 16)), 4);
  const lead = [...a1, ...a2, ...b1, ...b2]; // 8 bars of 16 steps
  return { chords, lead, style, root, bars, deg };
}

export class Music {
  constructor(sound) {
    this.sound = sound;
    this.song = null;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    sound.onReady(() => this.build());
  }

  build() {
    const c = this.sound.ctx;
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(this.sound.musicBus);
    // feedback delay for the lead and arpeggio
    this.delay = c.createDelay(1.5);
    this.fb = c.createGain(); this.fb.gain.value = 0.35;
    this.wet = c.createGain(); this.wet.gain.value = 0.3;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.delay.connect(lp).connect(this.fb).connect(this.delay);
    this.delay.connect(this.wet).connect(this.out);
    if (this.pending) { const p = this.pending; this.pending = null; this.play(p); }
  }

  /** Starts a song (descriptor from levels.js); null stops the music. */
  play(desc) {
    if (!this.sound.ctx || !this.out) { this.pending = desc; return; }
    if (desc && this.song && this.song.desc === desc) return;
    const c = this.sound.ctx;
    const t = c.currentTime;
    // fade out, then switch
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.15);
    clearInterval(this.timer);
    this.timer = null;
    if (!desc) { this.song = null; return; }
    const song = compose(desc);
    song.desc = desc;
    song.spb = 60 / desc.bpm / 4; // seconds per 16th
    this.song = song;
    this.delay.delayTime.setValueAtTime(song.spb * 3, t);
    this.wet.gain.setValueAtTime(song.style.delay, t);
    this.step = 0;
    this.nextTime = t + 0.45;
    this.out.gain.setTargetAtTime(1, t + 0.4, 0.3);
    this.timer = setInterval(() => this.tick(), 30);
    this.tick();
  }

  stop() { this.play(null); }

  /** Lowers the music (pause menu) without stopping it. */
  duck(on) {
    if (!this.out || !this.song) return;
    const t = this.sound.ctx.currentTime;
    this.out.gain.setTargetAtTime(on ? 0.35 : 1, t, 0.2);
  }

  tick() {
    const c = this.sound.ctx;
    if (!this.song || !c) return;
    // after a long stall (hidden tab), do not try to catch up
    if (this.nextTime < c.currentTime - 0.3) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.16) {
      this.schedule(this.step, this.nextTime);
      this.nextTime += this.song.spb;
      this.step++;
    }
  }

  schedule(step, t) {
    const s = this.song, st = s.style;
    const i = step % 16;
    const bar = Math.floor(step / 16);
    const chord = s.chords[bar % s.bars];
    const big = bar % 8;
    const swing = i % 2 === 1 ? s.spb * 0.08 : 0;
    t += swing;
    // drums (fill in the last bar of every eight)
    const fill = big === 7 && i >= 12;
    if (st.kick[i] === 'x') this.kick(t);
    if (st.snare[i] === 'x' || (fill && st.snare.includes('x'))) this.snare(t, fill ? 0.5 + (i - 12) * 0.12 : 1);
    if (st.hat[i] === 'x') this.hat(t, i % 4 === 2 ? 0.09 : 0.035, i % 4 === 0 ? 0.5 : 1);
    // bass
    const root = chord[0] - 24;
    switch (st.bass) {
      case '8oct': if (i % 2 === 0) this.bass(t, root + (i % 4 === 2 ? 12 : 0), s.spb * 1.6); break;
      case 'root5': if (i % 4 === 0) this.bass(t, i % 8 === 0 ? root : root + 7, s.spb * 3); break;
      case 'long': if (i === 0) this.bass(t, root, s.spb * 15, 'sine'); break;
      case '16': this.bass(t, root + (i % 8 === 6 ? 12 : 0), s.spb * 0.9); break;
      case '16acc': if (i % 4 !== 3) this.bass(t, root + (i === 10 ? 3 : 0), s.spb * 0.8, 'square', i % 4 === 0 ? 1 : 0.6); break;
    }
    // pad on every bar
    if (i === 0 && st.pad > 0) this.pad(t, chord, s.spb * 16, st.pad);
    // brass stabs
    if (st.stabs && (i === 0 || i === 6 || i === 10)) this.stab(t, chord);
    // arpeggio
    if (st.arp === 'fast' || (st.arp === 'slow' && i % 2 === 0)) {
      const notes = [chord[0], chord[1], chord[2], chord[0] + 12];
      const k = st.arp === 'fast' ? i % 4 : (i / 2) % 4;
      const up = big >= 4 ? 12 : 0;
      this.pluck(t, notes[Math.floor(k)] + up, s.spb * (st.arp === 'fast' ? 0.9 : 1.8));
    }
    // lead
    const ln = s.lead[step % s.lead.length];
    if (ln && (big >= 2 || st.leadDensity < 0.3)) this.lead(t, ln.note, ln.len * s.spb, st.lead);
  }

  // --- instruments ------------------------------------------------------------------------

  env(g, t, a, peak, d, sustain, rel, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sustain), t + a + d);
    g.gain.setValueAtTime(Math.max(0.0001, peak * sustain), end);
    g.gain.exponentialRampToValueAtTime(0.0001, end + rel);
  }

  kick(t) {
    const c = this.sound.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + 0.4);
  }

  snare(t, v = 1) {
    const c = this.sound.ctx;
    const n = c.createBufferSource(); n.buffer = this.sound.noise;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.35 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random()); n.stop(t + 0.2);
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    og.gain.setValueAtTime(0.25 * v, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(this.out); o.start(t); o.stop(t + 0.12);
  }

  hat(t, dur, v) {
    const c = this.sound.ctx;
    const n = c.createBufferSource(); n.buffer = this.sound.noise;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.12 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random()); n.stop(t + dur + 0.02);
  }

  bass(t, note, dur, type = 'sawtooth', v = 1) {
    const c = this.sound.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(note);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(1400 * v, t);
    f.frequency.exponentialRampToValueAtTime(180, t + Math.min(dur, 0.25));
    const g = c.createGain();
    this.env(g, t, 0.005, 0.32 * v, 0.1, 0.6, 0.05, t + dur);
    o.connect(f).connect(g).connect(this.out);
    o.start(t); o.stop(t + dur + 0.1);
  }

  pad(t, chord, dur, level) {
    const c = this.sound.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.5;
    const g = c.createGain();
    this.env(g, t, dur * 0.3, 0.05 * level, 0.2, 0.8, 0.3, t + dur * 0.95);
    f.connect(g).connect(this.out);
    for (const n of chord) {
      for (const det of [-7, 7]) {
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = mtof(n - 12); o.detune.value = det;
        o.connect(f); o.start(t); o.stop(t + dur + 0.4);
      }
    }
  }

  stab(t, chord) {
    const c = this.sound.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.2);
    const g = c.createGain();
    g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    f.connect(g).connect(this.out);
    for (const n of chord) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n - 12);
      o.connect(f); o.start(t); o.stop(t + 0.3);
    }
  }

  pluck(t, note, dur) {
    const c = this.sound.ctx;
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = mtof(note);
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(400, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g);
    g.connect(this.out); g.connect(this.delay);
    o.start(t); o.stop(t + dur + 0.05);
  }

  lead(t, note, dur, kind) {
    const c = this.sound.ctx;
    const type = kind === 'saw' ? 'sawtooth' : kind === 'square' ? 'square' : 'sine';
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(type === 'sine' ? 4000 : 2600, t);
    f.frequency.exponentialRampToValueAtTime(type === 'sine' ? 3000 : 900, t + dur);
    const g = c.createGain();
    const lvl = type === 'sine' ? 0.12 : 0.06;
    this.env(g, t, 0.02, lvl, 0.15, 0.7, 0.12, t + dur * 0.9);
    f.connect(g);
    g.connect(this.out); g.connect(this.delay);
    const vib = c.createOscillator(); vib.frequency.value = 5.5;
    const vg = c.createGain(); vg.gain.value = dur > 0.3 ? 6 : 0;
    vib.connect(vg);
    for (const det of type === 'sine' ? [0] : [-6, 6]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(note); o.detune.value = det;
      vg.connect(o.detune);
      o.connect(f); o.start(t); o.stop(t + dur + 0.2);
    }
    vib.start(t); vib.stop(t + dur + 0.2);
  }
}
