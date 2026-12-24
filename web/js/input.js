// Input: keyboard (remappable), gamepads and touch (virtual stick and fire
// button). poll() returns the driving input of the current frame; one-shot
// actions (pause, radar, music, menu navigation) go to the onAction callback.

import { RADAR_RANGES } from './settings.js';

const DEAD = 0.18;

export class Input {
  constructor(settings) {
    this.s = settings;
    this.down = new Set();
    this.onAction = () => {};
    this.onAny = () => {};
    this.capture = null;        // key binder: function(code) or null
    this.gameActive = false;    // driving (true) or menus (false)
    this.pads = {};             // previous button states per pad
    this.touch = { stick: null, fire: false, active: false };
    this.lastDevice = 'keyboard';
    window.addEventListener('keydown', (e) => this.key(e, true), true);
    window.addEventListener('keyup', (e) => this.key(e, false), true);
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
  }

  releaseAll() {
    this.down.clear();
    this.touch.fire = false;
    this.touch.stick = null;
    this.drawStick();
  }

  /** Is code bound to action? */
  is(action, code) { return (this.s.keys[action] || []).includes(code); }

  key(e, isDown) {
    const t = e.target;
    if (t && t.closest && t.closest('#lang-flags')) return; // the language flags handle their own keys
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') && t.type !== 'range' && t.type !== 'checkbox') return;
    if (this.capture && isDown) {
      e.preventDefault();
      e.stopPropagation();
      const f = this.capture;
      this.capture = null;
      f(e.code);
      return;
    }
    this.lastDevice = 'keyboard';
    if (isDown) {
      if (!e.repeat) this.onAny('keyboard');
      if (!this.down.has(e.code) && !e.repeat) {
        for (const a of ['pause', 'radar', 'music']) if (this.is(a, e.code)) this.onAction(a, 'key');
        if (!this.gameActive) {
          const nav = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back', Backspace: 'back' }[e.code];
          if (nav) this.onAction('nav', nav, e);
        }
      }
      this.down.add(e.code);
      // keys the game uses must not scroll the page or click buttons
      if (this.gameActive && this.isGameKey(e.code)) e.preventDefault();
      else if (!this.gameActive && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
    } else {
      this.down.delete(e.code);
    }
  }

  isGameKey(code) {
    for (const k of Object.values(this.s.keys)) if (k.includes(code)) return true;
    return code === 'Space' || code.startsWith('Arrow');
  }

  held(action) {
    for (const c of this.s.keys[action] || []) if (c && this.down.has(c)) return true;
    return false;
  }

  // --- the frame's input ---------------------------------------------------------------

  poll() {
    let throttle = 0, turn = 0, fire = false;
    if (this.s.scheme === 'twin') {
      const l = (this.held('leftFwd') ? 1 : 0) - (this.held('leftBack') ? 1 : 0);
      const r = (this.held('rightFwd') ? 1 : 0) - (this.held('rightBack') ? 1 : 0);
      throttle += (l + r) / 2;
      turn += (l - r) / 2;
    }
    throttle += (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0);
    turn += (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    fire = this.held('fire');

    // gamepads
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const prev = this.pads[p.index] || [];
      const btn = (i) => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
      const edge = (i) => btn(i) && !prev[i];
      const ax = (i) => { const v = p.axes[i] || 0; return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD); };
      let used = false;
      if (this.s.scheme === 'twin' && p.axes.length >= 4) {
        const l = -ax(1), r = -ax(3);
        throttle += (l + r) / 2; turn += (l - r) / 2;
        used = used || l !== 0 || r !== 0;
      } else {
        throttle += -ax(1);
        turn += ax(0) + ax(2) * 0.8;
        used = used || ax(0) !== 0 || ax(1) !== 0 || ax(2) !== 0;
      }
      if (btn(12)) throttle += 1;
      if (btn(13)) throttle -= 1;
      if (btn(14)) turn -= 1;
      if (btn(15)) turn += 1;
      if (btn(0) || btn(5) || btn(7)) fire = true;
      if (edge(9)) this.onAction('pause', 'pad');
      if (edge(3)) this.onAction('radar', 'pad');
      if (!this.gameActive) {
        if (edge(12)) this.onAction('nav', 'up');
        if (edge(13)) this.onAction('nav', 'down');
        if (edge(14)) this.onAction('nav', 'left');
        if (edge(15)) this.onAction('nav', 'right');
        if (edge(0)) this.onAction('nav', 'ok');
        if (edge(1)) this.onAction('nav', 'back');
        // stick as d-pad in menus
        const sy = p.axes[1] || 0, sx = p.axes[0] || 0;
        const dir = Math.abs(sy) > 0.6 ? (sy < 0 ? 'up' : 'down') : Math.abs(sx) > 0.6 ? (sx < 0 ? 'left' : 'right') : null;
        if (dir && dir !== this.pads['s' + p.index]) this.onAction('nav', dir);
        this.pads['s' + p.index] = dir;
      }
      const now = p.buttons.map((b) => b.pressed);
      if (now.some((b) => b) || used) { this.lastDevice = 'gamepad'; this.onAny('gamepad'); }
      this.pads[p.index] = now;
    }

    // touch
    const t = this.touch;
    if (t.stick) {
      throttle += -t.stick.y;
      turn += t.stick.x;
    }
    if (t.fire) fire = true;

    return { throttle: Math.max(-1, Math.min(1, throttle)), turn: Math.max(-1, Math.min(1, turn)), fire };
  }

