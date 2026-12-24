// Colour palettes. Each level has its own palette ("auto" theme); the other
// themes replace it everywhere. Custom colours from the settings are laid
// over whatever theme is active.

import { N_ } from './i18n.js';

const P = (o) => ({
  sky: ['#02040a', '#071225', '#10294a'],
  ground: ['#06121c', '#010306'],
  horizon: '#2fd6ff', horizonFill: '#030a14', horizonFar: '#145a78',
  grid: '#1b6a8a',
  line: '#4ff7ff', fill: '#02070d',
  enemy: '#ff4f6d', boss: '#ff2b4a', special: '#ffe14d', missile: '#ff9a3c',
  shot: '#ffffff', enemyShot: '#ff6b4a',
  hud: '#4ff7ff', danger: '#ff3355', good: '#6bff9a',
  star: '#cfe8ff', celestial: '#ffd27a', weather: '#ffffff',
  bloom: 1,
  ...o,
});

export const PALETTES = {
  plains: P({
    sky: ['#00030a', '#03142a', '#0b3550'], ground: ['#04161c', '#000405'],
    horizon: '#38ffcc', horizonFar: '#126b66', horizonFill: '#02110f', grid: '#0f6b5c',
    line: '#4dffcf', fill: '#010a08', hud: '#4dffcf', celestial: '#d8fff4',
  }),
  desert: P({
    sky: ['#12020a', '#4a1020', '#ff7a3a'], ground: ['#2a0f08', '#0a0302'],
    horizon: '#ffb054', horizonFar: '#a8402a', horizonFill: '#1c0805', grid: '#7a3218',
    line: '#ffc067', fill: '#140603', enemy: '#ff3f6c', hud: '#ffc067', celestial: '#fff1c4',
    star: '#ffd9b0', weather: '#ffb27a',
  }),
  lunar: P({
    sky: ['#000000', '#020208', '#0b0e1a'], ground: ['#14161c', '#040406'],
    horizon: '#d2dcff', horizonFar: '#5b6380', horizonFill: '#0a0b10', grid: '#3a3f55',
    line: '#e4ebff', fill: '#06070b', enemy: '#ff5a7a', hud: '#b9c8ff', celestial: '#5fa8ff',
  }),
  glacier: P({
    sky: ['#010712', '#0a2246', '#2a6b9c'], ground: ['#0c2a3c', '#020a10'],
    horizon: '#9ff2ff', horizonFar: '#3a7fa6', horizonFill: '#06141f', grid: '#2a7da0',
    line: '#c6fbff', fill: '#03101a', enemy: '#ff5d8f', hud: '#9ff2ff', weather: '#eaf8ff',
  }),
  volcano: P({
    sky: ['#050000', '#2a0300', '#7a1500'], ground: ['#1e0400', '#060000'],
    horizon: '#ff6a2a', horizonFar: '#7a1a08', horizonFill: '#120200', grid: '#8a2208',
    line: '#ff9a4a', fill: '#0e0200', enemy: '#ffe14d', boss: '#ff3b2b', enemyShot: '#ffee88',
    hud: '#ffae5c', danger: '#ffee55', weather: '#ff7a3a', celestial: '#ff5a2a',
  }),
  neon: P({
    sky: ['#05001a', '#2b0048', '#ff2a8a'], ground: ['#14002a', '#020006'],
    horizon: '#ff4fd8', horizonFar: '#6a1a8a', horizonFill: '#0c0018', grid: '#c02cff',
    line: '#3cf6ff', fill: '#06000f', enemy: '#ff3fa4', special: '#ffe14d', hud: '#ff79e6',
    celestial: '#ffcf3f', star: '#ffd0f5',
  }),
  storm: P({
    sky: ['#020208', '#0e0a24', '#2a2450'], ground: ['#0b0a1a', '#020205'],
    horizon: '#a08cff', horizonFar: '#3e3470', horizonFill: '#07061a', grid: '#3d2f88',
    line: '#c3b5ff', fill: '#05040e', enemy: '#ff5a6a', hud: '#b7a8ff', weather: '#9aa8ff',
  }),
  crystal: P({
    sky: ['#000406', '#03141a', '#0a3a3a'], ground: ['#041814', '#000504'],
    horizon: '#7dffb0', horizonFar: '#1d6a5a', horizonFill: '#021009', grid: '#167a5a',
    line: '#c58cff', fill: '#05030c', enemy: '#ff5d7d', hud: '#7dffb0', celestial: '#e6fff2',
  }),
  ruins: P({
    sky: ['#0a0602', '#2e1c08', '#8a5a1e'], ground: ['#1e1406', '#060401'],
    horizon: '#ffd36a', horizonFar: '#7a5a24', horizonFill: '#140c03', grid: '#6a4a12',
    line: '#ffe08a', fill: '#0e0903', enemy: '#ff5a3a', hud: '#ffd36a', weather: '#e8b56a', celestial: '#fff2c4',
  }),
  orbital: P({
    sky: ['#000000', '#000208', '#020a1e'], ground: ['#0a1020', '#020306'],
    horizon: '#e8f0ff', horizonFar: '#46608a', horizonFill: '#050812', grid: '#2a4a7a',
    line: '#f0f6ff', fill: '#04060c', enemy: '#ff4f6d', hud: '#aecbff', celestial: '#ff9f5a',
  }),
  ash: P({
    sky: ['#060606', '#1a1614', '#4a3428'], ground: ['#1a1614', '#050404'],
    horizon: '#ff8a4a', horizonFar: '#5a3a2a', horizonFill: '#0c0908', grid: '#5a3a28',
    line: '#e8dcd0', fill: '#0a0807', enemy: '#ff5a3a', hud: '#ffb08a', weather: '#b8aaa0', celestial: '#ff9a6a',
  }),
  core: P({
    sky: ['#000000', '#1a0006', '#5a0018'], ground: ['#18000a', '#030001'],
    horizon: '#ff2a5a', horizonFar: '#6a0a24', horizonFill: '#0c0004', grid: '#8a0a34',
    line: '#ffffff', fill: '#0a0004', enemy: '#ff2a5a', boss: '#ff0a3a', special: '#ffe14d',
    hud: '#ff6a8a', weather: '#ff7a3a', celestial: '#ffffff',
  }),
};

