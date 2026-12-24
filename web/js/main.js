// BZT: start-up, the main loop, screens, HUD and the glue between the
// simulation (game.js), the renderer, input and audio.

import { Game, PLAYER, isFighter } from './game.js';
import { Renderer } from './render.js';
import { Sound } from './audio.js';
import { Music } from './music.js';
import { Input } from './input.js';
import { api } from './api.js';
import { LEVELS, LEVEL_COUNT, MENU_MUSIC, level as levelDef } from './levels.js';
import { DIFFICULTIES, difficulty } from './difficulty.js';
import { THEMES, PALETTES, paletteFor, rgba } from './themes.js';
import * as store from './settings.js';
import { wrap, angDiff, heading, clamp } from './engine3d.js';
import { t, N_, pickLang, setLang, liveText, locale, onLang } from './i18n.js';
import { mountFlags, showFlags } from './flags.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') typeof v === 'function' ? liveText(e, v) : (e.textContent = v);
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids) if (c !== null && c !== undefined) e.append(c);
  return e;
};
const fmt = (n) => Math.round(n).toLocaleString(locale());

const app = $('#app');
const STEP = 1 / 120;

let cfg = {
  title: 'BZT: Vector Tank Assault', version: 'offline', difficulties: DIFFICULTIES.map((d) => d.id),
  defaultDifficulty: 'normal', defaultTheme: 'auto', unlockAll: false, music: true, sounds: true,
  quality: 'auto', attractMode: true, perTable: 10, levels: LEVEL_COUNT,
};
let S;            // settings
let renderer, sound, music, input;
let online = true;

const st = {
  mode: 'title',       // title | play | paused | card
  game: null,          // the player's game
  demo: null,          // attract-mode game
  demoT: 0,
  token: null,
  diff: 'normal',
  screen: 'title',
  back: [],
  acc: 0,
  last: 0,
  time: 0,
  autoQ: 'high',
  fps: { n: 0, t: 0, value: 60, slow: 0 },
  hud: {},
  best: {},            // best score per difficulty
  tables: {},
  levelStart: { score: 0, lives: 0 },
  status: '',
  statusUntil: 0,
  statusMsg: '',
  cardTimer: null,
};

// --- start-up ------------------------------------------------------------------------------

async function boot() {
  setLang(pickLang(store.load().lang)); // before the page is filled in
  try { cfg = { ...cfg, ...(await api.config()) }; } catch { online = false; }
  S = store.load(cfg);
  mountFlags((code) => { S.lang = code; store.save(S); });
  st.diff = cfg.difficulties.includes(S.difficulty) ? S.difficulty : cfg.defaultDifficulty;
  renderer = new Renderer($('#view'));
  renderer.safeTop = safeTop();
  sound = new Sound();
  music = new Music(sound);
  input = new Input(S);
  input.attachTouch($('#touch'));
  input.onAction = onAction;
  input.onAny = (dev) => { if (dev === 'touch' && S.touch === 'auto') updateTouch(); };
  st.autoQ = guessQuality();
  applySettings(false);
  buildTitle();
  wireButtons();
  onLang(refreshTexts);
  newDemo(1);
  showScreen('title');
  $('#title-version').textContent = cfg.version ? 'v' + cfg.version : '';
  refreshBest();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden && st.mode === 'play') pause(); });
  // the first gesture anywhere unlocks audio and starts the title music
  const unlock = () => {
    sound.unlock();
    if (st.mode !== 'play' && st.mode !== 'paused') music.play(MENU_MUSIC);
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  app.classList.remove('booting');
  requestAnimationFrame(frame);
  if (!online) toast(t('Offline: playing without the high score server.'));
}

/** Writes the generated text of the screens again after a language change. */
function refreshTexts() {
  const at = focusables().indexOf(document.activeElement);
  buildTitle();
  if (st.screen === 'levels') buildLevels();
  if (st.screen === 'scores') showScores(...st.shown);
  if (st.screen === 'help') buildHelp();
  if (st.screen === 'settings') {
    input.capture = null;
    buildSettings(st.tab);
  }
  if (st.game) pauseSub();
  const name = $('#card input');
  if (name) nameHint(name);
  st.hud = {};
  if (at >= 0) focusables()[at]?.focus({ preventScroll: true });
}

function safeTop() {
  const p = el('div', { style: 'position:fixed;top:0;padding-top:env(safe-area-inset-top,0px);visibility:hidden' });
  document.body.append(p);
  const v = parseFloat(getComputedStyle(p).paddingTop) || 0;
  p.remove();
  return v;
}

function guessQuality() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 700;
  return coarse && small ? 'medium' : 'high';
}

function onResize() {
  renderer.safeTop = safeTop();
  renderer.resize();
  updateRotateHint();
}

// --- settings ------------------------------------------------------------------------------

function applySettings(save = true) {
  const q = S.quality === 'auto' ? st.autoQ : S.quality;
  if (renderer.quality !== q) renderer.setQuality(q);
  renderer.setSettings({ bloom: S.bloom, shake: S.shake, xray: S.xray, fov: S.fov, radarRange: S.radarRange });
  app.classList.toggle('no-scan', !S.scanlines);
  app.classList.toggle('no-vignette', !S.vignette);
  app.classList.toggle('lefty', !!S.leftHanded);
  document.documentElement.style.setProperty('--touch', String(S.touchSize));
  sound.setVolumes(S.vol);
  sound.setEnabled({ music: S.music, sounds: S.sounds });
  $('#btn-music').classList.toggle('off', !S.music);
  $('#fps').classList.toggle('hidden', !S.showFps);
  applyPalette();
  updateTouch();
  if (save) store.save(S);
}

function currentGame() { return st.mode === 'title' ? st.demo : st.game || st.demo; }

function applyPalette() {
  const g = currentGame();
  if (!g) return;
  const L = g.level;
  const pal = paletteFor(L.palette, S.theme, S.custom);
  renderer.setScene(L, pal);
  const root = document.documentElement.style;
  root.setProperty('--hud', pal.hud);
  root.setProperty('--accent', pal.enemy);
  root.setProperty('--danger', pal.danger);
  root.setProperty('--good', pal.good);
  root.setProperty('--special', pal.special);
  root.setProperty('--edge', rgba(pal.hud, 0.35));
  root.setProperty('--glass', rgba(pal.fill, 0.72));
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = pal.sky[0];
}

function touchWanted() {
  if (S.touch === 'on') return true;
  if (S.touch === 'off') return false;
  return input.lastDevice === 'touch' || (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);
}