  /** Short vibration on phones and pads that support it. */
  rumble(ms, strength = 0.6) {
    if (!this.s.haptics) return;
    if (this.lastDevice === 'touch' && navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* ignore */ } }
    if (this.lastDevice === 'gamepad' && navigator.getGamepads) {
      for (const p of navigator.getGamepads()) {
        const a = p && p.vibrationActuator;
        if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
      }
    }
  }

  nextRadarRange() {
    const i = RADAR_RANGES.indexOf(this.s.radarRange);
    this.s.radarRange = RADAR_RANGES[(i + 1) % RADAR_RANGES.length];
    return this.s.radarRange;
  }

  // --- touch controls ---------------------------------------------------------------------

  /** Wires the touch overlay: #touch with .t-stick-zone, .t-fire. */
  attachTouch(root) {
    this.troot = root;
    const zone = root.querySelector('.t-stick-zone');
    const fireBtn = root.querySelector('.t-fire');
    this.stickBase = root.querySelector('.t-stick');
    this.stickKnob = root.querySelector('.t-knob');
    const t = this.touch;
    const start = (e) => {
      if (t.stick) return;
      e.preventDefault();
      this.lastDevice = 'touch';
      this.onAny('touch');
      const r = zone.getBoundingClientRect();
      t.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0, r: Math.min(r.width, r.height) * 0.22 * (this.s.touchSize || 1) };
      zone.setPointerCapture?.(e.pointerId);
      this.drawStick();
    };
    const move = (e) => {
      if (!t.stick || e.pointerId !== t.stick.id) return;
      e.preventDefault();
      const R = Math.max(30, Math.min(t.stick.r, 90));
      let dx = (e.clientX - t.stick.ox) / R, dy = (e.clientY - t.stick.oy) / R;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        // the base follows a thumb that goes too far
        t.stick.ox += (dx / len) * (len - 1) * R;
        t.stick.oy += (dy / len) * (len - 1) * R;
        dx /= len; dy /= len;
      }
      const dz = (v) => (Math.abs(v) < 0.12 ? 0 : Math.sign(v) * (Math.abs(v) - 0.12) / 0.88);
      t.stick.x = dz(dx);
      t.stick.y = dz(dy);
      this.drawStick();
    };
    const end = (e) => {
      if (!t.stick || e.pointerId !== t.stick.id) return;
      t.stick = null;
      this.drawStick();
    };
    zone.addEventListener('pointerdown', start);
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    const fdown = (e) => { e.preventDefault(); this.lastDevice = 'touch'; this.onAny('touch'); t.fire = true; fireBtn.classList.add('on'); };
    const fup = (e) => { e.preventDefault(); t.fire = false; fireBtn.classList.remove('on'); };
    fireBtn.addEventListener('pointerdown', fdown);
    fireBtn.addEventListener('pointerup', fup);
    fireBtn.addEventListener('pointercancel', fup);
    fireBtn.addEventListener('pointerleave', fup);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  drawStick() {
    const t = this.touch;
    if (!this.stickBase) return;
    if (!t.stick) {
      this.stickBase.classList.remove('on');
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
      this.stickBase.style.left = '';
      this.stickBase.style.top = '';
      return;
    }
    const zr = this.stickBase.parentElement.getBoundingClientRect();
    this.stickBase.classList.add('on');
    this.stickBase.style.left = (t.stick.ox - zr.left) + 'px';
    this.stickBase.style.top = (t.stick.oy - zr.top) + 'px';
    const R = this.stickBase.offsetWidth * 0.36;
    this.stickKnob.style.transform = `translate(calc(-50% + ${t.stick.x * R}px), calc(-50% + ${t.stick.y * R}px))`;
  }
}
