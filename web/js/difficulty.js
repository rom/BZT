// The six difficulties. Every factor is relative to "normal".
import { N_ } from './i18n.js';

export const DIFFICULTIES = [
  {
    id: 'super-easy', label: N_('Super Easy'), short: 'S.EASY',
    blurb: N_('Slow, short-sighted enemies, six tanks in reserve and a little aim assist. A gentle first drive.'),
    lives: 6, enemySpeed: 0.55, enemyTurn: 0.6, fireDelay: 2.4, accuracy: 0.35, shellSpeed: 0.65,
    quota: 0.6, maxActive: -1, missiles: 0.3, sight: 0.6, score: 0.5, aimAssist: 0.09, reload: 0.85, bossHp: 0.5,
  },
  {
    id: 'easy', label: N_('Easy'), short: 'EASY',
    blurb: N_('Enemies hesitate before they shoot and often miss. Five tanks in reserve.'),
    lives: 5, enemySpeed: 0.75, enemyTurn: 0.8, fireDelay: 1.6, accuracy: 0.6, shellSpeed: 0.8,
    quota: 0.8, maxActive: 0, missiles: 0.6, sight: 0.8, score: 0.75, aimAssist: 0.05, reload: 0.95, bossHp: 0.75,
  },
  {
    id: 'normal', label: N_('Normal'), short: 'NORMAL',
    blurb: N_('The intended battle. Four tanks, steady enemies, missiles from sector 3 on.'),
    lives: 4, enemySpeed: 1, enemyTurn: 1, fireDelay: 1, accuracy: 0.8, shellSpeed: 1,
    quota: 1, maxActive: 0, missiles: 1, sight: 1, score: 1, aimAssist: 0.025, reload: 1, bossHp: 1,
  },
  {
    id: 'hard', label: N_('Hard'), short: 'HARD',
    blurb: N_('Faster, sharper gunners that lead their shots. Three tanks.'),
    lives: 3, enemySpeed: 1.15, enemyTurn: 1.2, fireDelay: 0.8, accuracy: 0.9, shellSpeed: 1.1,
    quota: 1.15, maxActive: 1, missiles: 1.3, sight: 1.15, score: 1.5, aimAssist: 0, reload: 1, bossHp: 1.25,
  },
  {
    id: 'super-hard', label: N_('Super Hard'), short: 'S.HARD',
    blurb: N_('Packs of enemies, frequent missiles, little room for error. Three tanks.'),
    lives: 3, enemySpeed: 1.3, enemyTurn: 1.4, fireDelay: 0.62, accuracy: 0.95, shellSpeed: 1.2,
    quota: 1.3, maxActive: 1, missiles: 1.6, sight: 1.3, score: 2, aimAssist: 0, reload: 1.05, bossHp: 1.5,
  },
  {
    id: 'insane', label: N_('Insane'), short: 'INSANE',
    blurb: N_('Everything at once, all the time. Two tanks. Good luck, commander.'),
    lives: 2, enemySpeed: 1.5, enemyTurn: 1.7, fireDelay: 0.45, accuracy: 0.98, shellSpeed: 1.35,
    quota: 1.5, maxActive: 2, missiles: 2.2, sight: 1.5, score: 3, aimAssist: 0, reload: 1.1, bossHp: 2,
  },
];

export const DIFF_BY_ID = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));

export function difficulty(id) { return DIFF_BY_ID[id] || DIFF_BY_ID.normal; }