function updateTouch() {
  $('#touch').classList.toggle('hidden', !(st.mode === 'play' && touchWanted()));
  showFlags(st.mode !== 'play');
  app.classList.toggle('flags-on', st.mode !== 'play');
  updateRotateHint();
}

function updateRotateHint() {
  const portrait = window.innerHeight > window.innerWidth * 1.1;
  $('#rotate').classList.toggle('hidden', !(st.mode === 'play' && portrait && touchWanted() && (st.game && st.game.time < 8)));
}

// --- screens -------------------------------------------------------------------------------

function showScreen(id, push = false) {
  if (push && st.screen) st.back.push(st.screen);
  st.screen = id;
  for (const s of $$('.screen')) s.classList.toggle('on', s.id === id);
  input.gameActive = !id;
  if (id) {
    const first = $(`#${id} .btn.primary`) || $(`#${id} button:not(:disabled)`);
    if (first && input.lastDevice !== 'touch') setTimeout(() => first.focus({ preventScroll: true }), 30);
  }
}

function goBack() {
  sound.play('uiBack');
  const prev = st.back.pop();
  if (prev) showScreen(prev);
  else if (st.mode === 'paused') showScreen('pause');
  else showScreen('title');
}

function wireButtons() {
  app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    sound.unlock();
    const a = b.dataset.action;
    if (a !== 'back') sound.play('ui');
    switch (a) {
      case 'play': startGame(1); break;
      case 'levels': buildLevels(); showScreen('levels', true); break;
      case 'scores': showScores(st.diff); showScreen('scores', true); break;
      case 'settings': buildSettings('controls'); showScreen('settings', true); break;
      case 'help': buildHelp(); showScreen('help', true); break;
      case 'back': goBack(); break;
      case 'resume': resume(); break;
      case 'restart': restartSector(); break;
      case 'quit': quitGame(); break;
    }
  });
  $('#btn-pause').addEventListener('click', () => { if (st.mode === 'play') pause(); });
  $('#btn-music').addEventListener('click', () => toggleMusic());
}

function toggleMusic() {
  S.music = !S.music;
  sound.unlock();
  applySettings();
  toast(S.music ? t('Music on') : t('Music off'));
}

function buildTitle() {
  const picker = $('#diff-picker');
  picker.textContent = '';
  for (const d of DIFFICULTIES) {
    if (!cfg.difficulties.includes(d.id)) continue;
    picker.append(el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(d.id === st.diff), 'data-diff': d.id, text: t(d.label),
      onclick: () => { setDifficulty(d.id); sound.play('uiMove'); },
    }));
  }
  setDifficulty(st.diff, false);
}

function setDifficulty(id, save = true) {
  st.diff = id;
  for (const b of $$('#diff-picker button')) b.setAttribute('aria-checked', String(b.dataset.diff === id));
  $('#diff-blurb').textContent = t(difficulty(id).blurb);
  updateTitleBest();
  if (save) { S.difficulty = id; store.save(S); }
}

function updateTitleBest() {
  const b = st.best[st.diff];
  $('#title-best').textContent = b ? t('Best on {difficulty}: {score} · {name}', { difficulty: t(difficulty(st.diff).label), score: fmt(b.score), name: b.name }) : '';
}

async function refreshBest() {
  if (!online) return;
  try {
    const t = await api.tables();
    st.tables = t.tables || {};
    for (const [d, list] of Object.entries(st.tables)) st.best[d] = list[0] || null;
    updateTitleBest();
  } catch { /* offline */ }
}

function buildLevels() {
  const prog = store.loadProgress();
  const max = cfg.unlockAll ? LEVEL_COUNT : Math.max(1, prog[st.diff] || 1);
  $('#levels-sub').textContent = `${t(difficulty(st.diff).label)} · ${t('{n} of {total} sectors open. Clear a sector to open the next.', { n: Math.min(max, LEVEL_COUNT), total: LEVEL_COUNT })}`;
  const grid = $('#level-grid');
  grid.textContent = '';
  for (const L of LEVELS) {
    const pal = PALETTES[L.palette];
    const locked = L.id > max;
    const b = el('button', {
      type: 'button', class: 'lvl' + (L.boss ? ' boss' : ''), disabled: locked,
      style: `--c1:${pal.horizon};--c2:${pal.line}`,
      onclick: () => startGame(L.id),
    }, el('b', { text: String(L.id).padStart(2, '0') }), el('span', { text: t(L.name) }), el('small', { text: locked ? t('Locked') : t(L.sub) }));
    grid.append(b);
  }
}

// --- scores --------------------------------------------------------------------------------

async function showScores(diff, highlight) {
  const shown = st.shown = [diff, highlight];
  const tabs = $('#score-tabs');
  tabs.textContent = '';
  for (const d of DIFFICULTIES) {
    tabs.append(el('button', {
      type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(d.id === diff), text: t(d.label),
      onclick: () => { sound.play('uiMove'); showScores(d.id); },
    }));
  }
  const table = $('#score-table');
  table.textContent = '';
  table.append(el('tr', {}, el('th', { text: '#' }), el('th', { text: t('Name') }), el('th', { text: t('Score'), style: 'text-align:right' }),
    el('th', { text: t('Sector') }), el('th', { class: 'opt', text: t('Kills') }), el('th', { class: 'opt', text: t('Hit %') }), el('th', { class: 'opt', text: t('Date') })));
  let list = null;
  try { list = (await api.scores(diff)).scores; } catch { list = null; }
  if (shown !== st.shown) return; // another table was asked for meanwhile
  if (!list || !list.length) {
    table.append(el('tr', {}, el('td', { class: 'empty', colspan: '7', text: list ? t('No scores yet. Be the first!') : t('High scores are not available offline.') })));
    return;
  }
  list.forEach((s, i) => {
    const me = highlight && highlight.rank === i + 1;
    table.append(el('tr', { class: me ? 'me' : '' },
      el('td', { class: 'rank', text: String(i + 1) }), el('td', { text: s.name }), el('td', { class: 'score', text: fmt(s.score) }),
      el('td', { text: (s.completed ? '★ ' : '') + s.level }), el('td', { class: 'opt', text: String(s.kills || 0) }),
      el('td', { class: 'opt', text: (s.accuracy || 0) + '%' }), el('td', { class: 'opt', text: new Date(s.date).toLocaleDateString(locale()) })));
  });
}

// --- help ------------------------------------------------------------------------------------

