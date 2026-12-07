// Plays every level with simulated players to check that each level stays survivable: a player who
// gets about 80% right inside the answer window should slowly gain time, and anyone reasonable
// should reach the 10 right answers that unlock the next level.
//
//   node scripts/simulate.mjs            (80% right, typical adult speed)
//   node scripts/simulate.mjs 0.7 1.3    (70% right, 30% slower)
//   node scripts/simulate.mjs 0.8 0.7    (a strong player, 30% faster: should survive every level)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Levels = require('../docs/levels.js');
const Engine = require('../docs/engine.js');

const ACC = Number(process.argv[2] || 0.8);
const SLOW = Number(process.argv[3] || 1);
const RUNS = Number(process.argv[4] || 60), MAX_PUZZLES = 40;

// Answer time model: the typical adult of Levels.answerTime (see levels.js), using this puzzle's real
// turn and number of choices, with a log-normal spread around it.
function answerTime(g, rand) {
  const ms = Levels.answerTime(g.puzzle.angle, g.puzzle.choices.length, g.spec) * 1000;
  const z = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  return ms * SLOW * Math.exp(0.3 * z - 0.045);
}

const rows = [];
let worst = Infinity;
for (let n = 1; n <= Levels.MAX_LEVEL; n++) {
  const rand = Levels.rng(5000 + n);
  let drift = 0, puzzles = 0, unlocked = 0, late = 0, right = 0, rtSum = 0;
  for (let r = 0; r < RUNS; r++) {
    const g = Engine.create({ level: n, rand });
    let cleared = false, k = 0;
    const startClock = g.clock;
    while (!g.over && k < MAX_PUZZLES) {
      const rt = answerTime(g, rand);
      const win = g.windowMs || Infinity;
      if (rt >= win) { g.step(win + 1); late++; }
      else {
        g.step(rt);
        const ok = rand() < ACC;
        const pick = ok ? g.puzzle.answer : (g.puzzle.answer + 1) % g.puzzle.choices.length;
        const res = g.tap(pick, rt);
        if (res && res.type === 'right') { right++; rtSum += rt; }
        if (res && res.events.some((e) => e.type === 'ready')) cleared = true;
      }
      k++;
      while (!g.over && g.phase !== 'puzzle') g.step(100);
    }
    puzzles += k;
    if (cleared || (n === Levels.MAX_LEVEL && g.stats.right >= Engine.UNLOCK_RIGHT)) unlocked++;
    drift += (g.clock - startClock) / k;
  }
  const d = drift / RUNS;
  worst = Math.min(worst, d);
  const s = Levels.levelSpec(n);
  rows.push({ level: n, cubes: s.cubes, choices: s.choices, window: s.windowS || '-', bonus: s.bonusS, penalty: s.penaltyS,
    'avg answer s': (rtSum / right / 1000).toFixed(1), 'late %': ((late / puzzles) * 100).toFixed(1),
    'clock per puzzle s': d.toFixed(2), 'puzzles per run': (puzzles / RUNS).toFixed(0), 'unlock %': ((unlocked / RUNS) * 100).toFixed(0) });
}
console.log(`Simulated player: ${Math.round(ACC * 100)}% right when in time, speed x${SLOW}`);
console.table(rows);
console.log(`Worst clock change per puzzle: ${worst.toFixed(2)} s`);
