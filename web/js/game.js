// The game simulation: player tank, enemies, shells, obstacles, scoring and
// the level flow. It knows nothing about the DOM, the canvas or audio: it
// reads an input object each step and reports what happened as events,
// which main.js turns into sounds, HUD updates and screens.

import { WORLD, wrap, wrapPos, angDiff, clamp, heading, TAU } from './engine3d.js';
import { SIZES, shardsOf } from './models.js';
import { level as levelDef, LEVEL_COUNT } from './levels.js';
import { difficulty } from './difficulty.js';
import { rng } from './rng.js';

export const PLAYER = {
  speed: 17, reverse: 10, accel: 32, turn: 1.75, radius: 2.8, eye: 2.5,
  reload: 0.55, rapid: 0.2, shellSpeed: 150, range: 240, invuln: 2.5,
};

export const ENEMY = {
  tank:    { model: 'tank',   hp: 1, speed: 9,   turn: 1.1, reload: 3.4, shellSpeed: 78, range: 175, prefer: 60, points: 100 },
  raider:  { model: 'raider', hp: 1, speed: 21,  turn: 2.3, reload: 2.4, shellSpeed: 95, range: 130, prefer: 38, points: 250, hover: 0.6 },
  heavy:   { model: 'heavy',  hp: 2, speed: 6.5, turn: 0.8, reload: 3.8, shellSpeed: 72, range: 195, prefer: 75, points: 400, twin: true },
  boss:    { model: 'boss',   hp: 10, speed: 5.5, turn: 0.65, reload: 2.6, shellSpeed: 82, range: 230, prefer: 85, points: 3000, spread: 3 },
  missile: { model: 'missile', hp: 1, speed: 32, turn: 2.2, points: 300 },
  saucer:  { model: 'saucer', hp: 1, speed: 12, turn: 0.6, points: 500 },
};

export const POWERUPS = ['shield', 'rapid', 'life'];

const SHOTS_IN_AIR = 2;

/** Is this kind one of the fighting enemies (counted for the level quota)? */
export const isFighter = (k) => k === 'tank' || k === 'raider' || k === 'heavy' || k === 'boss';