function buildHelp() {
  const k = (a) => S.keys[a].filter(Boolean).map(store.keyName).map((n) => `<kbd>${n}</kbd>`).join(' ');
  $('#help-body').innerHTML = `
    <h3>${t('The battle')}</h3>
    <p>${t('You command a tank on an endless plain, seen through its periscope. Each sector asks you to destroy a number of enemy vehicles; boss sectors also send a Goliath. Clear all twelve sectors to win the campaign.')}</p>
    <h3>${t('Driving')}</h3>
    <p>${t('{forward} drive, {back} reverse, {left} {right} turn, {fire} fire, {pause} pause, {radar} radar range, {music} music.', {
    forward: k('forward'), back: k('back'), left: k('left'), right: k('right'), fire: k('fire'), pause: k('pause'), radar: k('radar'), music: k('music'),
  })}
    ${t('Prefer the old twin-stick feel? Pick <b>Twin treads</b> in Settings → Controls: {leftFwd}/{leftBack} drive the left tread, {rightFwd}/{rightBack} the right one.', {
    leftFwd: k('leftFwd'), leftBack: k('leftBack'), rightFwd: k('rightFwd'), rightBack: k('rightBack'),
  })}</p>
    <p>${t('Gamepad: left stick or D-pad drives, A / RB / RT fire, Y radar range, Start pause. On a phone or tablet, drag anywhere on the left half of the screen to drive and hold <b>FIRE</b> on the right.')}</p>
    <h3>${t('Radar and sights')}</h3>
    <p>${t('The radar at the top shows everything around you; up is straight ahead and the wedge is your field of view. Contacts light up when the sweep passes them. Red arrows at the screen edges point to enemies you cannot see. When an enemy is in your sights they turn red: fire!')}</p>
    <h3>${t('Enemies')}</h3>
    <div class="foes">
      <div class="foe"><b>${t('Tank')}</b><br>${t('The backbone of the enemy. One hit. 100 points.')}</div>
      <div class="foe"><b>${t('Raider')}</b><br>${t('A fast hovering dart that circles close. One hit. 250 points.')}</div>
      <div class="foe"><b>${t('Heavy')}</b><br>${t('Slow, twin-barrelled, takes two hits. 400 points.')}</div>
      <div class="foe"><b>${t('Missile')}</b><br>${t('Weaves in fast and hops over obstacles. Shoot it or sidestep. 300 points.')}</div>
      <div class="foe"><b>${t('Saucer')}</b><br>${t('Harmless and elusive. Shoot it for 500 points and a power-up.')}</div>
      <div class="foe"><b>${t('Goliath')}</b><br>${t('The boss. Many hits, three shells at a time. 3000 points.')}</div>
    </div>
    <h3>${t('Power-ups')}</h3>
    <p>${t('<b class="c-good">Green</b>: shield (absorbs one hit, up to three). <b class="c-special">Yellow</b>: rapid fire for 14 seconds. <b>White</b>: an extra tank. Drive into them to collect them.')}</p>
    <h3>${t('Scoring')}</h3>
    <p>${t('Points depend on the difficulty (from ×0.5 on Super Easy to ×3 on Insane). Clearing a sector earns a sector bonus, an accuracy bonus and a time bonus. The best ten scores of every difficulty make the Top 10.')}</p>`;
}

// --- settings screen ------------------------------------------------------------------------

function row(label, hint, control) {
  return el('div', { class: 'row' }, el('div', { class: 'lbl' }, label, hint ? el('span', { class: 'hint', text: hint }) : null), control);
}
function sw(checked, onchange) {
  const i = el('input', { type: 'checkbox', class: 'switch' });
  i.checked = !!checked;
  i.addEventListener('change', () => { onchange(i.checked); applySettings(); sound.play('uiMove'); });
  return i;
}
function slider(min, max, step, value, onchange) {
  const i = el('input', { type: 'range', min, max, step, value });
  i.addEventListener('input', () => { onchange(parseFloat(i.value)); applySettings(); });
  return i;
}
function select(options, value, onchange) {
  const s = el('select');
  for (const [v, l] of options) s.append(el('option', { value: v, text: l, selected: v === value }));
  s.addEventListener('change', () => { onchange(s.value); applySettings(); sound.play('uiMove'); });
  return s;
}

const QUALITY = { low: N_('Low'), medium: N_('Medium'), high: N_('High') };

