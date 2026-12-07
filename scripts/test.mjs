// Checks the shape maths, the level ladder, the engine, and thousands of puzzles at every level.
//
//   node scripts/test.mjs          (300 puzzles per level)
//   node scripts/test.mjs 2000     (2000 per level)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Levels = require('../docs/levels.js');
const Shapes = require('../docs/shapes.js');
const Engine = require('../docs/engine.js');

const PER_LEVEL = Number(process.argv[2] || 300);
let failures = 0, checks = 0;
function check(ok, msg) { checks++; if (!ok) { failures++; if (failures <= 30) console.log('FAIL: ' + msg); } }

// ---------- Shape maths ----------
{
  const S = Shapes;
  check(S.ROTS.length === 24, '24 turns');
  // The 24 turns form a group: every product is one of them.
  const keyM = (m) => m.flat().join(',');
  const set = new Set(S.ROTS.map(keyM));
  let closed = true;
  for (const a of S.ROTS) for (const b of S.ROTS) {
    const p = a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
    if (!set.has(keyM(p))) closed = false;
  }
  check(closed, 'turns are closed under composition');
  const screw = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1]];
  const ell = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 1, 0]];
  const branch = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  check(S.isChiral(screw), 'the screw tetracube is chiral');
  check(!S.isChiral(ell), 'a flat L is not chiral');
  check(!S.isChiral(branch), 'the branch tetracube is not chiral');
  check(S.is3D(screw) && !S.is3D(ell), 'is3D');
  // canonKey does not change under any turn or slide.
  const rand = Levels.rng(7);
  for (let i = 0; i < 200; i++) {
    const c = S.grow(4 + (i % 7), rand);
    const k = S.canonKey(c);
    const m = S.ROTS[Math.floor(rand() * 24)];
    const moved = c.map((x) => S.turnCell(m, x).map((v) => v + 3));
    check(S.canonKey(moved) === k, 'canonKey is the same after a turn');
    check(S.isTree(c) && S.connected(c), 'grown shapes are trees');
  }
  // Quaternion helpers.
  const q = S.qAxis([0, 1, 0], 90);
  const v = S.qRotate(q, [1, 0, 0]);
  check(Math.abs(v[0]) < 1e-9 && Math.abs(v[2] + 1) < 1e-9, '90° about y takes x to -z');
  check(Math.abs(S.qAngle([0, 0, 0, 1], S.qAxis([1, 2, 3], 130)) - 130) < 1e-6, 'qAngle');
}

// ---------- Level ladder ----------
{
  const L = Levels, specs = [];
  for (let n = 1; n <= L.MAX_LEVEL; n++) specs[n] = L.levelSpec(n);
  const s1 = specs[1], s50 = specs[50];
  check(s1.cubes === 4 && s1.choices === 2 && s1.turnMax === 60 && s1.tilt === 0 && s1.spin && s1.peek && s1.mirrors === 0 && s1.decoys === 0 && !s1.windowS && s1.penaltyS === 0, 'level 1 settings');
  check(Math.abs(s1.bonusS - 6) < 0.25, 'level 1 bonus about 6 s, got ' + s1.bonusS);
  check(s50.cubes === 10 && s50.choices === 4 && s50.turnMax === 180 && s50.tilt >= 90 && s50.awkward && s50.mirrors === 2 && s50.decoys === 2 && s50.penaltyS === 2, 'level 50 settings');
  for (let n = 2; n <= 50; n++) {
    const a = specs[n - 1], b = specs[n];
    check(b.changes.length === 1, 'one step at level ' + n);
    for (const k of ['cubes', 'choices', 'turnMax', 'turnMin', 'tilt', 'motion', 'mirrors', 'decoys']) check(b[k] >= a[k], k + ' never goes down at level ' + n);
    if (a.windowS) check(b.windowS && b.windowS <= a.windowS, 'window only shrinks at level ' + n);
    check(b.penaltyS >= a.penaltyS, 'penalty never shrinks at ' + n);
  }
  for (let n = 1; n <= 5; n++) check(specs[n].penaltyS === 0 && specs[n].mirrors === 0 && specs[n].cubes <= 5 && specs[n].choices === 2, 'levels 1-5 easy, level ' + n);
  check(specs[5].cubes === 5, '5 cubes by level 5');
  check(specs[5].mirrors === 0 && specs[6].mirrors === 1 && L.MIRROR_LEVEL === 6, 'first mirror at level 6');
  check(specs[10].peek && !specs[11].peek && !specs[11].spin && L.PEEK_END === 11, 'peek ends at 11');
  check(!specs[15].windowS && specs[16].windowS > 0 && L.WINDOW_LEVEL === 16, 'answer window starts at 16');
  check(specs[10].choices === 3 && specs[10].turnMax === 180, '3 choices and any upright turn by 10');
  check(specs[20].cubes === 6 && specs[25].choices === 4 && specs[30].tilt >= 90, 'ladder 11-30');
  check(specs[22].decoys === 1 && specs[20].decoys === 0, 'one-cube-moved decoys at 21-22');
  check(specs[35].mirrors === 2 && specs[36].awkward, 'two mirrors and awkward angle by 36');
  check(specs[41].decoys === 2 && specs[40].decoys === 1, 'only mirror and moved from 41');
  check(specs[46].cubes === 10, '10 cubes by 46');
  for (let n = 1; n <= 50; n++) {
    const s = specs[n];
    check(!s.windowS || s.windowS >= 6, 'window never below 6 s at ' + n);
    check(!s.windowS || s.windowS >= s.expectS * 1.3, 'window leaves room above the expected answer time at ' + n);
    check(s.fastS > 0 && (!s.windowS || s.fastS < s.windowS), 'fast time inside the window at ' + n);
    check(L.levelNews(n) !== '' || n === 1, 'level news at ' + n);
  }
}

