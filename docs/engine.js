/* Spin Match game engine: puzzles, clock, score, streak and unlocks. No DOM here, so the same code
 * runs the page (app.js shows it) and the Node test scripts (scripts/test.mjs, scripts/simulate.mjs).
 *
 * Time only moves when step(dt) is called, so pausing is exact: the page simply stops calling it.
 * The clock runs only while a puzzle is waiting for an answer (not in the short gap after a right
 * answer, nor while the target turns to show the answer after a mistake).
 */
(function (root) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports;
  const Levels = isNode ? require('./levels.js') : root.SpinLevels;
  const Shapes = isNode ? require('./shapes.js') : root.SpinShapes;

  const START_CLOCK_S = 60;
  const MAX_CLOCK_S = 90;
  const UNLOCK_RIGHT = 10;       // next level unlocks after 10 right answers at level N in one run
  const POINTS_PER_LEVEL = 10;   // a right answer earns 10 x level points
  const FAST_POINTS = 0.5;       // +50% for an answer faster than the level's fast time
  const FAST_TIME_S = 0.5;       // extra seconds on the clock for a fast right answer
  const GAP_MS = 400;            // pause after a right answer before the next puzzle
  const REVEAL_MS = 2000;        // after a mistake: the target turns to line up (0.8 s), then a look
  const ANGLE_BANDS = [45, 90, 135, 180]; // angle cost bands: 0-45, 45-90, 90-135, 135-180 degrees

  // First-run practice: 4 untimed puzzles, the third one a mirror.
  const BASE_PRACTICE = { level: 0, cubes: 5, choices: 2, turnMin: 30, turnMax: 90, tilt: 0, motion: 0, spin: true, peek: true,
    awkward: false, mirrors: 0, decoys: 0, windowS: 0, bonusS: 0, penaltyS: 0, fastS: 3, changes: [] };
  const PRACTICE = [
    Object.assign({}, BASE_PRACTICE),
    Object.assign({}, BASE_PRACTICE, { choices: 3 }),
    Object.assign({}, BASE_PRACTICE, { mirrors: 1, mirrorP: 1 }),
    Object.assign({}, BASE_PRACTICE, { choices: 3, mirrors: 1, mirrorP: 1 }),
  ];

  const band = (angle) => Math.min(ANGLE_BANDS.length - 1, ANGLE_BANDS.findIndex((b) => angle <= b));

  function create(opts) {
    const rand = opts.rand || Math.random;
    const practice = !!opts.practice;
    const level = practice ? 1 : opts.level || 1;
    const ctx = Shapes.newContext();

    const g = {
      practice,
      level,
      spec: practice ? PRACTICE[0] : Levels.levelSpec(level),
      gt: 0,                         // game time in ms (only advances while playing)
      clock: START_CLOCK_S,          // seconds left (practice has no clock)
      score: 0,
      levelRight: 0,                 // right answers at the current level in this run
      readyFor: 0,                   // the next level this run has earned (0 = none yet)
      over: false,
      puzzle: null,
      windowMs: 0,
      age: 0,                        // ms the current puzzle has been waiting (game time)
      phase: 'puzzle',               // 'puzzle' (waiting for a tap), 'gap' (after a right answer), 'reveal' (after a mistake)
      phaseLeft: 0,
      streak: 0,
      practiceDone: 0,
      stats: { right: 0, wrong: 0, late: 0, rtSum: 0, secs: 0, maxLevel: level, bestStreak: 0,
        bands: ANGLE_BANDS.map(() => [0, 0]),   // [ms total, count] of right answers per turn angle band
        mirror: [0, 0],                         // [mirror decoys rejected, puzzles with a mirror] (answered in time)
        cubes: {} },                            // cubes -> [right, total]
    };

    function next() {
      if (practice) g.spec = PRACTICE[Math.min(g.practiceDone, PRACTICE.length - 1)];
      g.puzzle = Shapes.makePuzzle(g.spec, rand, ctx);
      g.windowMs = Math.round((g.spec.windowS || 0) * 1000);
      g.age = 0;
      g.phase = 'puzzle';
    }

    g.setLevel = function (n) {
      g.level = n;
      g.spec = Levels.levelSpec(n);
      g.levelRight = 0;
      g.readyFor = 0;
      g.stats.maxLevel = Math.max(g.stats.maxLevel, n);
      if (g.phase === 'puzzle') next(); // otherwise the next puzzle comes from the new level anyway
    };

    g.addClock = function (s) {
      if (practice) return;
      g.clock = Math.max(0, Math.min(MAX_CLOCK_S, g.clock + s));
    };

    g.canTap = () => !g.over && g.phase === 'puzzle';

    // The player picked choice i. took = answer time in ms (the page measures it from the paint);
    // defaults to the puzzle's age in game time. Returns what happened, or null if the tap is ignored.
    g.tap = function (i, took) {
      if (!g.canTap() || !(i >= 0 && i < g.puzzle.choices.length)) return null;
      return answer(i, false, took == null ? g.age : took);
    };

    function answer(i, late, took) {
      const p = g.puzzle, st = g.stats;
      const ok = !late && i === p.answer;
      const cb = st.cubes[p.cubes] || (st.cubes[p.cubes] = [0, 0]);
      cb[1]++;
      const picked = late ? null : p.choices[i];
      if (p.mirrors && !late) { st.mirror[1]++; if (picked.kind !== 'mirror') st.mirror[0]++; }
      const events = [];
      let res;
      if (ok) {
        st.right++; st.rtSum += took; cb[0]++;
        const b = st.bands[band(p.angle)]; b[0] += took; b[1]++;
        g.streak++;
        st.bestStreak = Math.max(st.bestStreak, g.streak);
        const fast = took < g.spec.fastS * 1000;
        const points = practice ? 0 : Math.round(POINTS_PER_LEVEL * g.level * (fast ? 1 + FAST_POINTS : 1));
        const bonus = practice ? 0 : Math.round((g.spec.bonusS + (fast ? FAST_TIME_S : 0)) * 100) / 100;
        g.score += points;
        g.addClock(bonus);
        res = { type: 'right', took, bonus, points, fast, streak: g.streak, choice: i,
          doubled: g.streak >= 2 && (g.streak & (g.streak - 1)) === 0 };
        if (!practice) {
          g.levelRight++;
          if (!g.readyFor && g.level < Levels.MAX_LEVEL && g.levelRight >= UNLOCK_RIGHT) {
            g.readyFor = g.level + 1;
            events.push({ type: 'ready', level: g.level + 1 });
          }
        }
        g.phase = 'gap'; g.phaseLeft = GAP_MS;
      } else {
        if (late) st.late++; else st.wrong++;
        const pen = practice ? 0 : g.spec.penaltyS;
        g.addClock(-pen);
        res = { type: late ? 'late' : 'wrong', choice: late ? -1 : i, answer: p.answer, kind: picked ? picked.kind : null,
          penalty: pen, lostStreak: g.streak };
        g.streak = 0;
        g.phase = 'reveal'; g.phaseLeft = REVEAL_MS;
      }
      if (practice) {
        g.practiceDone++;
        if (g.practiceDone >= PRACTICE.length) { g.over = true; events.push({ type: 'end' }); }
      }
      if (!practice && g.clock <= 0) { g.over = true; events.push({ type: 'end' }); }
      res.events = events;
      return res;
    }

    // Advance the game by dt milliseconds. Returns the things that happened.
    g.step = function (dt) {
      const events = [];
      if (g.over) return events;
      g.gt += dt;
      g.stats.secs += dt / 1000;
      if (g.phase !== 'puzzle') {
        g.phaseLeft -= dt;
        if (g.phaseLeft <= 0) { next(); events.push({ type: 'next' }); }
        return events;
      }
      g.age += dt;
      if (!practice) {
        g.clock = Math.max(0, g.clock - dt / 1000);
        if (g.clock <= 0) { g.over = true; events.push({ type: 'end' }); return events; }
      }
      if (g.windowMs && g.age >= g.windowMs) {
        const res = answer(-1, true, g.age);
        events.push({ type: 'late', res }, ...res.events);
      }
      return events;
    };

    next();
    return g;
  }

  const api = { create, START_CLOCK_S, MAX_CLOCK_S, UNLOCK_RIGHT, POINTS_PER_LEVEL, FAST_POINTS, FAST_TIME_S, GAP_MS, REVEAL_MS,
    ANGLE_BANDS, PRACTICE, band };
  if (isNode) module.exports = api;
  else root.SpinEngine = api;
})(typeof window !== 'undefined' ? window : this);