function buildSettings(tab) {
  st.tab = tab;
  for (const b of $$('#settings-tabs .tab')) {
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    b.onclick = () => { sound.play('uiMove'); buildSettings(b.dataset.tab); };
  }
  const body = $('#settings-body');
  body.textContent = '';
  if (tab === 'controls') {
    body.append(row(t('Control scheme'), t('Simple: forward/back and turn. Twin treads: each tread on its own keys or stick.'),
      select([['simple', t('Simple')], ['twin', t('Twin treads')]], S.scheme, (v) => { S.scheme = v; buildSettings('controls'); })));
    body.append(el('div', { class: 'section-title', text: t('Keys (click, then press a key)') }));
    const keys = el('div', { class: 'keys' });
    for (const a of store.ACTIONS) {
      if (a.group === 'twin' && S.scheme !== 'twin') continue;
      const r = el('div', { class: 'keyrow' }, el('span', { text: t(a.label) }));
      for (let slot = 0; slot < 2; slot++) {
        const b = el('button', { type: 'button', class: 'kbtn', text: store.keyName(S.keys[a.id][slot]) });
        b.addEventListener('click', () => {
          b.classList.add('wait'); b.textContent = '…';
          input.capture = (code) => {
            b.classList.remove('wait');
            if (code === 'Backspace' || code === 'Delete') S.keys[a.id][slot] = '';
            else if (code !== 'Escape' || a.id === 'pause') {
              // a key belongs to one action only
              for (const o of store.ACTIONS) for (let i = 0; i < 2; i++) if (S.keys[o.id][i] === code) S.keys[o.id][i] = '';
              S.keys[a.id][slot] = code;
            }
            applySettings();
            buildSettings('controls');
          };
        });
        r.append(b);
      }
      keys.append(r);
    }
    body.append(keys);
    body.append(row(t('Reset keys'), t('Back to WASD / arrows, Space to fire.'), el('button', {
      type: 'button', class: 'btn', text: t('Reset'), onclick: () => { S.keys = JSON.parse(JSON.stringify(store.DEFAULT_KEYS)); applySettings(); buildSettings('controls'); },
    })));
    body.append(el('div', { class: 'section-title', text: t('Touch and gamepad') }));
    body.append(row(t('Touch controls'), t('Virtual stick and fire button for phones and tablets.'),
      select([['auto', t('Automatic')], ['on', t('Always')], ['off', t('Never')]], S.touch, (v) => { S.touch = v; })));
    body.append(row(t('Touch control size'), null, slider(0.75, 1.5, 0.05, S.touchSize, (v) => { S.touchSize = v; })));
    body.append(row(t('Left-handed'), t('Fire button on the left, stick on the right.'), sw(S.leftHanded, (v) => { S.leftHanded = v; })));
    body.append(row(t('Vibration'), t('Rumble on hits (gamepads and phones).'), sw(S.haptics, (v) => { S.haptics = v; })));
    body.append(el('p', { class: 'sub', text: t('Gamepads work without setup: left stick / D-pad drive, A, RB or RT fire, Y radar, Start pause. With twin treads, each stick drives one tread.') }));
  } else if (tab === 'look') {
    body.append(el('div', { class: 'section-title', text: t('Theme') }));
    const themes = el('div', { class: 'themes', role: 'radiogroup' });
    const addTheme = (id, label, sw1, sw2) => themes.append(el('button', {
      type: 'button', class: 'theme', role: 'radio', 'aria-checked': String(S.theme === id),
      onclick: () => { S.theme = id; applySettings(); buildSettings('look'); sound.play('uiMove'); },
    }, el('i', { style: `background:linear-gradient(135deg, ${sw1} 45%, ${sw2} 55%)` }), label));
    addTheme('auto', t('Per sector'), '#ff4fd8', '#4ff7ff');
    for (const [id, th] of Object.entries(THEMES)) addTheme(id, t(th.label), th.swatch[0], th.swatch[1]);
    body.append(themes);
    body.append(row(t('Custom colours'), t('Override the theme with your own colours.'), sw(S.custom.enabled, (v) => { S.custom.enabled = v; buildSettings('look'); })));
    if (S.custom.enabled) {
      for (const [k, l] of [['line', t('Scenery lines')], ['enemy', t('Enemies')], ['hud', t('HUD and radar')], ['horizon', t('Horizon')]]) {
        const c = el('input', { type: 'color', value: S.custom[k] });
        c.addEventListener('input', () => { S.custom[k] = c.value; applySettings(); });
        body.append(row(l, null, c));
      }
    }
    body.append(el('div', { class: 'section-title', text: t('Graphics') }));
    body.append(row(t('Quality'), t('Automatic lowers the detail when the frame rate drops (now: {quality}).', { quality: t(QUALITY[renderer.quality]).toLowerCase() }),
      select([['auto', t('Automatic')], ['low', t('Low')], ['medium', t('Medium')], ['high', t('High')]], S.quality, (v) => { S.quality = v; })));
    body.append(row(t('Glow'), t('Bloom around the vector lines.'), slider(0, 2, 0.1, S.bloom, (v) => { S.bloom = v; })));
    body.append(row(t('Field of view'), null, slider(55, 100, 1, S.fov, (v) => { S.fov = v; })));
    body.append(row(t('See-through wireframes'), t('Like the old vector displays: no hidden-line removal.'), sw(S.xray, (v) => { S.xray = v; })));
    body.append(row(t('Gun barrel in view'), null, sw(S.cockpit, (v) => { S.cockpit = v; })));
    body.append(row(t('Scanlines'), null, sw(S.scanlines, (v) => { S.scanlines = v; })));
    body.append(row(t('Vignette'), null, sw(S.vignette, (v) => { S.vignette = v; })));
    body.append(row(t('Screen shake'), null, sw(S.shake, (v) => { S.shake = v; })));
    body.append(row(t('Show frame rate'), null, sw(S.showFps, (v) => { S.showFps = v; })));
  } else if (tab === 'sound') {
    body.append(row(t('Music'), t('A different track for every sector.'), sw(S.music, (v) => { S.music = v; })));
    body.append(row(t('Sound effects'), null, sw(S.sounds, (v) => { S.sounds = v; })));
    body.append(row(t('Master volume'), null, slider(0, 1, 0.05, S.vol.master, (v) => { S.vol.master = v; })));
    body.append(row(t('Music volume'), null, slider(0, 1, 0.05, S.vol.music, (v) => { S.vol.music = v; })));
    body.append(row(t('Effects volume'), null, slider(0, 1, 0.05, S.vol.sfx, (v) => { S.vol.sfx = v; sound.play('fire'); })));
  } else if (tab === 'game') {
    body.append(row(t('Default difficulty'), null,
      select(DIFFICULTIES.map((d) => [d.id, t(d.label)]), st.diff, (v) => setDifficulty(v))));
    body.append(row(t('Sector tips'), t('Show a hint when a sector starts.'), sw(S.tips, (v) => { S.tips = v; })));
    const name = el('input', { type: 'text', maxlength: '16', value: S.name, placeholder: t('Commander') });
    name.addEventListener('change', () => { S.name = name.value.trim().slice(0, 16); applySettings(); });
    body.append(row(t('Player name'), t('Used for the Top 10.'), name));
    if (document.fullscreenEnabled && window.self === window.top) {
      body.append(row(t('Full screen'), null, el('button', { type: 'button', class: 'btn', text: t('Toggle'), onclick: toggleFullscreen })));
    }
    body.append(row(t('Reset progress'), t('Lock all sectors again.'), el('button', {
      type: 'button', class: 'btn danger', text: t('Reset'), onclick: () => { store.resetProgress(); toast(t('Progress reset')); },
    })));
    body.append(row(t('Reset all settings'), null, el('button', {
      type: 'button', class: 'btn danger', text: t('Reset'), onclick: () => { S = { ...store.reset(cfg), lang: S.lang }; input.s = S; applySettings(); buildSettings('game'); toast(t('Settings reset')); },
    })));
  }
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

// --- menu navigation (keyboard / gamepad) -----------------------------------------------------

function focusables() {
  const root = st.screen ? $('#' + st.screen) : null;
  if (!root) return [];
  return $$('button:not(:disabled), input, select', root).filter((e) => e.offsetParent !== null);
}

function onAction(a, arg, ev) {
  if (a === 'pause') {
    if (st.mode === 'play') pause();
    else if (st.mode === 'paused' && st.screen === 'pause') resume();
    return;
  }
  if (a === 'music') { toggleMusic(); return; }
  if (a === 'radar') {
    if (st.mode === 'play') { const r = input.nextRadarRange(); S.radarRange = r; applySettings(); toast(t('Radar range {n} m', { n: r })); }
    return;
  }
  if (a !== 'nav' || !st.screen) return;
  const list = focusables();
  const cur = document.activeElement;
  if (arg === 'back') { if (ev) ev.preventDefault(); const b = $(`#${st.screen} [data-action="back"]`); if (b) goBack(); return; }
  if (arg === 'ok') {
    if (cur && list.includes(cur)) {
      if (ev) ev.preventDefault();
      if (cur.tagName === 'INPUT' && cur.type === 'checkbox') { cur.click(); return; }
      if (cur.tagName === 'BUTTON') cur.click();
    } else if (list[0]) list[0].focus();
    return;
  }
  // value controls take left/right
  if (cur && (arg === 'left' || arg === 'right')) {
    if (cur.type === 'range') {
      if (ev) ev.preventDefault();
      arg === 'left' ? cur.stepDown() : cur.stepUp();
      cur.dispatchEvent(new Event('input'));
      return;
    }
    if (cur.tagName === 'SELECT') {
      if (ev) ev.preventDefault();
      cur.selectedIndex = clamp(cur.selectedIndex + (arg === 'left' ? -1 : 1), 0, cur.options.length - 1);
      cur.dispatchEvent(new Event('change'));
      return;
    }
  }
  if (ev) ev.preventDefault();
  if (!cur || !list.includes(cur)) { list[0]?.focus(); return; }
  const r0 = cur.getBoundingClientRect();
  const c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
  const dir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[arg];
  let best = null, bestScore = Infinity;
  for (const e of list) {
    if (e === cur) continue;
    const r = e.getBoundingClientRect();
    const dx = r.left + r.width / 2 - c0.x, dy = r.top + r.height / 2 - c0.y;
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 4) continue;
    const across = Math.abs(dx * dir[1] - dy * dir[0]);
    const score = along + across * 2.5;
    if (score < bestScore) { bestScore = score; best = e; }
  }
  if (best) {
    best.focus();
    best.scrollIntoView({ block: 'nearest' });
    sound.play('uiMove');
  }
}

