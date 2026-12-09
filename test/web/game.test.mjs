// Game logic tests (node --test test/web/*.test.mjs). The simulation is
// DOM-free, so it runs in Node as it does in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, ENEMY, isFighter } from '../../web/js/game.js';
import { LEVELS, LEVEL_COUNT } from '../../web/js/levels.js';
import { DIFFICULTIES } from '../../web/js/difficulty.js';
import { MODELS, SIZES, OBSTACLE_KINDS, shatter } from '../../web/js/models.js';
import { wrap, angDiff, FrameList, Camera, WORLD } from '../../web/js/engine3d.js';
import { compose } from '../../web/js/music.js';
import { PALETTES, THEMES, paletteFor } from '../../web/js/themes.js';

/** A bot that turns towards the nearest enemy and fires. */
function bot(g) {
  const r = g.relative().filter((x) => x.e.kind !== 'saucer').sort((a, b) => a.dist - b.dist)[0];
  return { throttle: 0.2, turn: r ? Math.max(-1, Math.min(1, r.rel * 4)) : 0.6, fire: !!r && Math.abs(r.rel) < 0.04 };
}

test('there are at least ten levels, each consistent', () => {
  assert.ok(LEVEL_COUNT >= 10);
  LEVELS.forEach((L, i) => {
    assert.equal(L.id, i + 1);
    assert.ok(PALETTES[L.palette], `palette of level ${L.id}`);
    for (const k of Object.keys(L.obstacles.kinds)) assert.ok(MODELS[k], `obstacle ${k}`);
    for (const k of Object.keys(L.mix)) assert.ok(ENEMY[k], `enemy ${k}`);
    assert.ok(L.music && L.music.bpm > 60, `music of level ${L.id}`);
  });
  const seeds = new Set(LEVELS.map((L) => L.music.seed));
  assert.equal(seeds.size, LEVEL_COUNT, 'every level has its own tune');
});

test('six difficulties from super easy to insane', () => {
  assert.deepEqual(DIFFICULTIES.map((d) => d.id), ['super-easy', 'easy', 'normal', 'hard', 'super-hard', 'insane']);
  for (let i = 1; i < DIFFICULTIES.length; i++) {
    assert.ok(DIFFICULTIES[i].enemySpeed >= DIFFICULTIES[i - 1].enemySpeed);
    assert.ok(DIFFICULTIES[i].lives <= DIFFICULTIES[i - 1].lives);
  }
});

test('world wrapping and angles', () => {
  assert.equal(wrap(WORLD - 1), -1);
  assert.equal(wrap(1), 1);
  assert.ok(Math.abs(angDiff(0.1, Math.PI * 2 - 0.1) + 0.2) < 1e-9);
});

test('a bot clears the first sector', () => {
  const g = new Game({ level: 1, difficulty: 'easy', seed: 7 });
  let cleared = null;
  for (let i = 0; i < 60 * 300 && !cleared; i++) {
    g.update(1 / 60, bot(g));
    for (const e of g.drain()) if (e.type === 'levelClear') cleared = e;
  }
  assert.ok(cleared, `state ${g.state}, killed ${g.killed}/${g.quota}`);
  assert.ok(g.score > 0);
  assert.ok(cleared.total > 0);
  assert.ok(g.nextLevel());
  assert.equal(g.levelNo, 2);
});

test('boss sectors spawn a Goliath and need it destroyed', () => {
  const g = new Game({ level: 5, difficulty: 'normal', seed: 3 });
  g.player.invuln = 1e9;
  g.update(3, { throttle: 0, turn: 0, fire: false });
  g.killed = g.quota;
  let boss = false;
  for (let i = 0; i < 600; i++) {
    g.update(1 / 60, { throttle: 0, turn: 0, fire: false });
    if (g.enemies.some((e) => e.kind === 'boss')) { boss = true; break; }
  }
  assert.ok(boss, 'boss spawned');
  assert.notEqual(g.state, 'clear', 'not cleared while the boss lives');
  for (const e of g.enemies) if (e.kind === 'boss') { e.hp = 1; g.hitEnemy(e, { x: e.x, y: 2, z: e.z }); }
  g.update(1 / 60, { throttle: 0, turn: 0, fire: false });
  assert.equal(g.state, 'clear');
});