// ---------- Puzzles at every level ----------
const rows = [];
for (let n = 1; n <= Levels.MAX_LEVEL; n++) {
  const spec = Levels.levelSpec(n);
  const rand = Levels.rng(1000 + n);
  const ctx = Shapes.newContext();
  const recent = [];
  let repeats = 0, mirrorsSeen = 0, movedSeen = 0, otherSeen = 0, hidden = 0, shapes = 0;
  const t0 = Date.now();
  for (let i = 0; i < PER_LEVEL; i++) {
    const p = Shapes.makePuzzle(spec, rand, ctx);
    const t = p.target.cells;
    const tk = Shapes.canonKey(t), mk = Shapes.canonKey(Shapes.mirror(t));
    const where = `level ${n} puzzle ${i}`;
    check(p.choices.length === spec.choices, `${where}: ${spec.choices} choices`);
    check(t.length === spec.cubes && Shapes.is3D(t) && Shapes.isTree(t), `${where}: target has ${spec.cubes} cubes in 3D`);
    if (spec.mirrors) check(tk !== mk, `${where}: target is chiral`);
    // Exactly one right answer, compared over all 24 turns.
    const same = p.choices.filter((c) => Shapes.canonKey(c.cells) === tk);
    check(same.length === 1 && p.choices[p.answer].kind === 'match' && Shapes.canonKey(p.choices[p.answer].cells) === tk, `${where}: exactly one match`);
    let mirrors = 0;
    for (const c of p.choices) {
      shapes++;
      check(c.cells.length === spec.cubes && Shapes.connected(c.cells), `${where}: every choice has ${spec.cubes} joined cubes`);
      if (Shapes.leastVisible(Shapes.centreCells(c.cells), c.q) < Shapes.MIN_EVERY) hidden++;
      if (c.kind === 'match') continue;
      const k = Shapes.canonKey(c.cells);
      check(k !== tk, `${where}: a decoy is not the target`);
      if (c.kind === 'mirror') { mirrors++; mirrorsSeen++; check(k === mk, `${where}: mirror decoy is the mirror image`); }
      else check(k !== mk, `${where}: non-mirror decoy is not the mirror image`);
      if (c.kind === 'moved') {
        movedSeen++;
        check(spec.decoys >= 1, `${where}: one-cube-moved decoys only from their level`);
        check(Shapes.visibleShare(Shapes.centreCells(c.cells), c.moved, c.q) >= Shapes.MIN_VISIBLE, `${where}: moved cube visible`);
        // Exactly one cube differs: some turn of the decoy shares all but one cube with the target.
        let best = 0;
        for (const m of Shapes.ROTS) {
          const d = c.cells.map((x) => Shapes.turnCell(m, x));
          const tset = new Set(t.map((x) => x.join(',')));
          // Try every alignment that maps some decoy cube onto some target cube.
          for (const a of d) for (const b of t) {
            const off = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            let hit = 0;
            for (const x of d) if (tset.has([x[0] + off[0], x[1] + off[1], x[2] + off[2]].join(','))) hit++;
            if (hit > best) best = hit;
          }
        }
        check(best === spec.cubes - 1, `${where}: moved decoy differs by exactly one cube (shares ${best})`);
      }
      if (c.kind === 'other') { otherSeen++; check(spec.decoys < 2, `${where}: different-shape decoys stop at level 41`); }
    }
    check(mirrors <= spec.mirrors, `${where}: at most ${spec.mirrors} mirrors`);
    check(p.mirrors === mirrors, `${where}: mirror count`);
    // Turns: inside the level's range, around an upright axis when the level has no tilt.
    for (const c of p.choices) {
      const rel = Shapes.qMul(c.q, Shapes.qConj(p.target.q));
      const ang = Shapes.qAngle([0, 0, 0, 1], rel);
      check(ang >= spec.turnMin - 0.01 && ang <= spec.turnMax + 0.01, `${where}: turn ${ang.toFixed(1)}° inside ${spec.turnMin}-${spec.turnMax}`);
      check(Math.abs(ang - c.angle) < 0.01, `${where}: recorded angle`);
      const s = Math.hypot(rel[0], rel[1], rel[2]);
      if (s > 1e-6) {
        const tiltDeg = (Math.acos(Math.min(1, Math.abs(rel[1]) / s)) * 180) / Math.PI;
        check(tiltDeg <= spec.tilt + 0.01, `${where}: axis tilt ${tiltDeg.toFixed(1)}° within ${spec.tilt}°`);
      }
    }
    if (spec.cubes >= 6) check(!recent.includes(p.key), `${where}: no shape repeated within 10 puzzles`);
    if (recent.includes(p.key)) repeats++;
    recent.push(p.key); if (recent.length > 10) recent.shift();
  }
  if (spec.mirrors) check(mirrorsSeen > 0, `level ${n}: mirrors appear`);
  if (spec.decoys >= 1) check(movedSeen > 0, `level ${n}: moved decoys appear`);
  rows.push({ level: n, cubes: spec.cubes, choices: spec.choices, mirrors: mirrorsSeen, moved: movedSeen, other: otherSeen,
    'repeats in 10': repeats, 'shapes with a hidden cube %': ((hidden / shapes) * 100).toFixed(1), 'ms per puzzle': ((Date.now() - t0) / PER_LEVEL).toFixed(1) });
}