// --- game flow -----------------------------------------------------------------------------------

async function startGame(levelNo, keep) {
  sound.unlock();
  sound.play('start');
  clearTimeout(st.cardTimer);
  st.game = new Game({ level: levelNo, difficulty: st.diff, score: keep?.score, lives: keep?.lives });
  st.levelStart = { score: st.game.score, lives: st.game.lives };
  st.mode = 'play';
  st.acc = 0;
  st.hud = {};
  st.back = [];
  showScreen(null);
  app.classList.add('playing');
  $('#hud').classList.remove('hidden');
  renderer.clearCracks();
  applyPalette();
  updateTouch();
  buildLives(true);
  if (touchWanted() && window.self === window.top && document.fullscreenEnabled && !document.fullscreenElement && S.touch !== 'off') {
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }
  if (!keep) {
    st.token = null;
    if (online) {
      try { st.token = (await api.round(st.diff, levelNo)).token; } catch { st.token = null; }
    }
  }
}

function pause() {
  if (st.mode !== 'play') return;
  st.mode = 'paused';
  sound.quiet();
  sound.play('pause');
  music.duck(true);
  input.releaseAll();
  pauseSub();
  showScreen('pause');
  updateTouch();
}

function pauseSub() {
  const g = st.game;
  $('#pause-sub').textContent = `${t('Sector {n}', { n: g.levelNo })} · ${t(g.level.name)} · ${t(difficulty(st.diff).label)}`;
}

function resume() {
  if (st.mode !== 'paused') return;
  st.mode = 'play';
  music.duck(false);
  st.back = [];
  showScreen(null);
  st.last = performance.now();
  updateTouch();
}

function restartSector() {
  const g = st.game;
  const keep = { score: st.levelStart.score, lives: st.levelStart.lives };
  const token = st.token;
  startGame(g.levelNo, keep);
  st.token = token;
}

function quitGame() {
  const g = st.game;
  if (g && g.score > 0) { st.mode = 'card'; gameOverCard(false, true); }
  else toTitle();
}

function toTitle() {
  clearTimeout(st.cardTimer);
  st.mode = 'title';
  st.game = null;
  st.back = [];
  app.classList.remove('playing');
  $('#hud').classList.add('hidden');
  $('#boss-bar').classList.add('hidden');
  $('#status').textContent = '';
  renderer.clearCracks();
  sound.quiet();
  music.duck(false);
  music.play(MENU_MUSIC);
  newDemo(1 + Math.floor(Math.random() * LEVEL_COUNT));
  showScreen('title');
  updateTouch();
  refreshBest();
}

function newDemo(levelNo) {
  st.demo = new Game({ level: levelNo, difficulty: 'normal', demo: true, seed: (Math.random() * 1e9) | 0 });
  st.demo.state = 'play';
  st.demoT = 0;
  if (st.mode === 'title') applyPalette();
}

/** The autopilot of the title screen. */
function demoInput(g) {
  const p = g.player;
  let best = null;
  for (const r of g.relative()) if (isFighter(r.e.kind) || r.e.kind === 'missile') if (!best || r.dist < best.dist) best = r;
  if (!best) return { throttle: 0.5, turn: 0.25, fire: false };
  const turn = clamp(best.rel * 3, -1, 1);
  const throttle = p.blocked > 0 ? -0.6 : best.dist > 70 ? 0.7 : 0.1;
  return { throttle, turn: p.blocked > 0 ? 1 : turn, fire: Math.abs(best.rel) < 0.05 && best.dist < 200 };
}

// --- events of the simulation -------------------------------------------------------------------

