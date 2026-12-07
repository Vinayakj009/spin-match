/* Spin Match levels: every level's settings come from one formula, nothing is written by hand.
 *
 * Ten settings move in small fixed steps ("units") from their level 1 value to their level 50
 * limit. There are 49 units in all, so each level from 2 to 50 takes exactly one step. Each unit
 * has a window of levels it may be taken in (the "ladder" in PLAN.md: 5 cubes by level 5, the first
 * mirror at 6, peek ends at 11, and so on). Inside those windows a seeded pseudo-random choice
 * decides WHICH setting takes each level's step, so the mix is a surprise but the same on every play.
 * A step is only taken if the rest of the ladder can still be finished on time (checked by
 * scheduling the remaining steps earliest-deadline-first).
 * The penalty for a wrong answer and the "fast" time follow their own straight lines.
 *
 * Works in the browser (window.SpinLevels) and in Node (module.exports) for the test scripts.
 */
(function (root) {
  'use strict';

  const MAX_LEVEL = 50;
  const SEED = 20261208;
  const rep = (n, w) => Array.from({ length: n }, () => w);

  // values: what the setting is after 0, 1, 2 … units. win[i]: the levels unit i+1 may be taken in.
  const SETTINGS = [
    { key: 'cubes', values: [4, 5, 6, 7, 8, 9, 10], win: [[2, 5], [12, 16], [21, 26], [31, 35], [36, 40], [41, 46]] },
    { key: 'choices', values: [2, 3, 4], win: [[7, 10], [21, 25]] },
    // Largest turn of the choices, in degrees.
    { key: 'turnMax', values: [60, 90, 120, 150, 180], win: [[4, 7], [7, 8], [8, 9], [9, 10]] },
    // How far the turn's axis may lean from upright, in degrees (90 = any axis).
    { key: 'tilt', values: [0, 20, 40, 60, 90], win: [[12, 15], [16, 18], [19, 22], [23, 30]] },
    // Smallest turn of the choices, in degrees.
    { key: 'turnMin', values: [20, 30, 45, 60], win: [[12, 30], [25, 40], [35, 50]] },
    // 0 = the target spins slowly and can be dragged (peek), 1 = still, 2 = still at an awkward angle.
    { key: 'motion', values: [0, 1, 2], win: [[11, 11], [31, 36]] },
    // Most mirror decoys in one puzzle.
    { key: 'mirrors', values: [0, 1, 2], win: [[6, 6], [31, 35]] },
    // Other decoys: 0 = a different shape, 1 = different shape or one cube moved, 2 = one cube moved only.
    { key: 'decoys', values: [0, 1, 2], win: [[21, 22], [41, 41]] },
    // Seconds to answer each puzzle (0 = no limit).
    { key: 'windowS', values: [0, 30, 28, 26, 24, 22, 20, 19, 18, 17, 16, 15, 14], win: [[16, 16], ...rep(11, [17, 50])] },
    // Time added for a right answer, as a share (%) of the level's expected answer time (see bonusFor).
    { key: 'bonusPct', values: [120, 117, 113, 110, 107, 103, 100, 97, 93, 90, 87, 83, 80], win: rep(12, [3, 50]) },
  ];
  SETTINGS.forEach((s) => {
    s.units = s.values.length - 1;
    if (s.win.length !== s.units) throw new Error('levels: ' + s.key + ' needs a window for every unit');
    s.start = s.win[0][0]; s.end = s.win[s.units - 1][1];
  });

  const PENALTY_FROM = 6;                 // no penalty below this level
  const PENALTY_START = 0.5, PENALTY_END = 2;
  const FAST_SHARE = 0.6;                 // an answer in under 60% of the expected time is "fast"
  const MIRROR_LEVEL = 6, PEEK_END = 11, WINDOW_LEVEL = 16;

  // Expected answer time in seconds for a typical adult at this level. Mental rotation studies find
  // about 1 s plus roughly 1 s for every 60 to 90 degrees of turn for one pair of shapes; turns in
  // depth and bigger shapes are slower, and a player compares the target with about three quarters
  // of the choices. scripts/simulate.mjs plays the levels with the same model.
  function pairTime(angle, s) {
    let t = 0.7 + (angle / 90) * 0.9;
    t *= Math.sqrt(s.cubes / 6);
    if (s.tilt) t *= 1 + 0.25 * (s.tilt / 90);
    if (s.awkward) t *= 1.1;
    if (s.spin) t *= 0.85;
    return t;
  }
  const answerTime = (angle, choices, s) => 0.6 + pairTime(angle, s) * Math.max(1, 0.75 * choices);
  const expectS = (s) => answerTime((s.turnMin + s.turnMax) / 2, s.choices, s);
  // A right answer adds 4 s plus a share of the expected answer time: 6 s at level 1, more as the
  // puzzles get bigger, but a smaller share as the levels go up.
  const bonusFor = (s, pct) => Math.round((4 + (pct / 100) * expectS(s)) * 10) / 10;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Can every remaining unit still be taken inside its window, one per level from level `from`?
  function feasible(done, from) {
    const d = Object.assign({}, done);
    for (let n = from; n <= MAX_LEVEL; n++) {
      const open = SETTINGS.filter((s) => d[s.key] < s.units && s.win[d[s.key]][0] <= n);
      if (open.some((s) => s.win[d[s.key]][1] < n)) return false;
      if (!open.length) return false;
      open.sort((a, b) => a.win[d[a.key]][1] - b.win[d[b.key]][1]);
      d[open[0].key]++;
    }
    return SETTINGS.every((s) => d[s.key] === s.units);
  }

  // steps[n] = the setting key that takes a step at level n; units[n] = units done at level n.
  const steps = [], units = [];
  (function build() {
    const rand = rng(SEED);
    const total = SETTINGS.reduce((t, s) => t + s.units, 0);
    if (total !== MAX_LEVEL - 1) throw new Error('levels: units must add up to ' + (MAX_LEVEL - 1) + ', got ' + total);
    const done = {};
    SETTINGS.forEach((s) => (done[s.key] = 0));
    units[1] = Object.assign({}, done);
    for (let n = 2; n <= MAX_LEVEL; n++) {
      const open = SETTINGS.filter((s) => done[s.key] < s.units && s.win[done[s.key]][0] <= n);
      // Each setting should be about as far along its own window as the level is. The one furthest
      // behind (or closest to its next deadline) is preferred, with a seeded shuffle on top.
      const score = (s) => {
        const behind = ((n - s.start + 1) / (s.end - s.start + 1)) * s.units - done[s.key];
        const slack = s.win[done[s.key]][1] - n;
        return behind + 2 / (slack + 1) + rand() * 0.9;
      };
      const ranked = open.map((s) => ({ s, v: score(s) })).sort((a, b) => b.v - a.v).map((x) => x.s);
      const pick = ranked.find((s) => { done[s.key]++; const ok = feasible(done, n + 1); done[s.key]--; return ok; });
      if (!pick) throw new Error('levels: nothing can step at level ' + n);
      done[pick.key]++;
      steps[n] = [pick.key];
      units[n] = Object.assign({}, done);
    }
  })();

  const round = (x, step) => Math.round(x / step) * step;
  const line = (n, from, a, b) => a + ((b - a) * (n - from)) / (MAX_LEVEL - from);

  function levelSpec(n) {
    n = Math.max(1, Math.min(MAX_LEVEL, Math.round(n) || 1));
    const u = units[n];
    const at = (key) => SETTINGS.find((x) => x.key === key).values[u[key]];
    const penaltyS = n < PENALTY_FROM ? 0 : round(line(n, PENALTY_FROM, PENALTY_START, PENALTY_END), 0.1);
    const windowS = at('windowS');
    const tilt = at('tilt');
    const spec = {
      level: n,
      cubes: at('cubes'),
      choices: at('choices'),
      turnMax: tilt ? 180 : at('turnMax'),
      turnMin: at('turnMin'),
      tilt,
      motion: at('motion'),
      spin: at('motion') === 0,
      peek: at('motion') === 0,
      awkward: at('motion') === 2,
      mirrors: at('mirrors'),
      decoys: at('decoys'),
      windowS,
      bonusPct: at('bonusPct'),
      penaltyS: Number(penaltyS.toFixed(1)),
      changes: n === 1 ? [] : steps[n].slice(),
    };
    spec.expectS = Math.round(expectS(spec) * 10) / 10;
    spec.bonusS = bonusFor(spec, spec.bonusPct);
    spec.fastS = Math.max(1.5, round(spec.expectS * FAST_SHARE, 0.1));
    spec.fastS = Number(spec.fastS.toFixed(1));
    return spec;
  }

  const NEWS = {
    cubes: (s) => `${s.cubes} cubes in each shape`,
    choices: (s) => `${s.choices} shapes to choose from`,
    turnMax: (s) => `bigger turns (up to ${s.turnMax}°)`,
    tilt: (s) => (s.tilt >= 90 ? 'turns around any axis' : `turns that tilt (up to ${s.tilt}°)`),
    turnMin: (s) => `no small turns (at least ${s.turnMin}°)`,
    motion: (s) => (s.motion === 1 ? 'the shape stops spinning and peek ends' : 'the shape is shown at an awkward angle'),
    mirrors: (s) => (s.mirrors === 1 ? 'mirror shapes' : 'up to 2 mirror shapes'),
    decoys: (s) => (s.decoys === 1 ? 'shapes with one cube moved' : 'only mirrors and one-cube-moved shapes'),
    windowS: (s, p) => (p.windowS ? `less time per puzzle (${s.windowS} s)` : `a ${s.windowS} s limit on each puzzle`),
    bonusPct: () => 'a little less extra time per right answer',
  };
  // What is new at level n, in words.
  function levelNews(n) {
    if (n <= 1) return '';
    const s = levelSpec(n), p = levelSpec(n - 1);
    const parts = s.changes.map((k) => NEWS[k](s, p));
    if (n === PENALTY_FROM) parts.push('wrong answers now cost time');
    return parts.join(', ');
  }

  const api = { pairTime, answerTime, expectS, bonusFor, MAX_LEVEL, PENALTY_FROM, MIRROR_LEVEL, PEEK_END, WINDOW_LEVEL, SETTINGS, levelSpec, levelNews, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpinLevels = api;
})(typeof window !== 'undefined' ? window : this);
