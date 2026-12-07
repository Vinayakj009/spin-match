/* Spin Match shapes and puzzles: shapes made of cubes joined face to face, the 24 turns of a cube,
 * mirror images, decoys, and the puzzle generator. No DOM and no three.js here, so the same code
 * runs the page and the Node test scripts.
 *
 * A shape is a list of integer cells [x, y, z]. Two shapes are "the same shape" when one of the 24
 * turns of the grid makes one into the other (after sliding); canonKey() is the smallest key over
 * all 24 turns, so the check is exact. A shape is chiral (has a left and right hand) when its mirror
 * image has a different canonKey.
 *
 * How shapes are shown: each one is centred on the middle of its cells and turned by a quaternion
 * [x, y, z, w] in a world where y is up, seen by a camera CAM_ELEV degrees above the horizon.
 *
 * Works in the browser (window.SpinShapes) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  const CAM_ELEV = 24;           // camera height above the horizon, degrees (view3d.js uses it too)
  const MAX_SPAN = 4;            // a shape fits in a 4 x 4 x 4 box, so it stays readable
  const MIN_VISIBLE = 0.3;       // a moved cube must show at least 30% of its camera-facing faces
  const MIN_EVERY = 0.12;        // and every cube of every shape should show at least a little (12%)
  const POSE_TRIES = 40;
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  // ---------- The 24 turns of the grid (signed permutation matrices with determinant +1) ----------
  const ROTS = [];
  (function () {
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const p of perms) for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) for (let sz = -1; sz <= 1; sz += 2) {
      const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const sg = [sx, sy, sz];
      for (let r = 0; r < 3; r++) m[r][p[r]] = sg[r];
      const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      if (det === 1) ROTS.push(m);
    }
    if (ROTS.length !== 24) throw new Error('shapes: expected 24 turns, got ' + ROTS.length);
  })();

  const turnCell = (m, c) => [m[0][0] * c[0] + m[0][1] * c[1] + m[0][2] * c[2], m[1][0] * c[0] + m[1][1] * c[1] + m[1][2] * c[2], m[2][0] * c[0] + m[2][1] * c[1] + m[2][2] * c[2]];
  const cellKey = (c) => c[0] + ',' + c[1] + ',' + c[2];

  // Slide to the corner and sort, so equal shapes give equal keys.
  function key(cells) {
    let mx = Infinity, my = Infinity, mz = Infinity;
    for (const c of cells) { if (c[0] < mx) mx = c[0]; if (c[1] < my) my = c[1]; if (c[2] < mz) mz = c[2]; }
    return cells.map((c) => [c[0] - mx, c[1] - my, c[2] - mz]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(cellKey).join(' ');
  }
  function canonKey(cells) {
    let best = null;
    for (const m of ROTS) { const k = key(cells.map((c) => turnCell(m, c))); if (best === null || k < best) best = k; }
    return best;
  }
  const mirror = (cells) => cells.map((c) => [-c[0], c[1], c[2]]);
  const isChiral = (cells) => canonKey(cells) !== canonKey(mirror(cells));
  const sameShape = (a, b) => canonKey(a) === canonKey(b);

  function span(cells) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const c of cells) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); }
    return [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1];
  }
  // Bends in all three directions: the shape is not flat.
  const is3D = (cells) => span(cells).every((s) => s >= 2);
  const fits = (cells) => span(cells).every((s) => s <= MAX_SPAN);
  function neighbourCount(set, c) {
    let n = 0;
    for (const d of DIRS) if (set.has(cellKey([c[0] + d[0], c[1] + d[1], c[2] + d[2]]))) n++;
    return n;
  }
  function connected(cells) {
    const set = new Set(cells.map(cellKey)), seen = new Set([cellKey(cells[0])]), stack = [cells[0]];
    while (stack.length) {
      const c = stack.pop();
      for (const d of DIRS) {
        const k = cellKey([c[0] + d[0], c[1] + d[1], c[2] + d[2]]);
        if (set.has(k) && !seen.has(k)) { seen.add(k); stack.push(k.split(',').map(Number)); }
      }
    }
    return seen.size === cells.length;
  }
  // Every cube touches its neighbours face to face and the shape has no loops (no 2 x 2 blocks), so
  // each cube can be seen and counted.
  function isTree(cells) {
    const set = new Set(cells.map(cellKey));
    let links = 0;
    for (const c of cells) links += neighbourCount(set, c);
    return links / 2 === cells.length - 1 && connected(cells);
  }

  // Grow a shape cube by cube: each new cube touches exactly one cube already there.
  function grow(n, rand) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const cells = [[0, 0, 0]], set = new Set(['0,0,0']);
      let stuck = 0;
      while (cells.length < n && stuck < 200) {
        const c = cells[Math.floor(rand() * cells.length)];
        const d = DIRS[Math.floor(rand() * 6)];
        const p = [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
        const k = cellKey(p);
        if (set.has(k) || neighbourCount(set, p) !== 1 || !fits(cells.concat([p]))) { stuck++; continue; }
        cells.push(p); set.add(k);
      }
      if (cells.length === n) return cells;
    }
    throw new Error('shapes: could not grow a shape of ' + n);
  }

  // A target: a 3D shape, chiral when the puzzle may show its mirror.
  function makeTarget(n, needChiral, rand, avoid) {
    let fallback = null, repeats = 0;
    for (let i = 0; i < 400; i++) {
      const cells = grow(n, rand);
      if (!is3D(cells) || (needChiral && !isChiral(cells))) continue;
      if (avoid && avoid.has(pairKey(cells))) {
        fallback = fallback || cells;
        // Only 4 and 5 cubes have so few shapes that every one was used recently: repeat one.
        if (++repeats >= 40) return fallback;
        continue;
      }
      return cells;
    }
    if (fallback) return fallback;
    throw new Error('shapes: no target of ' + n + ' cubes');
  }
  // The same key for a shape and its mirror image, for "no shape repeated" checks.
  function pairKey(cells) { const a = canonKey(cells), b = canonKey(mirror(cells)); return a < b ? a : b; }

  // A clearly different shape with the same number of cubes.
  function makeOther(target, rand, avoidKeys) {
    for (let i = 0; i < 400; i++) {
      const cells = grow(target.length, rand);
      const k = canonKey(cells);
      if (avoidKeys.has(k)) continue;
      return cells;
    }
    return null;
  }

  // The target with one end cube moved to another spot. Returns { cells, moved } where moved is the
  // index of the moved cube, or null if no move gives a new shape.
  function makeMoved(target, rand, avoidKeys) {
    const set = new Set(target.map(cellKey));
    const ends = target.map((c, i) => i).filter((i) => neighbourCount(set, target[i]) === 1);
    const options = [];
    for (const e of ends) {
      const rest = target.filter((_, i) => i !== e);
      const restSet = new Set(rest.map(cellKey));
      const tried = new Set();
      for (const c of rest) for (const d of DIRS) {
        const p = [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
        const k = cellKey(p);
        if (restSet.has(k) || tried.has(k) || k === cellKey(target[e])) continue;
        tried.add(k);
        if (neighbourCount(restSet, p) !== 1) continue;
        const cells = rest.concat([p]);
        if (!fits(cells) || !isTree(cells)) continue;
        options.push(cells);
      }
    }
    // Shuffle, then take the first that is a new shape.
    for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    for (const cells of options) if (!avoidKeys.has(canonKey(cells))) return { cells, moved: cells.length - 1 };
    return null;
  }

  // ---------- Quaternions [x, y, z, w] ----------
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  function qAxis(axis, deg) {
    const h = (deg * Math.PI) / 360, s = Math.sin(h), l = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    return [(axis[0] / l) * s, (axis[1] / l) * s, (axis[2] / l) * s, Math.cos(h)];
  }
  const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
  function qRotate(q, v) {
    const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), qConj(q));
    return [p[0], p[1], p[2]];
  }
  // The angle of the turn that takes orientation a to orientation b, in degrees (0 to 180).
  function qAngle(a, b) {
    const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
    return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI;
  }
  // A uniformly random orientation (Shoemake).
  function qRandom(rand) {
    const u1 = rand(), u2 = rand() * 2 * Math.PI, u3 = rand() * 2 * Math.PI;
    const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
    return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
  }

  // A turn for one choice: an angle between turnMin and turnMax around an axis that leans at most
  // `tilt` degrees from upright (90 = any axis). Returns { q, axis, angle }.
  function randomTurn(spec, rand) {
    const angle = spec.turnMin + rand() * (spec.turnMax - spec.turnMin);
    let axis;
    if (spec.tilt >= 90) {
      const z = rand() * 2 - 1, t = rand() * 2 * Math.PI, r = Math.sqrt(1 - z * z);
      axis = [r * Math.cos(t), z, r * Math.sin(t)];
    } else {
      const lean = (rand() * spec.tilt * Math.PI) / 180, dir = rand() * 2 * Math.PI;
      axis = [Math.sin(lean) * Math.cos(dir), Math.cos(lean), Math.sin(lean) * Math.sin(dir)];
    }
    const sign = rand() < 0.5 ? -1 : 1;
    return { q: qAxis(axis, sign * angle), axis, angle };
  }
  // The target's own orientation: a pleasant turn around upright, or (awkward) any orientation.
  function randomPose(spec, rand) {
    if (spec.awkward) return qRandom(rand);
    return qMul(qAxis([0, 1, 0], rand() * 360), qAxis([1, 0, 0], (rand() - 0.5) * 16));
  }
  // The pose where the least visible cube shows most, from a few tries (stops at the first good one).
  function bestPose(cells, make) {
    const cc = centreCells(cells);
    let best = null, bestV = -1;
    for (let i = 0; i < POSE_TRIES; i++) {
      const cand = make();
      const v = leastVisible(cc, cand.q);
      if (v > bestV) { best = cand; bestV = v; }
      if (v >= MIN_EVERY) break;
    }
    best.visible = bestV;
    return best;
  }
  const targetPose = (spec, rand, cells) => (cells ? bestPose(cells, () => ({ q: randomPose(spec, rand) })).q : randomPose(spec, rand));

  // ---------- Is a cube visible? ----------
  const centre = (cells) => {
    const m = [0, 0, 0];
    for (const c of cells) for (let i = 0; i < 3; i++) m[i] += c[i] / cells.length;
    return m;
  };
  // Direction from the shape toward the camera, in world space.
  const CAM_DIR = [0, Math.sin((CAM_ELEV * Math.PI) / 180), Math.cos((CAM_ELEV * Math.PI) / 180)];
  // Ray from o along d against the unit cube centred on c: true if it hits (after a tiny start).
  function hitsBox(o, d, c) {
    let t0 = 1e-4, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      const lo = c[i] - 0.5, hi = c[i] + 0.5;
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo || o[i] > hi) return false; continue; }
      let a = (lo - o[i]) / d[i], b = (hi - o[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return false;
    }
    return true;
  }
  // Share of cube `idx`'s camera-facing face area that the camera can see, shown with orientation q
  // (orthographic view, 5 x 5 samples per face).
  function visibleShare(cells, idx, q) {
    const d = qRotate(qConj(q), CAM_DIR); // the camera direction in the shape's own frame
    const c = cells[idx];
    let seen = 0, total = 0;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(d[axis]) < 0.05) continue;
      const s = Math.sign(d[axis]);
      const w = Math.abs(d[axis]); // a face seen edge-on counts for little
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const p = c.slice();
        p[axis] += 0.5 * s; p[u] += (i + 0.5) / 5 - 0.5; p[v] += (j + 0.5) / 5 - 0.5;
        total += w;
        let blocked = false;
        for (let k = 0; k < cells.length && !blocked; k++) if (k !== idx && hitsBox(p, d, cells[k])) blocked = true;
        if (!blocked) seen += w;
      }
    }
    return total ? seen / total : 0;
  }

  // How much the least visible cube of a shape shows, with orientation q (cells already centred).
  function leastVisible(cc, q) {
    let m = 1;
    for (let i = 0; i < cc.length && m > 0; i++) m = Math.min(m, visibleShare(cc, i, q));
    return m;
  }

  // ---------- Puzzles ----------
  // One puzzle: { cubes, target: { cells, q }, choices: [{ cells, q, kind, angle }], answer, angle,
  // mirrors, key }. kind is 'match', 'mirror', 'moved' or 'other'. ctx remembers recent targets.
  function newContext() { return { recent: [] }; }
  const RECENT = 10;

  function decoyKinds(spec, n, rand) {
    const kinds = [];
    let mirrors = 0;
    for (let i = 0; i < n; i++) {
      const mirrorP = spec.mirrorP != null ? spec.mirrorP : spec.decoys === 2 ? 0.6 : 0.5;
      if (mirrors < spec.mirrors && rand() < mirrorP) { kinds.push('mirror'); mirrors++; continue; }
      if (spec.decoys === 2) kinds.push('moved');
      else if (spec.decoys === 1) kinds.push(rand() < 0.6 ? 'moved' : 'other');
      else kinds.push('other');
    }
    return kinds;
  }

  function makePuzzle(spec, rand, ctx) {
    ctx = ctx || newContext();
    const n = spec.cubes;
    const kinds = decoyKinds(spec, spec.choices - 1, rand);
    const needChiral = spec.mirrors > 0;
    for (let attempt = 0; attempt < 50; attempt++) {
      const target = makeTarget(n, needChiral, rand, new Set(ctx.recent));
      const tKey = canonKey(target), mKey = canonKey(mirror(target));
      const avoid = new Set([tKey, mKey]);
      const q0 = targetPose(spec, rand, target);
      const choices = [];
      const t = bestPose(target, () => { const tt = randomTurn(spec, rand); return { q: qMul(tt.q, q0), angle: tt.angle }; });
      choices.push({ cells: target, q: t.q, kind: 'match', angle: t.angle });
      let ok = true;
      for (const kind of kinds) {
        let cells = null, moved = -1;
        if (kind === 'mirror') cells = mirror(target);
        else if (kind === 'other') cells = makeOther(target, rand, avoid);
        else { const m = makeMoved(target, rand, avoid); if (m) { cells = m.cells; moved = m.moved; } }
        if (!cells) { ok = false; break; }
        if (kind !== 'mirror') avoid.add(canonKey(cells)); // decoys differ from each other too
        // Pick a turn that leaves the moved cube in view, and every cube showing if possible.
        const cc = centreCells(cells);
        let turn = null;
        for (let i = 0; i < 30 && !turn; i++) {
          const cand = bestPose(cells, () => { const tt = randomTurn(spec, rand); return { q: qMul(tt.q, q0), angle: tt.angle }; });
          if (moved < 0 || visibleShare(cc, moved, cand.q) >= MIN_VISIBLE) turn = cand;
        }
        if (!turn) { ok = false; break; }
        choices.push({ cells, q: turn.q, kind, angle: turn.angle, moved });
      }
      if (!ok) continue;
      // Shuffle the choices.
      for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
      const answer = choices.findIndex((c) => c.kind === 'match');
      const pk = pairKey(target);
      ctx.recent.push(pk);
      if (ctx.recent.length > RECENT) ctx.recent.shift();
      return { cubes: n, target: { cells: target, q: q0 }, choices, answer, angle: choices[answer].angle,
        mirrors: kinds.filter((k) => k === 'mirror').length, key: pk };
    }
    throw new Error('shapes: could not make a puzzle for level ' + spec.level);
  }
  // Cells moved so the middle of the shape is at the origin (how the page draws them).
  function centreCells(cells) {
    const m = centre(cells);
    return cells.map((c) => [c[0] - m[0], c[1] - m[1], c[2] - m[2]]);
  }
  // Radius of the smallest ball around the middle that holds every cube (corners included).
  function radius(cells) {
    let r = 0;
    for (const c of centreCells(cells)) r = Math.max(r, Math.hypot(Math.abs(c[0]) + 0.5, Math.abs(c[1]) + 0.5, Math.abs(c[2]) + 0.5));
    return r;
  }

  const api = { CAM_ELEV, CAM_DIR, MAX_SPAN, MIN_VISIBLE, ROTS, key, canonKey, pairKey, mirror, isChiral, sameShape, span, is3D, isTree,
    connected, grow, makeTarget, makeOther, makeMoved, qMul, qAxis, qConj, qRotate, qAngle, qRandom, randomTurn, targetPose,
    visibleShare, leastVisible, MIN_EVERY, centreCells, radius, newContext, makePuzzle, turnCell };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpinShapes = api;
})(typeof window !== 'undefined' ? window : this);