function handleEvents(g, events, live) {
  const p = g.player;
  const pos = (e) => {
    const dx = wrap(e.x - p.x), dz = wrap(e.z - p.z);
    const rel = angDiff(p.yaw, heading(dx, dz));
    return { pan: Math.sin(rel) * 0.85, dist: Math.hypot(dx, dz) };
  };
  for (const e of events) {
    switch (e.type) {
      case 'fire':
        if (live) { sound.play('fire'); input.rumble(40, 0.3); }
        renderer.shake = Math.max(renderer.shake, 0.25);
        break;
      case 'enemyFire': if (live) sound.play('enemyFire', pos(e)); break;
      case 'explode': {
        const q = pos(e);
        if (live) sound.play('explode', { ...q, power: e.power });
        if (q.dist < 120) renderer.shake = Math.max(renderer.shake, (1 - q.dist / 120) * 0.9 * e.power);
        break;
      }
      case 'kill':
        if (live && e.points) popup(e, '+' + fmt(e.points));
        if (live && e.kind === 'boss') { setStatus(N_('GOLIATH DESTROYED'), 2.5); renderer.flash = 0.6; renderer.flashColor = '#ffffff'; }
        break;
      case 'armor': if (live) { sound.play('armor', pos(e)); if (e.kind === 'heavy') setStatus(N_('ARMOUR HIT'), 1); } break;
      case 'ricochet': if (live && pos(e).dist < 150) sound.play('ricochet', pos(e)); break;
      case 'blocked': if (live) sound.play('blocked'); break;
      case 'spawn':
        if (live && isFighter(e.kind)) sound.play('spawn', pos(e));
        break;
      case 'saucer': if (live) { sound.play('saucer'); setStatus(N_('UNKNOWN CONTACT'), 2); } break;
      case 'missile': if (live) sound.play('missile'); break;
      case 'bossSpawn':
        if (live) {
          sound.play('bossSpawn');
          setStatus(e.count > 1 ? N_('WARNING · TWIN GOLIATHS') : N_('WARNING · GOLIATH APPROACHING'), 3.5);
          renderer.shake = 0.6;
        }
        break;
      case 'death':
        if (live) {
          sound.play('death');
          input.rumble(500, 1);
          music.duck(true);
          sound.quiet();
          buildLives();
        }
        renderer.crack(0.5 + (Math.random() - 0.5) * 0.3, 0.45 + (Math.random() - 0.5) * 0.2);
        renderer.hurt = 1;
        renderer.shake = 1.4;
        renderer.flash = 0.5;
        renderer.flashColor = '#ffffff';
        break;
      case 'shieldHit':
        if (live) { sound.play('shieldHit'); input.rumble(200, 0.7); setStatus(N_('SHIELD HIT'), 1.2); }
        renderer.hurt = 0.6;
        renderer.shake = 0.7;
        break;
      case 'respawn':
        renderer.clearCracks();
        st.bootT = 0;
        if (live) { sound.play('respawn'); music.duck(false); setStatus(N_('ARMOUR RESTORED'), 1.5); }
        break;
      case 'powerup':
        if (live) {
          sound.play('powerup');
          setStatus({ shield: N_('SHIELD UP'), rapid: N_('RAPID FIRE'), life: N_('EXTRA TANK') }[e.kind], 2);
          if (e.kind === 'life') buildLives();
        }
        break;
      case 'lightning':
        renderer.strike(e.bearing, e.strength);
        if (live) sound.play('thunder', { pan: Math.sin(angDiff(p.yaw, e.bearing)) * 0.7 });
        break;
      case 'levelStart':
        if (live) {
          applyPalette();
          music.play(g.level.music);
          music.duck(false);
          showBanner(g);
          buildLives(true);
        }
        break;
      case 'levelClear':
        if (live) {
          sound.play('clear');
          setStatus(N_('SECTOR CLEARED'), 3);
          music.duck(true);
          if (!e.last) store.unlock(st.diff, e.level + 1);
          clearTimeout(st.cardTimer);
          st.cardTimer = setTimeout(() => clearCard(e), 1800);
        }
        break;
      case 'gameOver':
        if (live && !e.won) {
          sound.play('gameOver');
          setStatus(N_('GAME OVER'), 5);
          clearTimeout(st.cardTimer);
          st.cardTimer = setTimeout(() => { st.mode = 'card'; gameOverCard(false); }, 2200);
        }
        break;
    }
  }
}

function showBanner(g) {
  const b = $('#banner');
  const L = g.level;
  $('#banner-kicker').textContent = t('Sector {n} of {total}', { n: L.id, total: LEVEL_COUNT });
  $('#banner-title').textContent = t(L.name);
  $('#banner-sub').textContent = t(L.sub);
  $('#banner-tip').textContent = S.tips ? t(L.tip) : '';
  b.classList.add('hidden');
  void b.offsetWidth; // restart the animation
  b.classList.remove('hidden');
  clearTimeout(st.bannerT);
  st.bannerT = setTimeout(() => b.classList.add('hidden'), 3300);
}

function popup(e, text) {
  const cam = renderer.cam;
  const c = [0, 0, 0], s = [0, 0];
  cam.toCam(e.x, (e.y || 0) + 3, e.z, c);
  if (!cam.project(c[0], c[1], c[2], s)) return;
  const k = $('#view').clientWidth / renderer.w;
  const d = el('div', { class: 'pop', text, style: `left:${s[0] * k}px;top:${s[1] * k}px` });
  $('#popups').append(d);
  setTimeout(() => d.remove(), 1400);
}

function toast(text) {
  const box = $('#toast');
  box.textContent = text;
  box.classList.remove('hidden');
  clearTimeout(st.toastT);
  st.toastT = setTimeout(() => box.classList.add('hidden'), 2200);
}

// text: the English text; updateHud() translates it
function setStatus(text, secs) { st.statusMsg = text; st.statusUntil = st.time + secs; }

// --- cards ----------------------------------------------------------------------------------------

/** title and the labels of the buttons are functions that return the text. */
function card(title, body, buttons) {
  liveText($('#card-title'), title);
  const b = $('#card-body');
  b.textContent = '';
  b.append(...body);
  const nav = $('#card-buttons');
  nav.textContent = '';
  for (const [label, fn, primary] of buttons) {
    nav.append(el('button', { type: 'button', class: 'btn' + (primary ? ' primary' : ''), text: label, onclick: () => { sound.play('ui'); fn(); } }));
  }
  showScreen('card');
  updateTouch();
}