// Fixed themes, chosen in the settings.
export const THEMES = {
  vector: {
    label: N_('Vector green'), swatch: ['#000', '#36ff6a'],
    pal: P({
      sky: ['#000000', '#000000', '#001a08'], ground: ['#000a03', '#000000'],
      horizon: '#36ff6a', horizonFar: '#0f6a26', horizonFill: '#000000', grid: '#0b4a1a',
      line: '#36ff6a', fill: '#000000', enemy: '#36ff6a', boss: '#8aff8a', special: '#c8ffc8', missile: '#8aff8a',
      shot: '#d8ffe0', enemyShot: '#8aff8a', hud: '#36ff6a', danger: '#ff4f4f', star: '#36ff6a', celestial: '#36ff6a',
      weather: '#36ff6a',
    }),
  },
  amber: {
    label: N_('Amber phosphor'), swatch: ['#100800', '#ffb000'],
    pal: P({
      sky: ['#000000', '#080400', '#1c0e00'], ground: ['#0c0600', '#000000'],
      horizon: '#ffb000', horizonFar: '#6a4600', horizonFill: '#000000', grid: '#4a3000',
      line: '#ffb000', fill: '#000000', enemy: '#ffd27a', boss: '#fff0c4', special: '#fff0c4', missile: '#ffd27a',
      shot: '#fff6dc', enemyShot: '#ffd27a', hud: '#ffb000', danger: '#ff5a2a', star: '#ffb000', celestial: '#ffb000',
      weather: '#ffb000',
    }),
  },
  arctic: {
    label: N_('Arctic'), swatch: ['#021022', '#8ff0ff'],
    pal: P({
      sky: ['#010812', '#04203a', '#0c4a6a'], ground: ['#062236', '#01070c'],
      horizon: '#8ff0ff', horizonFar: '#2a6a8a', horizonFill: '#041420', grid: '#1e6a8a',
      line: '#d6fcff', fill: '#020c14', enemy: '#ff6a9a', hud: '#8ff0ff',
    }),
  },
  synthwave: {
    label: N_('Synthwave'), swatch: ['#1a0030', '#ff4fd8'],
    pal: PALETTES.neon,
  },
  crimson: {
    label: N_('Crimson'), swatch: ['#140004', '#ff3355'],
    pal: P({
      sky: ['#000000', '#0e0003', '#2a0008'], ground: ['#120004', '#000000'],
      horizon: '#ff3355', horizonFar: '#6a0a1a', horizonFill: '#050001', grid: '#5a0a1a',
      line: '#ff6a80', fill: '#050001', enemy: '#ffffff', boss: '#ffd0d8', special: '#ffe14d',
      hud: '#ff5a74', danger: '#ffffff', celestial: '#ff3355', star: '#ffb0bc',
    }),
  },
  mono: {
    label: N_('Monochrome'), swatch: ['#000', '#fff'],
    pal: P({
      sky: ['#000000', '#050505', '#141414'], ground: ['#0a0a0a', '#000000'],
      horizon: '#ffffff', horizonFar: '#555555', horizonFill: '#000000', grid: '#333333',
      line: '#ffffff', fill: '#000000', enemy: '#ffffff', boss: '#ffffff', special: '#ffffff', missile: '#ffffff',
      shot: '#ffffff', enemyShot: '#cccccc', hud: '#ffffff', danger: '#ffffff', star: '#ffffff', celestial: '#ffffff',
      weather: '#ffffff', bloom: 0.8,
    }),
  },
  contrast: {
    label: N_('High contrast'), swatch: ['#000', '#ffff00'],
    pal: P({
      sky: ['#000000', '#000000', '#000000'], ground: ['#000000', '#000000'],
      horizon: '#ffffff', horizonFar: '#888888', horizonFill: '#000000', grid: '#444444',
      line: '#ffffff', fill: '#000000', enemy: '#ffff00', boss: '#ffff00', special: '#00ffff', missile: '#ff8800',
      shot: '#ffffff', enemyShot: '#ff8800', hud: '#ffffff', danger: '#ff3333', good: '#00ff66',
      star: '#ffffff', celestial: '#ffffff', weather: '#ffffff', bloom: 0.5,
    }),
  },
};

export const THEME_IDS = ['auto', ...Object.keys(THEMES)];

/** Resolves the palette to use for a level. */
export function paletteFor(levelPalette, themeId, custom) {
  let pal = themeId && themeId !== 'auto' && THEMES[themeId] ? THEMES[themeId].pal : PALETTES[levelPalette] || PALETTES.plains;
  if (custom && custom.enabled) {
    pal = { ...pal };
    if (custom.line) pal.line = custom.line;
    if (custom.enemy) { pal.enemy = custom.enemy; pal.boss = custom.enemy; }
    if (custom.hud) pal.hud = custom.hud;
    if (custom.horizon) pal.horizon = custom.horizon;
  }
  return pal;
}

/** "#rrggbb" + alpha -> "rgba(...)". */
export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Mixes two "#rrggbb" colours. */
export function mix(a, b, t) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const c = (s) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}
