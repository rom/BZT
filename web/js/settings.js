// Player settings and campaign progress, kept in localStorage.

import { N_, t } from './i18n.js';

const KEY = 'bzt.settings.v1';
const PROGRESS = 'bzt.progress.v1';

/** Remappable actions, in the order they are shown in the settings. */
export const ACTIONS = [
  { id: 'forward', label: N_('Drive forward'), group: 'drive' },
  { id: 'back', label: N_('Reverse'), group: 'drive' },
  { id: 'left', label: N_('Turn left'), group: 'drive' },
  { id: 'right', label: N_('Turn right'), group: 'drive' },
  { id: 'fire', label: N_('Fire'), group: 'drive' },
  { id: 'leftFwd', label: N_('Left tread forward'), group: 'twin' },
  { id: 'leftBack', label: N_('Left tread back'), group: 'twin' },
  { id: 'rightFwd', label: N_('Right tread forward'), group: 'twin' },
  { id: 'rightBack', label: N_('Right tread back'), group: 'twin' },
  { id: 'pause', label: N_('Pause / menu'), group: 'other' },
  { id: 'radar', label: N_('Radar range'), group: 'other' },
  { id: 'music', label: N_('Music on/off'), group: 'other' },
];

export const DEFAULT_KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  fire: ['Space', 'ControlLeft'],
  leftFwd: ['KeyQ', ''],
  leftBack: ['KeyZ', ''],
  rightFwd: ['KeyE', ''],
  rightBack: ['KeyC', ''],
  pause: ['KeyP', 'Escape'],
  radar: ['KeyR', ''],
  music: ['KeyM', ''],
};

export const RADAR_RANGES = [140, 220, 320];

export function defaults(server = {}) {
  return {
    difficulty: server.defaultDifficulty || 'normal',
    theme: server.defaultTheme || 'auto',
    custom: { enabled: false, line: '#4ff7ff', enemy: '#ff4f6d', hud: '#4ff7ff', horizon: '#2fd6ff' },
    quality: server.quality || 'auto',
    bloom: 1,
    scanlines: true,
    vignette: true,
    shake: true,
    xray: false,
    cockpit: true,
    fov: 72,
    showFps: false,
    music: server.music ?? true,
    sounds: server.sounds ?? true,
    vol: { master: 0.8, music: 0.6, sfx: 0.85 },
    scheme: 'simple',
    keys: JSON.parse(JSON.stringify(DEFAULT_KEYS)),
    touch: 'auto',
    touchSize: 1,
    leftHanded: false,
    haptics: true,
    radarRange: 220,
    tips: true,
    name: '',
    lang: '', // en | sv | '' = as the browser
  };
}

function mergeDeep(base, over) {
  if (!over || typeof over !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (!(k in over)) continue;
    const b = base[k], o = over[k];
    if (b && typeof b === 'object' && !Array.isArray(b)) base[k] = mergeDeep(b, o);
    else if (Array.isArray(b) && Array.isArray(o)) base[k] = o.slice(0, b.length || o.length);
    else if (typeof b === typeof o) base[k] = o;
  }
  return base;
}

export function load(server) {
  const s = defaults(server);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) mergeDeep(s, JSON.parse(raw));
  } catch { /* private mode or broken data */ }
  for (const a of ACTIONS) if (!Array.isArray(s.keys[a.id])) s.keys[a.id] = DEFAULT_KEYS[a.id].slice();
  return s;
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export function reset(server) {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  return defaults(server);
}

// --- progress: highest level reached per difficulty ------------------------------------

export function loadProgress() {
  try { return JSON.parse(localStorage.getItem(PROGRESS)) || {}; } catch { return {}; }
}

export function unlock(diff, level) {
  const p = loadProgress();
  p[diff] = Math.max(p[diff] || 1, level);
  try { localStorage.setItem(PROGRESS, JSON.stringify(p)); } catch { /* ignore */ }
  return p;
}

export function resetProgress() {
  try { localStorage.removeItem(PROGRESS); } catch { /* ignore */ }
}

/** Human name of a KeyboardEvent.code. */
export function keyName(code) {
  if (!code) return '—';
  const m = {
    Space: t('Space'), ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift',
    AltLeft: 'L-Alt', AltRight: 'R-Alt', Escape: 'Esc', Enter: 'Enter', Backspace: '⌫', Tab: 'Tab',
  };
  if (m[code]) return m[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