function clearCard(e) {
  const g = st.game;
  if (!g || st.game.state !== 'clear') return;
  st.mode = 'card';
  sound.quiet();
  const tally = el('div', { class: 'tally' });
  const lines = [
    [() => t('Sector bonus'), e.bonus.sector], [() => t('Accuracy {n}%', { n: Math.round(e.accuracy * 100) }), e.bonus.accuracy],
    [() => t('Time {n} s', { n: Math.round(e.time) }), e.bonus.time],
  ];
  const spans = [];
  for (const [k] of lines) {
    const v = el('span', { text: '0' });
    tally.append(el('span', { text: k }), v);
    spans.push(v);
  }
  const tv = el('span', { class: 'total', text: fmt(g.score - e.total) });
  tally.append(el('span', { class: 'total', text: () => t('Score') }), tv);
  // count up
  let part = 0;
  const from = g.score - e.total;
  const iv = setInterval(() => {
    part = Math.min(1, part + 0.04);
    lines.forEach(([, v], i) => { spans[i].textContent = '+' + fmt(v * part); });
    tv.textContent = fmt(from + e.total * part);
    if (Math.random() < 0.5) sound.play('tally');
    if (part >= 1) clearInterval(iv);
  }, 30);
  const next = () => {
    clearInterval(iv);
    if (e.last) {
      g.finish();
      sound.play('victory');
      gameOverCard(true);
      return;
    }
    g.nextLevel();
    st.levelStart = { score: g.score, lives: g.lives };
    st.mode = 'play';
    showScreen(null);
    updateTouch();
    sound.play('start');
    handleEvents(g, g.drain(), true);
  };
  card(() => (e.last ? t('Final sector cleared') : t('Sector {n} cleared', { n: e.level })),
    [el('p', { class: 'card-text', text: () => (e.last ? t('The Core has fallen.') : t('Next: {name}', { name: t(levelDef(e.level + 1).name) })) }), tally],
    [[() => (e.last ? t('Victory ▶') : t('Next sector ▶')), next, true], [() => t('Quit to title'), () => { clearInterval(iv); quitGame(); }]]);
}

async function gameOverCard(won, abandoned = false) {
  const g = st.game;
  if (!g) return toTitle();
  sound.quiet();
  music.duck(true);
  input.gameActive = false;
  const score = g.score;
  const acc = Math.round(g.accuracy() * 100);
  const stats = el('div', { class: 'tally' },
    el('span', { text: () => t('Sector reached') }), el('span', { text: () => `${g.levelNo} · ${t(g.level.name)}` }),
    el('span', { text: () => t('Enemies destroyed') }), el('span', { text: String(g.stats.kills) }),
    el('span', { text: () => t('Accuracy') }), el('span', { text: acc + '%' }),
    el('span', { text: () => t('Difficulty') }), el('span', { text: () => t(difficulty(st.diff).label) }));
  const title = () => (won ? t('Campaign complete!') : abandoned ? t('Battle abandoned') : t('Game over'));
  const again = () => startGame(1);
  const buttons = [[() => t('Play again'), again, true], [() => t('Top 10'), () => { showScores(st.diff, st.lastRank); showScreen('scores', true); }], [() => t('Title'), toTitle]];
  let qualifies = false;
  if (online && st.token && score > 0) {
    try {
      const list = (await api.scores(st.diff)).scores || [];
      qualifies = list.length < (cfg.perTable || 10) || score > list[list.length - 1].score;
    } catch { qualifies = false; }
  }
  const sub = {
    name: '', score, level: g.levelNo, difficulty: st.diff, kills: g.stats.kills, accuracy: acc,
    completed: !!won, token: st.token,
  };
  if (qualifies) {
    const inp = el('input', { type: 'text', maxlength: '16', value: S.name || '', autocomplete: 'nickname' });
    nameHint(inp);
    const save = async () => {
      const name = inp.value.trim();
      if (!name) { inp.focus(); return; }
      S.name = name; store.save(S);
      sub.name = name;
      await submit(sub);
      st.token = null;
      gameOverDone(title, score, stats, buttons);
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    card(title, [el('div', { class: 'big-score', text: fmt(score) }), el('p', { class: 'card-text', text: () => t('A new Top 10 score! Enter your name:') }),
      el('div', { class: 'name-entry' }, inp), stats],
    [[() => t('Save score'), save, true], [() => t('Skip'), () => { sub.name = S.name || 'Commander'; submit(sub); st.token = null; gameOverDone(title, score, stats, buttons); }]]);
    setTimeout(() => inp.focus(), 60);
    return;
  }
  if (online && st.token && score > 0) {
    // not a Top 10 score: still report the round (the arcade launcher listens for it)
    sub.name = S.name || 'Commander';
    submit(sub);
    st.token = null;
  }
  gameOverDone(title, score, stats, buttons);
}

function nameHint(inp) {
  inp.placeholder = t('Your name');
  inp.setAttribute('aria-label', t('Your name'));
}

function gameOverDone(title, score, stats, buttons) {
  const rank = st.lastRank && st.lastRank.rank;
  const msg = rank ? () => t('Rank #{n} on {difficulty}!', { n: rank, difficulty: t(difficulty(st.diff).label) })
    : online ? null : () => t('Offline: the score was not saved.');
  card(title, [el('div', { class: 'big-score', text: fmt(score) }), msg ? el('p', { class: 'card-text', text: msg }) : null, stats].filter(Boolean), buttons);
}

async function submit(sub) {
  st.lastRank = null;
  try {
    const r = await api.submit(sub);
    st.lastRank = r.accepted ? { rank: r.rank } : null;
    refreshBest();
  } catch (err) {
    toast(t('Could not save the score: {error}', { error: t(err.message) }));
  }
}

// --- HUD ------------------------------------------------------------------------------------------

function buildLives(reset) {
  const g = st.game;
  if (!g) return;
  const box = $('#hud-lives');
  const n = Math.max(0, g.lives);
  const have = box.children.length;
  if (reset || n > have) {
    box.textContent = '';
    for (let i = 0; i < Math.min(n, 9); i++) box.append(el('i'));
  } else if (n < have) {
    const last = [...box.children].reverse().find((c) => !c.classList.contains('lost'));
    if (last) { last.classList.add('lost'); setTimeout(() => last.remove(), 800); }
  }
}

function updateHud(g) {
  const h = st.hud;
  if (h.score !== g.score) {
    const s = $('#hud-score');
    s.textContent = fmt(g.score);
    if (h.score !== undefined) { s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }
    h.score = g.score;
    const best = Math.max(g.score, st.best[st.diff]?.score || 0);
    $('#hud-best').textContent = fmt(best);
  }
  const lvl = `${t('Sector {n}', { n: g.levelNo })} · ${t(g.level.name)}`;
  if (h.lvl !== lvl) { $('#hud-level').textContent = lvl; h.lvl = lvl; }
  const tg = `${Math.min(g.killed, g.quota)}/${g.quota}` + (g.bossTotal ? ` ☠${g.bossKilled}/${g.bossTotal}` : '');
  if (h.tg !== tg) { $('#hud-targets').textContent = tg; h.tg = tg; }
  const p = g.player;
  const pw = `${p.shield}|${Math.ceil(p.rapid)}`;
  if (h.pw !== pw) {
    const box = $('#hud-power');
    box.textContent = '';
    if (p.shield) box.append(el('span', { class: 'shield', text: t('SHIELD ×{n}', { n: p.shield }) }));
    if (p.rapid > 0) box.append(el('span', { class: 'rapid', text: t('RAPID {n}', { n: Math.ceil(p.rapid) }) }));
    h.pw = pw;
  }
  // boss health
  const bosses = g.enemies.filter((e) => e.kind === 'boss');
  const bar = $('#boss-bar');
  if (bosses.length) {
    const hp = bosses.reduce((a, b) => a + b.hp, 0), max = bosses.reduce((a, b) => a + b.maxHp, 0);
    bar.classList.remove('hidden');
    $('#boss-fill').style.width = (100 * hp / max).toFixed(1) + '%';
    bar.firstElementChild.textContent = bosses.some((b) => b.prime) ? t('GOLIATH PRIME') : bosses.length > 1 ? t('TWIN GOLIATHS') : t('GOLIATH');
  } else bar.classList.add('hidden');
  // status line
  let text = '', cls = '';
  if (st.time < st.statusUntil) { text = st.statusMsg; cls = /WARN|OVER|HIT/.test(text) ? 'danger' : ''; }
  else if (p.alive && g.state === 'play') {
    const rel = g.relative();
    const half = Math.atan((renderer.w / 2) / renderer.cam.f);
    const missile = rel.find((r) => r.e.kind === 'missile' && r.dist < 200);
    const fighters = rel.filter((r) => isFighter(r.e.kind)).sort((a, b) => a.dist - b.dist);
    if (missile) { text = N_('MISSILE INBOUND'); cls = 'danger blink'; }
    else if (renderer.target && renderer.target.e.kind !== 'saucer') { text = N_('TARGET IN SIGHTS'); cls = 'danger'; }
    else if (p.blocked > 0) text = N_('PATH BLOCKED');
    else if (fighters.length && fighters.every((f) => Math.abs(f.rel) > half)) {
      const f = fighters[0];
      text = Math.abs(f.rel) > 2.3 ? N_('ENEMY BEHIND') : f.rel < 0 ? N_('ENEMY TO THE LEFT') : N_('ENEMY TO THE RIGHT');
      if (f.dist > 260) text = f.rel < 0 ? N_('ENEMY FAR LEFT') : N_('ENEMY FAR RIGHT');
    }
  }
  if (h.status !== text + cls) {
    const s = $('#status');
    s.textContent = t(text);
    s.className = 'status ' + cls;
    h.status = text + cls;
  }
}

// --- the loop -------------------------------------------------------------------------------------

function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts / 1000;
  let dt = st.last ? now - st.last : 0.016;
  st.last = now;
  dt = Math.min(dt, 0.1);
  st.time += dt;
  measure(dt);

  const inp = input.poll();
  let g;
  if (st.mode === 'title') {
    g = st.demo;
    st.demoT += dt;
    if (cfg.attractMode) {
      st.acc += dt;
      while (st.acc >= STEP) { g.update(STEP, demoInput(g)); st.acc -= STEP; }
    } else {
      g.player.yaw += dt * 0.05;
    }
    handleEvents(g, g.drain(), false);
    if (st.demoT > 50) newDemo((g.levelNo % LEVEL_COUNT) + 1);
  } else {
    g = st.game;
    if (st.mode === 'play' || (st.mode === 'card' && g.state !== 'won')) {
      const live = st.mode === 'play' ? inp : { throttle: 0, turn: 0, fire: false };
      st.acc += dt;
      while (st.acc >= STEP) { g.update(STEP, live); st.acc -= STEP; }
      handleEvents(g, g.drain(), true);
    }
    if (st.mode === 'play') {
      const p = g.player;
      sound.engine(p.speed, p.turnRate, p.alive);
      const saucer = g.relative().find((r) => r.e.kind === 'saucer');
      sound.hum(saucer ? Math.max(0, 1 - saucer.dist / 200) : 0, saucer ? Math.sin(saucer.rel) : 0);
    }
  }
  if (st.bootT !== undefined) st.bootT += dt * 1.6;

  const view = cameraFor(g);
  view.time = st.time;
  view.dt = dt;
  renderer.render(view);
  if (st.mode !== 'title' && g) updateHud(g);
}

