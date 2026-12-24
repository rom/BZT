// The twelve sectors of the campaign.
//
// Every level describes its world (palette, horizon, weather, obstacles),
// its enemies (how many must be destroyed, how many fight at once, the mix
// of types, missiles, saucers, a boss) and its music. Difficulty factors
// (difficulty.js) are applied on top in game.js.

import { N_ } from './i18n.js';

export const LEVELS = [
  {
    id: 1, name: N_('Training Grounds'), sub: N_('The quiet plain'),
    tip: N_('Line the enemy up in the centre of your sights. The radar shows what you cannot see.'),
    palette: 'plains', horizon: 'mountains', weather: 'none', ground: 'grid', celestial: 'moon',
    obstacles: { count: 26, kinds: { cube: 3, pyramid: 3, slab: 1 } },
    quota: 5, maxActive: 1, mix: { tank: 1 }, missileEvery: 0, saucerEvery: 70, boss: 0,
    music: { bpm: 112, root: 45, scale: 'minor', prog: [0, 5, 3, 4], style: 'drive', seed: 101 },
  },
  {
    id: 2, name: N_('Red Mesa'), sub: N_('Desert under a white sun'),
    tip: N_('Raiders are fast and fragile. Let them come to you.'),
    palette: 'desert', horizon: 'mesas', weather: 'dust', ground: 'dots', celestial: 'sun',
    obstacles: { count: 24, kinds: { pyramid: 4, rock: 3, slab: 1 } },
    quota: 7, maxActive: 2, mix: { tank: 3, raider: 1 }, missileEvery: 0, saucerEvery: 60, boss: 0,
    music: { bpm: 120, root: 50, scale: 'phrygian', prog: [0, 1, 0, 6], style: 'march', seed: 202 },
  },
  {
    id: 3, name: N_('Lunar Sea'), sub: N_('Grey dust, black sky'),
    tip: N_('Missiles weave and jump obstacles. Shoot them early or dodge sideways at the last moment.'),
    palette: 'lunar', horizon: 'craters', weather: 'none', ground: 'dots', celestial: 'planet',
    obstacles: { count: 22, kinds: { rock: 4, dome: 2, cube: 1 } },
    quota: 8, maxActive: 2, mix: { tank: 3, raider: 1 }, missileEvery: 38, saucerEvery: 55, boss: 0,
    music: { bpm: 96, root: 43, scale: 'dorian', prog: [0, 3, 6, 4], style: 'ambient', seed: 303 },
  },
  {
    id: 4, name: N_('Glacier Pass'), sub: N_('Blue ice and snow'),
    tip: N_('Snow hides the horizon. Trust the radar sweep.'),
    palette: 'glacier', horizon: 'ice', weather: 'snow', ground: 'grid', celestial: 'moon',
    obstacles: { count: 28, kinds: { crystal: 3, spike: 3, pyramid: 1 } },
    quota: 9, maxActive: 2, mix: { tank: 2, raider: 2 }, missileEvery: 32, saucerEvery: 55, boss: 0,
    music: { bpm: 126, root: 47, scale: 'minor', prog: [0, 6, 5, 6], style: 'arp', seed: 404 },
  },
  {
    id: 5, name: N_('Volcano Rim'), sub: N_('Boss: the Goliath'),
    tip: N_('The Goliath takes many hits. Keep moving sideways and fire whenever its turret is turned away.'),
    palette: 'volcano', horizon: 'volcano', weather: 'ash', ground: 'grid', celestial: 'none',
    obstacles: { count: 24, kinds: { rock: 3, spike: 2, pyramid: 2 } },
    quota: 6, maxActive: 2, mix: { tank: 3, raider: 1 }, missileEvery: 34, saucerEvery: 0, boss: 1,
    music: { bpm: 138, root: 40, scale: 'phrygian', prog: [0, 1, 4, 1], style: 'boss', seed: 505 },
  },
  {
    id: 6, name: N_('Neon Metropolis'), sub: N_('The city never sleeps'),
    tip: N_('Heavy tanks need two hits. Towers block shells: use them as cover.'),
    palette: 'neon', horizon: 'city', weather: 'none', ground: 'grid', celestial: 'sun',
    obstacles: { count: 30, kinds: { tower: 3, block: 3, pylon: 1 } },
    quota: 10, maxActive: 3, mix: { tank: 3, raider: 2, heavy: 1 }, missileEvery: 30, saucerEvery: 50, boss: 0,
    music: { bpm: 118, root: 45, scale: 'minor', prog: [0, 5, 2, 6], style: 'synthwave', seed: 606 },
  },
  {
    id: 7, name: N_('Storm Front'), sub: N_('Lightning on the plain'),
    tip: N_('Lightning lights up the whole field. Use the flash to spot distant tanks.'),
    palette: 'storm', horizon: 'mountains', weather: 'rain', ground: 'grid', celestial: 'none',
    obstacles: { count: 26, kinds: { obelisk: 3, cube: 2, pylon: 2 } },
    quota: 11, maxActive: 3, mix: { tank: 3, raider: 2, heavy: 1 }, missileEvery: 26, saucerEvery: 50, boss: 0,
    music: { bpm: 132, root: 42, scale: 'harmonic', prog: [0, 5, 4, 4], style: 'industrial', seed: 707 },
  },
  {
    id: 8, name: N_('Crystal Fields'), sub: N_('Under the aurora'),
    tip: N_('Crystals are narrow: shells slip past them, and so do enemy shells.'),
    palette: 'crystal', horizon: 'spires', weather: 'aurora', ground: 'dots', celestial: 'moon',
    obstacles: { count: 34, kinds: { crystal: 5, obelisk: 1 } },
    quota: 12, maxActive: 3, mix: { tank: 2, raider: 3, heavy: 1 }, missileEvery: 24, saucerEvery: 45, boss: 0,
    music: { bpm: 104, root: 49, scale: 'lydian', prog: [0, 1, 4, 5], style: 'ambient', seed: 808 },
  },
  {
    id: 9, name: N_('Sunken Ruins'), sub: N_('Stones of an older war'),
    tip: N_('Ruined arches make good cover, for both sides.'),
    palette: 'ruins', horizon: 'mesas', weather: 'dust', ground: 'grid', celestial: 'sun',
    obstacles: { count: 30, kinds: { ruin: 3, obelisk: 2, rock: 2, pyramid: 1 } },
    quota: 13, maxActive: 3, mix: { tank: 3, raider: 2, heavy: 2 }, missileEvery: 22, saucerEvery: 45, boss: 0,
    music: { bpm: 110, root: 44, scale: 'harmonic', prog: [0, 3, 4, 0], style: 'march', seed: 909 },
  },
  {
    id: 10, name: N_('Orbital Yard'), sub: N_('Boss: twin Goliaths'),
    tip: N_('Two Goliaths. Thin out the escorts first, then take them one at a time.'),
    palette: 'orbital', horizon: 'station', weather: 'none', ground: 'grid', celestial: 'ringed',
    obstacles: { count: 26, kinds: { dish: 2, block: 2, pylon: 2, slab: 1 } },
    quota: 8, maxActive: 3, mix: { tank: 2, raider: 2, heavy: 2 }, missileEvery: 24, saucerEvery: 0, boss: 2,
    music: { bpm: 144, root: 41, scale: 'minor', prog: [0, 6, 5, 4], style: 'boss', seed: 1010 },
  },
  {
    id: 11, name: N_('Ash Wastes'), sub: N_('Where the cities burned'),
    tip: N_('Everything comes at you here. Keep the radar in the corner of your eye.'),
    palette: 'ash', horizon: 'city', weather: 'ash', ground: 'dots', celestial: 'sun',
    obstacles: { count: 30, kinds: { ruin: 2, block: 2, spike: 2, rock: 2 } },
    quota: 15, maxActive: 4, mix: { tank: 3, raider: 3, heavy: 2 }, missileEvery: 18, saucerEvery: 40, boss: 0,
    music: { bpm: 128, root: 46, scale: 'phrygian', prog: [0, 1, 6, 5], style: 'industrial', seed: 1111 },
  },
  {
    id: 12, name: N_('The Core'), sub: N_('Final battle'),
    tip: N_('This is it. Destroy the Goliath Prime and everything it brings.'),
    palette: 'core', horizon: 'spires', weather: 'embers', ground: 'grid', celestial: 'eclipse',
    obstacles: { count: 32, kinds: { obelisk: 2, crystal: 2, spike: 2, tower: 1, dome: 1 } },
    quota: 12, maxActive: 4, mix: { tank: 2, raider: 3, heavy: 3 }, missileEvery: 16, saucerEvery: 0, boss: 3,
    music: { bpm: 150, root: 38, scale: 'harmonic', prog: [0, 5, 1, 4], style: 'boss', seed: 1212 },
  },
];

export const LEVEL_COUNT = LEVELS.length;

export function level(n) { return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, n - 1))]; }

/** Menu music (title screen). */
export const MENU_MUSIC = { bpm: 100, root: 45, scale: 'minor', prog: [0, 5, 3, 6], style: 'title', seed: 7 };