// ---------- Engine ----------
{
  const rand = Levels.rng(99);
  const g = Engine.create({ level: 1, rand });
  check(g.clock === 60, 'run starts with 60 s');
  let ready = null;
  for (let i = 0; i < 10; i++) {
    g.step(1000);
    const res = g.tap(g.puzzle.answer, 1000);
    check(res && res.type === 'right', 'right answer');
    if (res.events.some((e) => e.type === 'ready')) ready = i + 1;
    check(g.tap(0) === null, 'taps in the gap are ignored');
    while (g.phase !== 'puzzle') g.step(100);
  }
  check(ready === 10, 'level 2 unlocks after 10 right answers');
  check(g.clock <= Engine.MAX_CLOCK_S, 'clock capped at 90 s');
  const before = g.clock;
  g.tap((g.puzzle.answer + 1) % g.puzzle.choices.length, 500);
  check(g.clock === before && g.streak === 0, 'no penalty at level 1, streak resets');
  const h = Engine.create({ level: 20, rand });
  const c0 = h.clock;
  h.step(h.windowMs + 5);
  check(h.stats.late === 1 && h.phase === 'reveal', 'too slow counts as late');
  check(Math.abs(h.clock - (c0 - (h.windowMs + 5) / 1000 - Levels.levelSpec(20).penaltyS)) < 0.01, 'late answer costs the penalty');
  const pr = Engine.create({ practice: true, rand });
  let ends = 0, mirrorPuzzles = 0;
  for (let i = 0; i < 4; i++) {
    if (pr.puzzle.mirrors) mirrorPuzzles++;
    const res = pr.tap(pr.puzzle.answer, 800);
    if (res.events.some((e) => e.type === 'end')) ends++;
    while (!pr.over && pr.phase !== 'puzzle') pr.step(100);
  }
  check(ends === 1 && pr.over, 'practice ends after 4 puzzles');
  check(mirrorPuzzles >= 1, 'practice includes a mirror');
}

console.table(rows);
console.log(`${checks} checks, ${failures} failed`);
process.exit(failures ? 1 : 0);