export class Game {
  /**
   * opts: { level (1-based), difficulty (id), demo (attract mode),
   *         score, lives, seed }
   */
  constructor(opts = {}) {
    this.diff = difficulty(opts.difficulty);
    this.demo = !!opts.demo;
    this.rand = rng(opts.seed ?? (Date.now() & 0xffffffff));
    this.score = opts.score || 0;
    this.lives = opts.lives ?? this.diff.lives;
    this.startLevel = opts.level || 1;
    this.events = [];
    this.time = 0;
    this.stats = { fired: 0, hits: 0, kills: 0, deaths: 0 };
    this.player = {
      x: 0, z: 0, yaw: 0, speed: 0, turnRate: 0, reload: 0, alive: true,
      shield: 0, rapid: 0, invuln: 0, blocked: 0, recoil: 0, treadPhase: 0,
    };
    this.loadLevel(this.startLevel);
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  /** Returns and clears the queued events. */
  drain() { const e = this.events; this.events = []; return e; }

  // --- level setup ---------------------------------------------------------------

  loadLevel(n) {
    this.levelNo = n;
    this.level = levelDef(n);
    const L = this.level, D = this.diff;
    this.quota = this.demo ? 1e9 : Math.max(2, Math.round(L.quota * D.quota));
    this.maxActive = Math.max(1, L.maxActive + D.maxActive);
    this.bossTotal = this.demo ? 0 : L.boss;
    this.bossKilled = 0;
    this.bossSpawned = 0;
    this.killed = 0;
    this.levelFired = 0;
    this.levelHits = 0;
    this.levelTime = 0;
    this.enemies = [];
    this.shells = [];
    this.powerups = [];
    this.debris = [];
    this.sparks = [];
    this.rings = [];
    this.flashes = [];
    this.puffs = [];
    this.spawnTimer = 2.5;
    this.missileTimer = this.nextMissileDelay(true);
    this.saucerTimer = L.saucerEvery ? L.saucerEvery * this.rand.range(0.5, 1) : Infinity;
    this.lightningTimer = this.rand.range(4, 9);
    this.nextId = 1;
    const p = this.player;
    p.x = 0; p.z = 0; p.yaw = 0; p.speed = 0; p.turnRate = 0; p.reload = 0;
    p.alive = true; p.invuln = 1; p.blocked = 0;
    this.obstacles = this.makeObstacles(L);
    this.state = 'intro';
    this.stateT = 0;
    this.emit('levelStart', { level: n });
  }

  makeObstacles(L) {
    const r = rng(L.id * 7919 + 17);
    const list = [];
    const kinds = L.obstacles.kinds;
    // scatter over the whole wrapped world, in loose clusters
    const count = L.obstacles.count;
    let tries = 0;
    while (list.length < count && tries++ < count * 40) {
      const kind = r.weighted(kinds);
      const x = r() * WORLD, z = r() * WORLD;
      const size = SIZES[kind];
      if (Math.hypot(wrap(x), wrap(z)) < 45 + size.r) continue; // keep the start clear
      let ok = true;
      for (const o of list) {
        if (Math.hypot(wrap(o.x - x), wrap(o.z - z)) < o.r + size.r + 22) { ok = false; break; }
      }
      if (!ok) continue;
      list.push({ kind, x, z, yaw: r() * TAU, r: size.r, top: size.top });
    }
    return list;
  }

  nextMissileDelay(first = false) {
    const every = this.level.missileEvery;
    if (!every || this.diff.missiles <= 0) return Infinity;
    const base = every / this.diff.missiles;
    return (first ? base * 0.8 : base) * this.rand.range(0.7, 1.3);
  }

  /** Called by the UI after the "sector cleared" card to go on. */
  nextLevel() {
    if (this.levelNo >= LEVEL_COUNT) return false;
    this.loadLevel(this.levelNo + 1);
    return true;
  }

  get fighters() { return this.enemies.filter((e) => isFighter(e.kind) && !e.dead); }

  // --- main step -----------------------------------------------------------------------

  /**
   * Advances the simulation by dt seconds. input: { throttle: -1..1,
   * turn: -1..1, fire: bool }.
   */
  update(dt, input) {
    this.time += dt;
    this.stateT += dt;
    const st = this.state;
    if (st === 'intro' && this.stateT > 2.6) this.setState('play');
    if (st === 'play' || st === 'intro') this.levelTime += dt;

    if (this.player.alive && st !== 'over' && st !== 'won') this.updatePlayer(dt, input);
    if (st === 'play') this.spawning(dt);
    this.updateEnemies(dt);
    this.updateShells(dt);
    this.updatePowerups(dt);
    this.updateFx(dt);
    this.updateWeather(dt);

    if (st === 'dead' && this.stateT > 3.2) {
      if (this.lives > 0 || this.demo) this.respawn();
      else { this.setState('over'); this.emit('gameOver', { score: this.score }); }
    }
    if (st === 'play' && !this.demo && this.killed >= this.quota && this.bossKilled >= this.bossTotal) {
      this.levelCleared();
    }
  }

  setState(s) { this.state = s; this.stateT = 0; }

  // --- player ---------------------------------------------------------------------------

  updatePlayer(dt, input) {
    const p = this.player;
    const frozen = this.state === 'clear';
    const throttle = frozen ? 0 : clamp(input.throttle || 0, -1, 1);
    const turn = frozen ? 0 : clamp(input.turn || 0, -1, 1);
    const target = throttle >= 0 ? throttle * PLAYER.speed : throttle * PLAYER.reverse;
    const acc = PLAYER.accel * dt;
    p.speed += clamp(target - p.speed, -acc, acc);
    // turning eases in and out a little
    const tTarget = turn * PLAYER.turn;
    p.turnRate += clamp(tTarget - p.turnRate, -6 * dt, 6 * dt);
    p.yaw = (p.yaw + p.turnRate * dt + TAU) % TAU;
    const nx = wrapPos(p.x + Math.sin(p.yaw) * p.speed * dt);
    const nz = wrapPos(p.z + Math.cos(p.yaw) * p.speed * dt);
    p.x = nx; p.z = nz;
    p.treadPhase += (Math.abs(p.speed) + Math.abs(p.turnRate) * 4) * dt;
    // collisions with obstacles and vehicles
    let blocked = false;
    for (const o of this.obstacles) blocked = this.pushOut(p, PLAYER.radius, o.x, o.z, o.r) || blocked;
    for (const e of this.enemies) {
      if (e.dead || e.kind === 'saucer' || e.kind === 'missile') continue;
      blocked = this.pushOut(p, PLAYER.radius, e.x, e.z, e.r) || blocked;
    }
    if (blocked) {
      if (p.blocked <= 0) this.emit('blocked');
      p.blocked = 0.6;
      p.speed *= 0.3;
    } else p.blocked = Math.max(0, p.blocked - dt);

    p.reload = Math.max(0, p.reload - dt);
    p.rapid = Math.max(0, p.rapid - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.recoil = Math.max(0, p.recoil - dt * 4);
    const mine = this.shells.filter((s) => s.owner === 'player').length;
    if (input.fire && p.reload <= 0 && !frozen && mine < SHOTS_IN_AIR) this.playerFire();
  }

  /** Pushes a circle out of another one. Returns true on contact. */
  pushOut(p, r, ox, oz, or) {
    const dx = wrap(p.x - ox), dz = wrap(p.z - oz);
    const d = Math.hypot(dx, dz);
    const min = r + or;
    if (d >= min || d === 0) return false;
    const k = (min - d) / d;
    p.x = wrapPos(p.x + dx * k);
    p.z = wrapPos(p.z + dz * k);
    return true;
  }

  playerFire() {
    const p = this.player;
    p.reload = (p.rapid > 0 ? PLAYER.rapid : PLAYER.reload) / this.diff.reload;
    p.recoil = 1;
    let yaw = p.yaw;
    // aim assist: bend the shot towards an enemy close to the sights
    if (this.diff.aimAssist > 0) {
      let best = null, bestA = this.diff.aimAssist;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = wrap(e.x - p.x), dz = wrap(e.z - p.z);
        const d = Math.hypot(dx, dz);
        if (d > PLAYER.range) continue;
        const a = Math.abs(angDiff(p.yaw, heading(dx, dz)));
        if (a < bestA) { bestA = a; best = heading(dx, dz); }
      }
      if (best !== null) yaw = best;
    }
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    this.shells.push({
      owner: 'player', x: wrapPos(p.x + sx * 3), y: 1.9, z: wrapPos(p.z + sz * 3),
      vx: sx * PLAYER.shellSpeed + Math.sin(p.yaw) * p.speed, vz: sz * PLAYER.shellSpeed + Math.cos(p.yaw) * p.speed,
      life: PLAYER.range / PLAYER.shellSpeed, age: 0,
    });
    this.stats.fired++;
    this.levelFired++;
    this.emit('fire');
  }

  killPlayer(byKind) {
    const p = this.player;
    if (!p.alive || this.state === 'clear') return;
    if (this.demo) { this.emit('shieldHit'); return; }
    if (p.invuln > 0) return;
    if (p.shield > 0) {
      p.shield--;
      p.invuln = 0.6;
      this.emit('shieldHit');
      return;
    }
    p.alive = false;
    p.speed = 0;
    this.lives--;
    this.stats.deaths++;
    this.setState('dead');
    this.shells = this.shells.filter((s) => s.owner === 'player');
    this.emit('death', { by: byKind, lives: this.lives });
  }

  respawn() {
    const p = this.player;
    p.alive = true;
    p.invuln = PLAYER.invuln;
    p.speed = 0;
    p.turnRate = 0;
    p.rapid = 0;
    // push every enemy far away and remove missiles
    this.enemies = this.enemies.filter((e) => e.kind !== 'missile');
    for (const e of this.enemies) {
      const dx = wrap(e.x - p.x), dz = wrap(e.z - p.z);
      const d = Math.hypot(dx, dz);
      if (d < 130) {
        const a = d > 0.1 ? heading(dx, dz) : this.rand() * TAU;
        e.x = wrapPos(p.x + Math.sin(a) * 150);
        e.z = wrapPos(p.z + Math.cos(a) * 150);
      }
      e.reload = Math.max(e.reload, 2.5);
    }
    this.shells = [];
    this.missileTimer = Math.max(this.missileTimer, 12);
    this.setState('play');
    this.emit('respawn');
  }

  levelCleared() {
    const L = this.levelNo, D = this.diff;
    const acc = this.levelFired ? this.levelHits / this.levelFired : 0;
    const bonus = {
      sector: Math.round(500 * L * D.score),
      accuracy: Math.round(Math.floor(acc * 10) * 60 * L * D.score),
      time: Math.round(Math.max(0, 180 - this.levelTime) * 5 * D.score),
    };
    const total = bonus.sector + bonus.accuracy + bonus.time;
    this.score += total;
    this.shells = this.shells.filter((s) => s.owner === 'player');
    // remaining non-fighters vanish
    for (const e of this.enemies) if (e.kind === 'missile') this.destroy(e, false);
    this.setState('clear');
    const last = this.levelNo >= LEVEL_COUNT;
    this.emit('levelClear', { level: L, bonus, total, accuracy: acc, time: this.levelTime, last });
    if (last) this.won = true;
  }

  /** After the final level's card: ends the campaign as a win. */
  finish() { this.setState('won'); this.emit('gameOver', { score: this.score, won: true }); }

  // --- spawning ------------------------------------------------------------------------------

  spawning(dt) {
    const L = this.level, D = this.diff;
    const fighters = this.fighters;
    const regularActive = fighters.filter((e) => e.kind !== 'boss').length;
    const bossActive = fighters.length - regularActive;
    // bosses arrive once 40% of the quota is done
    if (this.bossSpawned < this.bossTotal && bossActive === 0 && this.killed >= Math.floor(this.quota * 0.4)) {
      const n = Math.min(this.bossTotal - this.bossSpawned, L.id === 10 ? 2 : 1);
      for (let i = 0; i < n; i++) {
        const prime = L.id === 12 && this.bossSpawned === this.bossTotal - 1;
        this.spawnEnemy('boss', 170 + i * 30, prime);
      }
      this.emit('bossSpawn', { count: n });
    }
    this.spawnTimer -= dt;
    const remaining = this.quota - this.killed - regularActive;
    if (this.spawnTimer <= 0 && remaining > 0 && regularActive < this.maxActive) {
      this.spawnEnemy(this.rand.weighted(L.mix));
      this.spawnTimer = this.rand.range(1.5, 4) / Math.max(0.6, D.enemySpeed);
    }
    this.missileTimer -= dt;
    if (this.missileTimer <= 0) {
      const maxM = D.missiles >= 2 ? 2 : 1;
      if (this.enemies.filter((e) => e.kind === 'missile').length < maxM) {
        this.spawnEnemy('missile', 230);
        this.emit('missile');
      }
      this.missileTimer = this.nextMissileDelay();
    }
    this.saucerTimer -= dt;
    if (this.saucerTimer <= 0) {
      if (!this.enemies.some((e) => e.kind === 'saucer')) {
        this.spawnEnemy('saucer', 110);
        this.emit('saucer');
      }
      this.saucerTimer = L.saucerEvery * this.rand.range(0.8, 1.3);
    }
  }

  spawnEnemy(kind, dist, prime = false) {
    const p = this.player, D = this.diff, T = ENEMY[kind];
    dist = dist || this.rand.range(150, 220);
    let x = 0, z = 0;
    for (let tries = 0; tries < 20; tries++) {
      // not straight in front at first, so the radar matters
      const a = p.yaw + this.rand.range(0.6, TAU - 0.6);
      x = wrapPos(p.x + Math.sin(a) * dist);
      z = wrapPos(p.z + Math.cos(a) * dist);
      if (!this.obstacles.some((o) => Math.hypot(wrap(o.x - x), wrap(o.z - z)) < o.r + 10)) break;
    }
    const scale = prime ? 1.3 : 1;
    const hp = kind === 'boss' ? Math.max(3, Math.round(T.hp * D.bossHp * (prime ? 1.6 : 1))) : T.hp;
    const e = {
      id: this.nextId++, kind, x, z, y: 0, yaw: heading(wrap(p.x - x), wrap(p.z - z)),
      speed: 0, hp, maxHp: hp, r: SIZES[T.model].r * scale, top: SIZES[T.model].top * scale, scale,
      reload: (2.5 + this.rand() * 2) * D.fireDelay, t: 0, state: 'hunt', stateT: 0,
      wx: x, wz: z, wpT: 0, hitFlash: 0, spawnT: 0, prime, wobble: this.rand() * TAU,
    };
    if (kind === 'missile') { e.y = 1.4; e.life = 26; }
    if (kind === 'saucer') { e.y = 2.2; e.life = 22; e.yaw = this.rand() * TAU; }
    this.enemies.push(e);
    this.emit('spawn', { kind, x, z, id: e.id });
    return e;
  }

  // --- enemies -------------------------------------------------------------------------------

  updateEnemies(dt) {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.t += dt;
      e.stateT += dt;
      e.spawnT += dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      const dx = wrap(p.x - e.x), dz = wrap(p.z - e.z);
      const dist = Math.hypot(dx, dz);
      switch (e.kind) {
        case 'missile': this.updateMissile(e, dt, dx, dz, dist); break;
        case 'saucer': this.updateSaucer(e, dt); break;
        default: this.updateTank(e, dt, dx, dz, dist);
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  updateTank(e, dt, dx, dz, dist) {
    const T = ENEMY[e.kind], D = this.diff, p = this.player;
    const active = this.state === 'play' || this.state === 'intro';
    const speed = T.speed * D.enemySpeed * (this.demo ? 0.8 : 1);
    const turn = T.turn * D.enemyTurn;
    const toPlayer = heading(dx, dz);
    const sight = 260 * D.sight;
    e.reload -= dt;

    // choose where to go
    e.wpT -= dt;
    const reached = Math.hypot(wrap(e.wx - e.x), wrap(e.wz - e.z)) < 8;
    if (e.wpT <= 0 || reached) {
      let ang, d;
      if (!p.alive || !active) {
        ang = this.rand() * TAU; d = 60; // wander
      } else if (e.state === 'evade') {
        ang = toPlayer + Math.PI + (this.rand() < 0.5 ? -1 : 1) * this.rand.range(1.1, 1.7);
        d = T.prefer * this.rand.range(0.8, 1.2);
      } else if (dist > sight) {
        ang = toPlayer + Math.PI + this.rand.range(-0.4, 0.4); d = T.prefer;
      } else {
        ang = toPlayer + Math.PI + this.rand.range(-1, 1);
        d = T.prefer * this.rand.range(0.7, 1.15);
      }
      // the waypoint is around the player: ang points from the player to it
      e.wx = wrapPos(p.x + Math.sin(ang) * d);
      e.wz = wrapPos(p.z + Math.cos(ang) * d);
      e.wpT = this.rand.range(3, 6);
    }
    if (e.state === 'evade' && e.stateT > 2.5) { e.state = 'hunt'; e.stateT = 0; }

    let want = heading(wrap(e.wx - e.x), wrap(e.wz - e.z));
    let moving = 1;
    // aim and fire when close enough and the player is visible
    const canFire = active && p.alive && dist < T.range * (0.8 + 0.2 * D.sight) && !this.demoHold;
    if (canFire && e.reload < 1.2) {
      const lead = D.accuracy >= 0.9 ? dist / (T.shellSpeed * D.shellSpeed) : 0;
      const tx = dx + Math.sin(p.yaw) * p.speed * lead;
      const tz = dz + Math.cos(p.yaw) * p.speed * lead;
      want = heading(tx, tz);
      moving = e.kind === 'raider' ? 0.7 : 0.25;
      if (e.reload <= 0 && Math.abs(angDiff(e.yaw, want)) < 0.06 && this.lineOfSight(e.x, e.z, p.x, p.z)) {
        this.enemyFire(e, want);
        e.reload = T.reload * D.fireDelay * this.rand.range(0.8, 1.3);
        e.state = 'evade'; e.stateT = 0; e.wpT = 0;
      }
    }
    // avoid obstacles: probe ahead and steer away
    const probe = 7 + e.r;
    const px = e.x + Math.sin(e.yaw) * probe, pz = e.z + Math.cos(e.yaw) * probe;
    for (const o of this.obstacles) {
      const ox = wrap(o.x - px), oz = wrap(o.z - pz);
      if (ox * ox + oz * oz < (o.r + e.r + 1.5) ** 2) {
        const side = Math.sin(e.yaw) * wrap(o.z - e.z) - Math.cos(e.yaw) * wrap(o.x - e.x);
        want = e.yaw + (side > 0 ? 1.2 : -1.2);
        moving = 0.5;
        break;
      }
    }
    const diff = angDiff(e.yaw, want);
    e.yaw = (e.yaw + clamp(diff, -turn * dt, turn * dt) + TAU) % TAU;
    const target = speed * moving * Math.max(0, Math.cos(diff));
    e.speed += clamp(target - e.speed, -20 * dt, 12 * dt);
    e.x = wrapPos(e.x + Math.sin(e.yaw) * e.speed * dt);
    e.z = wrapPos(e.z + Math.cos(e.yaw) * e.speed * dt);
    for (const o of this.obstacles) this.pushOut(e, e.r, o.x, o.z, o.r);
    for (const f of this.enemies) {
      if (f !== e && !f.dead && isFighter(f.kind)) this.pushOut(e, e.r * 0.9, f.x, f.z, f.r * 0.9);
    }
    if (p.alive) this.pushOut(e, e.r, p.x, p.z, PLAYER.radius);
    if (T.hover) e.y = T.hover + Math.sin(e.t * 3 + e.wobble) * 0.25;
    // dust behind moving tanks
    if (e.speed > 3 && this.rand() < dt * 6) {
      this.puffs.push({ x: wrapPos(e.x - Math.sin(e.yaw) * e.r), y: 0.4, z: wrapPos(e.z - Math.cos(e.yaw) * e.r), r: 0.6, vr: 1.6, vy: 0.8, t: 0, life: 1.2 });
    }
  }

  enemyFire(e, yaw) {
    const T = ENEMY[e.kind], D = this.diff;
    const err = (1 - D.accuracy) * 0.22;
    const shots = T.spread || (T.twin ? 2 : 1);
    for (let i = 0; i < shots; i++) {
      let a = yaw + this.rand.range(-err, err);
      let ox = 0;
      if (T.spread) a += (i - (shots - 1) / 2) * 0.1;
      if (T.twin) ox = (i === 0 ? -0.55 : 0.55);
      const sx = Math.sin(a), sz = Math.cos(a);
      const mx = Math.cos(e.yaw) * ox, mz = -Math.sin(e.yaw) * ox;
      const v = T.shellSpeed * D.shellSpeed;
      const muzzle = (e.kind === 'boss' ? 8.6 : 4.4) * e.scale;
      this.shells.push({
        owner: 'enemy', x: wrapPos(e.x + sx * muzzle + mx), y: (e.kind === 'boss' ? 4.2 : 2.4) * e.scale, z: wrapPos(e.z + sz * muzzle + mz),
        vx: sx * v, vz: sz * v, life: (T.range * 1.25) / v, age: 0, from: e.kind,
      });
    }
    this.flashes.push({ x: wrapPos(e.x + Math.sin(yaw) * 5 * e.scale), y: 2.4 * e.scale, z: wrapPos(e.z + Math.cos(yaw) * 5 * e.scale), t: 0, life: 0.18, size: 3 });
    this.emit('enemyFire', { x: e.x, z: e.z, kind: e.kind });
  }

  updateMissile(e, dt, dx, dz, dist) {
    const D = this.diff, p = this.player;
    e.life -= dt;
    if (e.life <= 0 || this.state === 'clear') { this.destroy(e, false); return; }
    const speed = ENEMY.missile.speed * Math.sqrt(D.enemySpeed) * (e.spawnT < 1 ? e.spawnT : 1);
    // weave while far away, straight in at the end
    const weave = dist > 50 ? Math.sin(e.t * 2.6 + e.wobble) * 0.75 : 0;
    const want = (p.alive ? heading(dx, dz) : e.yaw) + weave;
    const d = angDiff(e.yaw, want);
    e.yaw = (e.yaw + clamp(d, -ENEMY.missile.turn * dt, ENEMY.missile.turn * dt) + TAU) % TAU;
    e.x = wrapPos(e.x + Math.sin(e.yaw) * speed * dt);
    e.z = wrapPos(e.z + Math.cos(e.yaw) * speed * dt);
    // hop over obstacles ahead
    let ground = 1.4;
    for (const o of this.obstacles) {
      const ax = wrap(o.x - e.x), az = wrap(o.z - e.z);
      const ahead = ax * Math.sin(e.yaw) + az * Math.cos(e.yaw);
      const side = Math.abs(ax * Math.cos(e.yaw) - az * Math.sin(e.yaw));
      if (ahead > -o.r && ahead < o.r + 22 && side < o.r + 2) ground = Math.max(ground, o.top + 2.5);
    }
    e.y += clamp(ground - e.y, -10 * dt, 16 * dt);
    for (const o of this.obstacles) {
      if (Math.hypot(wrap(o.x - e.x), wrap(o.z - e.z)) < o.r && e.y < o.top) { this.destroy(e, true); return; }
    }
    if (p.alive && dist < PLAYER.radius + 2 && e.y < 5) {
      this.destroy(e, true);
      this.killPlayer('missile');
    }
    if (this.rand() < dt * 30) this.puffs.push({ x: e.x, y: e.y, z: e.z, r: 0.3, vr: 1.2, vy: 0.3, t: 0, life: 0.9, hot: true });
  }

  updateSaucer(e, dt) {
    e.life -= dt;
    if (e.life <= 0 || this.state === 'clear') { this.destroy(e, false); return; }
    if (e.stateT > 2.5) { e.stateT = 0; e.want = e.yaw + this.rand.range(-1.4, 1.4); }
    if (e.want !== undefined) e.yaw += clamp(angDiff(e.yaw, e.want), -dt, dt);
    const s = ENEMY.saucer.speed * (0.7 + 0.3 * Math.sin(e.t));
    e.x = wrapPos(e.x + Math.sin(e.yaw) * s * dt);
    e.z = wrapPos(e.z + Math.cos(e.yaw) * s * dt);
    e.y = 2.2 + Math.sin(e.t * 1.7) * 0.6;
    e.spin = (e.spin || 0) + dt * 2.4;
  }

  /** True when no obstacle blocks the straight line between two points. */
  lineOfSight(x1, z1, x2, z2) {
    const dx = wrap(x2 - x1), dz = wrap(z2 - z1);
    const len = Math.hypot(dx, dz);
    if (len < 1) return true;
    const ux = dx / len, uz = dz / len;
    for (const o of this.obstacles) {
      if (o.top < 2.6) continue;
      const ox = wrap(o.x - x1), oz = wrap(o.z - z1);
      const t = ox * ux + oz * uz;
      if (t < 0 || t > len) continue;
      const perp = Math.abs(ox * uz - oz * ux);
      if (perp < o.r * 0.9) return false;
    }
    return true;
  }

  // --- shells ----------------------------------------------------------------------------------

  updateShells(dt) {
    const p = this.player;
    const steps = 3;
    const h = dt / steps;
    for (const s of this.shells) {
      for (let k = 0; k < steps && !s.dead; k++) {
        s.x = wrapPos(s.x + s.vx * h);
        s.z = wrapPos(s.z + s.vz * h);
        s.age += h;
        if (s.age > s.life) { s.dead = true; this.sparkBurst(s.x, 0.3, s.z, 6, '#dust'); break; }
        for (const o of this.obstacles) {
          const dx = wrap(s.x - o.x), dz = wrap(s.z - o.z);
          if (dx * dx + dz * dz < (o.r * 0.92) ** 2 && s.y < o.top) {
            s.dead = true;
            this.sparkBurst(s.x, s.y, s.z, 10, s.owner);
            this.emit('ricochet', { x: s.x, z: s.z, owner: s.owner });
            break;
          }
        }
        if (s.dead) break;
        if (s.owner === 'player') {
          for (const e of this.enemies) {
            if (e.dead) continue;
            const dx = wrap(s.x - e.x), dz = wrap(s.z - e.z);
            const r = e.r + 0.7;
            if (dx * dx + dz * dz < r * r && s.y > e.y - 1 && s.y < e.y + e.top + 1) {
              s.dead = true;
              this.hitEnemy(e, s);
              break;
            }
          }
        } else if (p.alive) {
          const dx = wrap(s.x - p.x), dz = wrap(s.z - p.z);
          if (dx * dx + dz * dz < (PLAYER.radius + 0.5) ** 2) {
            s.dead = true;
            this.sparkBurst(s.x, s.y, s.z, 14, 'enemy');
            this.killPlayer(s.from || 'tank');
          }
        }
      }
    }
    this.shells = this.shells.filter((s) => !s.dead);
  }

  hitEnemy(e, s) {
    this.stats.hits++;
    this.levelHits++;
    e.hp--;
    e.hitFlash = 0.25;
    if (e.hp > 0) {
      this.sparkBurst(s.x, s.y, s.z, 22, 'armor');
      this.emit('armor', { kind: e.kind, x: e.x, z: e.z, hp: e.hp, maxHp: e.maxHp });
      return;
    }
    this.destroy(e, true);
    const pts = Math.round(ENEMY[e.kind].points * this.diff.score * (e.prime ? 2 : 1));
    if (!this.demo) this.score += pts;
    if (isFighter(e.kind)) {
      if (e.kind === 'boss') this.bossKilled++;
      else this.killed++;
      this.stats.kills++;
    }
    this.emit('kill', { kind: e.kind, points: this.demo ? 0 : pts, x: e.x, z: e.z, y: e.y });
    if (e.kind === 'saucer') this.dropPowerup(e.x, e.z);
    else if (e.kind === 'boss' && this.rand() < 0.6) this.dropPowerup(e.x, e.z);
  }

  /** Removes an enemy, with an explosion when boom is true. */
  destroy(e, boom) {
    e.dead = true;
    if (!boom) {
      this.flashes.push({ x: e.x, y: e.y + 1.5, z: e.z, t: 0, life: 0.4, size: 4, fade: true });
      return;
    }
    this.explode(e.x, e.y, e.z, ENEMY[e.kind].model, e.yaw, e.kind === 'boss' ? 2 : e.kind === 'heavy' ? 1.4 : 1, e.scale, e.kind);
  }

  // --- power-ups ----------------------------------------------------------------------------

  dropPowerup(x, z) {
    let kind = this.rand.weighted({ shield: 5, rapid: 4, life: 1.2 });
    if (this.demo) kind = 'shield';
    this.powerups.push({ kind, x, z, y: 1.6, t: 0, life: 24 });
  }

  updatePowerups(dt) {
    const p = this.player;
    for (const u of this.powerups) {
      u.t += dt;
      u.y = 1.6 + Math.sin(u.t * 2.4) * 0.35;
      if (u.t > u.life) u.dead = true;
      if (p.alive && Math.hypot(wrap(u.x - p.x), wrap(u.z - p.z)) < PLAYER.radius + 2.2) {
        u.dead = true;
        if (u.kind === 'shield') p.shield = Math.min(3, p.shield + 1);
        else if (u.kind === 'rapid') p.rapid = 14;
        else if (u.kind === 'life') this.lives = Math.min(9, this.lives + 1);
        if (!this.demo && u.kind !== 'life') this.score += Math.round(50 * this.diff.score);
        this.emit('powerup', { kind: u.kind });
      }
    }
    this.powerups = this.powerups.filter((u) => !u.dead);
  }

  // --- effects -----------------------------------------------------------------------------------

  explode(x, y, z, model, yaw, power = 1, scale = 1, kind = model) {
    const shards = shardsOf(model);
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    for (const s of shards) {
      const lx = s.ox * scale, ly = s.oy * scale, lz = s.oz * scale;
      const wx = lx * cy + lz * sy, wz = -lx * sy + lz * cy;
      const len = Math.hypot(wx, wz) || 1;
      const out = this.rand.range(5, 14) * power;
      this.debris.push({
        m: s.m, x: wrapPos(x + wx), y: y + ly, z: wrapPos(z + wz), yaw,
        vx: (wx / len) * out + this.rand.range(-3, 3), vy: this.rand.range(5, 15) * Math.sqrt(power), vz: (wz / len) * out + this.rand.range(-3, 3),
        ry: this.rand() * TAU, rp: this.rand() * TAU, rr: this.rand() * TAU,
        sy: this.rand.range(-6, 6), sp: this.rand.range(-7, 7), sr: this.rand.range(-7, 7),
        t: 0, life: this.rand.range(2.2, 3.6), scale, kind, bounced: 0,
      });
    }
    this.sparkBurst(x, y + 1.5, z, Math.round(50 * power), 'boom', 22 * power);
    this.rings.push({ x, z, t: 0, life: 0.9 * power, r: 0, max: 16 * power });
    this.flashes.push({ x, y: y + 2, z, t: 0, life: 0.5 * power, size: 9 * power });
    for (let i = 0; i < 6 * power; i++) {
      this.puffs.push({
        x: wrapPos(x + this.rand.range(-2, 2)), y: y + this.rand.range(0.5, 2.5), z: wrapPos(z + this.rand.range(-2, 2)),
        r: this.rand.range(0.8, 1.8), vr: this.rand.range(1.5, 3), vy: this.rand.range(1.5, 3.5), t: 0, life: this.rand.range(1.6, 2.8),
      });
    }
    this.emit('explode', { kind, x, z, power });
  }

  sparkBurst(x, y, z, n, type, speed = 12) {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * TAU, up = this.rand.range(-0.2, 1);
      const v = this.rand.range(0.3, 1) * speed;
      this.sparks.push({
        x, y, z, vx: Math.sin(a) * v * (1 - Math.abs(up) * 0.5), vy: up * v, vz: Math.cos(a) * v * (1 - Math.abs(up) * 0.5),
        t: 0, life: this.rand.range(0.3, 1.1), type,
      });
    }
  }

  updateFx(dt) {
    for (const d of this.debris) {
      d.t += dt;
      d.vy -= 22 * dt;
      d.x = wrapPos(d.x + d.vx * dt);
      d.y += d.vy * dt;
      d.z = wrapPos(d.z + d.vz * dt);
      d.ry += d.sy * dt; d.rp += d.sp * dt; d.rr += d.sr * dt;
      if (d.y < 0.1) {
        d.y = 0.1;
        if (d.vy < -2 && d.bounced < 2) {
          d.vy = -d.vy * 0.35; d.bounced++;
          d.vx *= 0.6; d.vz *= 0.6; d.sy *= 0.5; d.sp *= 0.5; d.sr *= 0.5;
        } else {
          d.vy = 0; d.vx *= 0.9; d.vz *= 0.9; d.sy *= 0.9; d.sp *= 0.9; d.sr *= 0.9;
        }
      }
    }
    this.debris = this.debris.filter((d) => d.t < d.life);
    for (const s of this.sparks) {
      s.t += dt;
      s.vy -= 14 * dt;
      s.x = wrapPos(s.x + s.vx * dt);
      s.y += s.vy * dt;
      s.z = wrapPos(s.z + s.vz * dt);
      if (s.y < 0.05) { s.y = 0.05; s.vy = Math.abs(s.vy) * 0.3; s.vx *= 0.7; s.vz *= 0.7; }
    }
    this.sparks = this.sparks.filter((s) => s.t < s.life);
    if (this.sparks.length > 900) this.sparks.splice(0, this.sparks.length - 900);
    for (const r of this.rings) { r.t += dt; r.r = r.max * Math.sqrt(r.t / r.life); }
    this.rings = this.rings.filter((r) => r.t < r.life);
    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < f.life);
    for (const p of this.puffs) { p.t += dt; p.y += p.vy * dt; p.r += p.vr * dt; }
    this.puffs = this.puffs.filter((p) => p.t < p.life);
    if (this.puffs.length > 300) this.puffs.splice(0, this.puffs.length - 300);
  }

  updateWeather(dt) {
    if (this.level.weather !== 'rain') return;
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = this.rand.range(5, 13);
      this.emit('lightning', { bearing: this.rand() * TAU, strength: this.rand.range(0.6, 1) });
    }
  }

  // --- queries used by the HUD ---------------------------------------------------------------------

  /** Enemies relative to the player: [{ e, dist, rel }] (rel: bearing relative to the heading). */
  relative() {
    const p = this.player;
    return this.enemies.map((e) => {
      const dx = wrap(e.x - p.x), dz = wrap(e.z - p.z);
      return { e, dist: Math.hypot(dx, dz), rel: angDiff(p.yaw, heading(dx, dz)), dx, dz };
    });
  }

  accuracy() { return this.stats.fired ? this.stats.hits / this.stats.fired : 0; }
}