test('the player dies, respawns and the game ends', () => {
  const g = new Game({ level: 1, difficulty: 'insane', seed: 1 });
  assert.equal(g.lives, 2);
  g.update(3, { throttle: 0, turn: 0, fire: false });
  g.player.invuln = 0;
  g.killPlayer('tank');
  assert.equal(g.state, 'dead');
  for (let i = 0; i < 60 * 4; i++) g.update(1 / 60, {});
  assert.equal(g.state, 'play');
  g.player.invuln = 0;
  g.killPlayer('missile');
  for (let i = 0; i < 60 * 4; i++) g.update(1 / 60, {});
  assert.equal(g.state, 'over');
  assert.ok(g.drain().some((e) => e.type === 'gameOver'));
});

test('a shield absorbs a hit', () => {
  const g = new Game({ level: 1, seed: 2 });
  g.player.shield = 1;
  g.player.invuln = 0;
  g.killPlayer('tank');
  assert.ok(g.player.alive);
  assert.equal(g.player.shield, 0);
});

test('obstacles block the player', () => {
  const g = new Game({ level: 1, seed: 2 });
  const o = g.obstacles[0];
  g.player.x = o.x; g.player.z = o.z - o.r - 5; g.player.yaw = 0;
  for (let i = 0; i < 120; i++) g.update(1 / 60, { throttle: 1, turn: 0, fire: false });
  const d = Math.hypot(wrap(g.player.x - o.x), wrap(g.player.z - o.z));
  assert.ok(d >= o.r + 2.5, `distance ${d}`);
});

test('every difficulty and level runs for a while without errors', () => {
  for (const d of DIFFICULTIES) {
    for (const L of LEVELS) {
      const g = new Game({ level: L.id, difficulty: d.id, seed: L.id });
      for (let i = 0; i < 60 * 20; i++) g.update(1 / 60, bot(g));
      g.drain();
      assert.ok(Number.isFinite(g.score));
      for (const e of g.enemies) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.z), `${e.kind} position`);
    }
  }
});

test('models and the frame list', () => {
  for (const [k, m] of Object.entries(MODELS)) {
    for (const f of m.f) for (const i of f) assert.ok(m.v[i], `${k} face index`);
    assert.ok(SIZES[k].r > 0);
  }
  assert.ok(OBSTACLE_KINDS.length >= 8);
  assert.equal(shatter(MODELS.tank).length, MODELS.tank.f.length);
  const cam = new Camera();
  cam.resize(800, 600);
  cam.update();
  const list = new FrameList();
  const style = { stroke: '#fff', fill: '#000', lw: 1, alpha: 1, fog: null, far: 500, radius: 10 };
  list.mesh(cam, MODELS.tank, 0, 0, 30, 0, style);
  assert.ok(list.count > 0, 'tank in front is drawn');
  list.reset();
  list.mesh(cam, MODELS.tank, 0, 0, -60, 0, style);
  assert.equal(list.count, 0, 'tank behind is culled');
  list.reset();
  list.mesh(cam, MODELS.cube, 0, 0, 1, 0, style); // straddles the near plane
  for (let i = 0; i < list.count; i++) {
    const it = list.pool[i];
    for (let j = 0; j < it.n * 2; j++) assert.ok(Number.isFinite(it.pts[j]));
  }
});

test('music: every level composes a distinct song', () => {
  const songs = LEVELS.map((L) => compose(L.music));
  for (const s of songs) {
    assert.equal(s.lead.length, 128);
    assert.ok(s.lead.some((n) => n && n.note > 0));
  }
  const sig = new Set(songs.map((s) => s.lead.map((n) => (n ? n.note : '.')).join(',')));
  assert.equal(sig.size, songs.length);
});

test('themes resolve and custom colours override', () => {
  for (const id of Object.keys(THEMES)) assert.ok(paletteFor('plains', id).line);
  const p = paletteFor('plains', 'auto', { enabled: true, line: '#123456' });
  assert.equal(p.line, '#123456');
  assert.equal(PALETTES.plains.line !== '#123456', true);
});