function cameraFor(g) {
  const p = g.player;
  const v = {
    game: g, x: p.x, z: p.z, y: PLAYER.eye, yaw: p.yaw, pitch: 0, roll: 0,
    hud: st.mode !== 'title' && st.mode !== 'card', cockpit: S.cockpit && st.mode !== 'title',
  };
  if (st.mode === 'title') {
    // a slow, low cinematic drift behind the autopilot
    v.y = PLAYER.eye + 1.5 + Math.sin(st.time * 0.3) * 0.8;
    v.pitch = -0.02;
    v.yaw = p.yaw + Math.sin(st.time * 0.17) * 0.15;
    return v;
  }
  v.pitch = p.recoil * 0.015;
  // drop in from above at the start of a sector
  if (g.state === 'intro' && g.stateT < 2.3) {
    const t = 1 - g.stateT / 2.3;
    const e = t * t * t;
    v.y += e * 60;
    v.pitch = -e * 0.55;
    v.yaw = p.yaw - e * 1.6;
  }
  if (!p.alive) {
    const d = g.stateT;
    v.y = PLAYER.eye - Math.min(1.4, d * 0.9);
    v.roll = Math.min(0.28, d * 0.35);
    v.pitch = -Math.min(0.12, d * 0.08);
    v.dead = d;
  }
  if (st.bootT !== undefined && st.bootT < 1) v.boot = st.bootT;
  // bounce on the treads
  v.y += Math.sin(p.treadPhase * 2.2) * Math.min(1, Math.abs(p.speed) / 12) * 0.05;
  return v;
}

function measure(dt) {
  const f = st.fps;
  f.n++; f.t += dt;
  if (f.t >= 1) {
    f.value = f.n / f.t;
    f.n = 0; f.t = 0;
    if (S.showFps) $('#fps').textContent = `${f.value.toFixed(0)} fps · ${renderer.quality} · ${renderer.w}×${renderer.h}`;
    // automatic quality: step down after three slow seconds
    if (S.quality === 'auto' && st.mode === 'play') {
      f.slow = f.value < 45 ? f.slow + 1 : 0;
      if (f.slow >= 3 && st.autoQ !== 'low') {
        st.autoQ = st.autoQ === 'high' ? 'medium' : 'low';
        f.slow = 0;
        applySettings(false);
      }
    }
  }
}

// ?debug exposes the state for automated screenshots and tests
if (new URLSearchParams(location.search).has('debug')) window.bzt = { st, get S() { return S; }, get renderer() { return renderer; }, startGame };

boot();
