/* Spin Match app: screens, input, feedback, saving. The game rules live in engine.js, levels.js and
 * shapes.js; view3d.js draws the shapes. Plain JavaScript modules, no build step, works offline. */
import { ShapeView, hasWebGL } from './view3d.js';

const Levels = window.SpinLevels, Engine = window.SpinEngine, Shapes = window.SpinShapes;
const MAX_LEVEL = Levels.MAX_LEVEL;
const STORE = 'spinmatch.v1';            // every key this app saves starts with "spinmatch."
const RUN_KEY = 'spinmatch.run';         // the run in progress, so closing the app doesn't lose it
const RELOADS_KEY = 'spinmatch.update-reloads';
const HISTORY_DAYS = 60;
const MAX_RUNS = 20;
const POPUP_GUARD_MS = 500;              // the level-up popup ignores input this long
const BIG_LEVELS = [10, 20, 30, 40, 50];
const REPLAY_MS = 800;                   // after a mistake the target turns to line up in this time
const BAND_NAMES = ['0–45°', '45–90°', '90–135°', '135–180°'];
const KIND_TAG = { mirror: '🪞 Mirror', moved: '1 cube moved', other: 'Other shape' };

const $ = (id) => document.getElementById(id);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayKey = () => dayKey(new Date());
const shortDate = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const mins = (secs) => Math.round(secs / 60);
const secsFmt = (x) => String(Number(x.toFixed(2))) + ' s';
const playedFmt = (secs) => (secs <= 0 ? '0 min' : secs < 60 ? 'under 1 min' : mins(secs) + ' min');
const numFmt = (n) => Number(n).toLocaleString('en-GB');
const msFmt = (ms) => (ms == null ? '–' : (ms / 1000).toFixed(1) + ' s');
const avg = (b) => (b && b[1] ? b[0] / b[1] : null);
const pctFmt = (b) => (b && b[1] ? Math.round((b[0] / b[1]) * 100) + '%' : '–');
const osReduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Saved state ----------
function defaults() {
  return { v: 1, unlocked: 1, startLevel: null, best: 0, bestStreak: 0, runs: [], runCount: 0, dailySecs: {},
    right: 0, puzzles: 0, rt: [0, 0], bands: Engine.ANGLE_BANDS.map(() => [0, 0]), mirror: [0, 0], cubes: {},
    settings: { sound: true, motion: osReduce() }, onboarded: false };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.v === 1) {
      const d = defaults();
      return Object.assign(d, s, { settings: Object.assign(d.settings, s.settings) });
    }
  } catch (e) { /* fall through */ }
  return defaults();
}
let S = load();
function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }
const startLevel = () => Math.min(S.unlocked, S.startLevel || S.unlocked);

function pruneHistory() {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - HISTORY_DAYS);
  const c = dayKey(cutoff);
  for (const k of Object.keys(S.dailySecs)) if (k < c) delete S.dailySecs[k];
}

let view = null;

// ---------- Screens and the phone's back button ----------
// The app keeps one extra "guard" history entry, so "back" lands on our popstate handler instead
// of closing the app. We never call history.back() ourselves; only the back button removes it.
let navPushed = false;
function pushNav() { if (!navPushed) { history.pushState({ sm: 1 }, ''); navPushed = true; } }
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id !== 'home' && id !== 'nogl') pushNav();
  if (!view) return;
  if (id === 'home') showcase($('homeShape'), true, false);
  else if (id === 'setup') showcase($('setupShape'), !S.settings.motion, true);
  else if (id !== 'play') view.clear();
}
const isScreen = (id) => $(id).classList.contains('active');

// A shape on the home screen (spinning) or the how-to card (drag to turn).
let showcaseShape = null;
function showcase(el, spin, drag) {
  if (!showcaseShape) showcaseShape = Shapes.makeTarget(6, true, Math.random);
  const q = Shapes.qMul(Shapes.qAxis([0, 1, 0], 35), Shapes.qAxis([1, 0, 0], 8));
  view.setSlots([{ el, cells: showcaseShape, q, R: Shapes.radius(showcaseShape) * 1.05, spin: spin && !S.settings.motion, drag }]);
}

// ---------- Sound (generated, no files) ----------
let actx = null;
function audio() {
  if (!S.settings.sound) return null;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  } catch (e) { return null; }
}
function tone(freq, start, dur, type = 'sine', vol = 0.16) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
// Brass-like note for the streak horns (as in Spelling Bee).
function horn(freq, start, dur) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + start;
  const f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(2600, t + 0.08);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.05);
  g.gain.setValueAtTime(0.14, t + dur - 0.08); g.gain.linearRampToValueAtTime(0, t + dur);
  f.connect(g).connect(a.destination);
  [1, 1.005, 0.5].forEach((m) => {
    const o = a.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = freq * m;
    o.connect(f); o.start(t); o.stop(t + dur + 0.05);
  });
}
const sfx = {
  right: () => { tone(880, 0, 0.09, 'triangle'); tone(1320, 0.05, 0.12, 'triangle'); },
  wrong: () => tone(180, 0, 0.22, 'square', 0.08),
  tick: () => tone(1000, 0, 0.04, 'sine', 0.06),
  swoosh: () => { tone(520, 0, 0.25, 'sine', 0.06); tone(780, 0.12, 0.3, 'sine', 0.05); },
  level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.18, 'triangle')),
  horns: () => { horn(392, 0, 0.22); horn(392, 0.25, 0.22); horn(523, 0.5, 0.6); },
  end: () => [523, 392, 330].forEach((f, i) => tone(f, i * 0.14, 0.25, 'triangle')),
};

// ---------- Feedback ----------
function floatText(text, cls) {
  const el = document.createElement('span');
  el.className = cls; el.textContent = text;
  $('float').appendChild(el);
  setTimeout(() => el.remove(), 850);
}
function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
// Star burst over the play area (big one for a doubled streak), as in Spelling Bee.
function celebrate(big) {
  if (S.settings.motion) return;
  const b = $('burst');
  b.innerHTML = '';
  const bits = big ? ['🎺', '🎉', '🔥', '⭐', '🏆'] : ['⭐', '🌟', '✨', '🎉', '🧊'];
  const n = big ? 24 : 12;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    const ang = (Math.PI * 2 * i) / n;
    const dist = (big ? 130 : 90) + Math.random() * 60;
    s.textContent = pick(bits);
    s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    s.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
    s.style.setProperty('--rot', Math.random() * 360 - 180 + 'deg');
    b.appendChild(s);
  }
  clearTimeout(celebrate.t);
  celebrate.t = setTimeout(() => (b.innerHTML = ''), 1200);
}
function setMessage(text, cls) {
  const m = $('message');
  m.textContent = text;
  m.className = 'message ' + (cls || '');
  clearTimeout(setMessage.t);
  if (text) setMessage.t = setTimeout(() => { m.textContent = ''; }, cls === 'big' ? 2200 : cls === 'bad' ? 2000 : 1200);
}

// ---------- A run ----------
// RUN = { g: engine, practice, upTo: level the "↑" button goes to, popup: level being offered,
//         popupAt: when it opened, newUnlocks: [levels], bestBefore, streakBefore, paintedAt, slots }
let RUN = null;

function startRun(practice) {
  const lvl = practice ? 1 : startLevel();
  RUN = {
    g: Engine.create({ level: lvl, practice }),
    practice, upTo: 0, popup: 0, popupAt: 0, newUnlocks: [], bestBefore: S.best, streakBefore: S.bestStreak, paintedAt: 0, slots: [],
  };
  $('upBtn').hidden = true;
  $('practiceNote').hidden = !practice;
  $('play').classList.toggle('practice', practice);
  $('float').innerHTML = ''; $('burst').innerHTML = '';
  setMessage('');
  show('play');
  lastFrame = performance.now();
  renderPuzzle();
  renderHud(true);
}

const running = () => RUN && !RUN.g.over && isScreen('play') && !document.hidden && !popupOpen() && !askOpen();

// Draws the current puzzle: the target and a tile for each choice. Answer time is measured from the
// frame after the shapes are painted (two animation frames later).
function renderPuzzle() {
  if (!RUN) return;
  const g = RUN.g, p = g.puzzle, spec = g.spec;
  const box = $('choices');
  box.className = 'choices n' + p.choices.length;
  box.innerHTML = p.choices.map((c, i) =>
    `<button class="tile" data-i="${i}" aria-label="Choice ${i + 1}"><span class="num">${i + 1}</span><span class="mark"></span><span class="tag"></span></button>`).join('');
  const target = $('target');
  target.classList.remove('good', 'bad');
  target.classList.toggle('peek', !!spec.peek);
  $('windowTrack').classList.toggle('off', !g.windowMs);
  renderWindow();
  // One size for every shape of the puzzle, so size gives no clue.
  const R = Math.max(Shapes.radius(p.target.cells), ...p.choices.map((c) => Shapes.radius(c.cells)));
  const tiles = [...box.children];
  RUN.slots = view.setSlots([
    { el: target, cells: p.target.cells, q: p.target.q, R, spin: !!spec.spin && !S.settings.motion, drag: !!spec.peek },
    ...p.choices.map((c, i) => ({ el: tiles[i], cells: c.cells, q: c.q, R: R * 1.08 })),
  ]);
  RUN.paintedAt = 0;
  const run = RUN;
  requestAnimationFrame(() => requestAnimationFrame(() => { if (RUN === run && run.g.puzzle === p) run.paintedAt = performance.now(); }));
}
function renderWindow() {
  const g = RUN.g;
  if (!g.windowMs) return;
  const left = g.phase === 'puzzle' ? Math.max(0, 1 - g.age / g.windowMs) : 0;
  const bar = $('windowBar');
  bar.style.width = left * 100 + '%';
  bar.classList.toggle('low', left < 0.3);
}

// The player chose a tile (tap or key). Taps between puzzles are ignored, never counted wrong.
function choose(i) {
  if (!running()) return;
  const g = RUN.g;
  const took = RUN.paintedAt ? performance.now() - RUN.paintedAt : g.age;
  const tile = document.querySelector(`.tile[data-i="${i}"]`);
  const res = g.tap(i, Math.max(0, took));
  if (!res) return;
  if (tile) { tile.classList.add('down'); setTimeout(() => tile.classList.remove('down'), 120); }
  handle(res, tile);
}

function handle(res, tile) {
  const target = $('target');
  const p = RUN.g.puzzle;
  if (res.type === 'right') {
    if (tile) { tile.classList.add('good'); tile.querySelector('.mark').textContent = '✓'; }
    target.classList.add('good');
    if (!RUN.practice) floatText('+' + secsFmt(res.bonus), 'good');
    if (res.points) floatText('+' + res.points, 'pts');
    if (!RUN.practice) restartAnim($('timerText'), 'bump');
    if (res.doubled) {
      sfx.horns(); celebrate(true);
      setMessage(`🎺 ${res.streak} in a row! 🎺`, 'big');
      restartAnim($('streak'), 'boom');
    } else {
      sfx.right(); celebrate(false);
      setMessage(res.fast && !RUN.practice ? pick(['Lightning!', 'So quick!', 'Speedy!']) : pick(['Great job!', 'Super!', 'You got it!', 'Well done!', 'Amazing!', 'Nice!', 'Brilliant!']), 'good');
    }
    if (RUN.slots[0]) { RUN.slots[0].spin = false; RUN.slots[0].drag = false; }
  } else {
    sfx.wrong();
    target.classList.add('bad');
    if (tile) {
      tile.classList.add('bad'); restartAnim(tile, 'shake');
      tile.querySelector('.tag').textContent = KIND_TAG[res.kind] || '';
    }
    view.pulse(450);
    const right = document.querySelector(`.tile[data-i="${res.answer}"]`);
    if (right) right.classList.add('glow');
    if (res.penalty) floatText('−' + secsFmt(res.penalty), 'bad');
    // The target turns until it lines up with the right choice, so the player sees why.
    const slot = RUN.slots[0], match = p.choices[res.answer];
    if (slot) setTimeout(() => { if (RUN && RUN.g.puzzle === p) { view.animateTo(slot, match.q, REPLAY_MS); if (!S.settings.motion) sfx.swoosh(); } }, 250);
    const why = res.type === 'late' ? 'Too slow! This one matches' : res.kind === 'mirror' ? 'That was its mirror image 🪞' : res.kind === 'moved' ? 'One cube was moved on that one' : 'That was a different shape';
    setMessage(why + (res.lostStreak >= 2 ? ` (streak was ${res.lostStreak})` : ''), 'bad');
  }
  renderHud();
  onEvents(res.events);
}

function onEvents(events) {
  for (const e of events) {
    if (e.type === 'ready') onReady(e.level);
    else if (e.type === 'late') handle(e.res, null);
    else if (e.type === 'next') renderPuzzle();
    else if (e.type === 'end') { if (RUN && RUN.practice) setTimeout(() => finishRun('time'), 900); else finishRun('time'); }
  }
}

// The run has earned the next level.
function onReady(level) {
  if (level > S.unlocked) {
    S.unlocked = level;
    if (S.startLevel && S.startLevel >= level - 1) S.startLevel = null; // keep starting at the top
    save();
    RUN.newUnlocks.push(level);
    openPopup(level);
  } else {
    RUN.upTo = level; // already unlocked before: offer it quietly
    renderHud(true);
  }
}

function goUp(level) {
  const g = RUN.g;
  const wasPuzzle = g.phase === 'puzzle';
  g.setLevel(level);
  RUN.upTo = 0;
  if (wasPuzzle) renderPuzzle(); // otherwise the new level's puzzle shows after the gap
  renderHud(true);
}

let lastShownSec = -1;
function renderHud(force) {
  if (!RUN) return;
  const g = RUN.g;
  const sec = Math.ceil(g.clock);
  if (sec !== lastShownSec || force) {
    $('timerText').textContent = sec;
    if (!RUN.practice && sec <= 5 && sec > 0 && sec < lastShownSec) sfx.tick();
    lastShownSec = sec;
  }
  const bar = $('timerBar');
  bar.style.width = Math.max(0, Math.min(1, g.clock / Engine.MAX_CLOCK_S)) * 100 + '%';
  bar.classList.toggle('low', !RUN.practice && g.clock < 10 && g.clock >= 5);
  bar.classList.toggle('critical', !RUN.practice && g.clock < 5);
  bar.classList.toggle('paused', g.phase !== 'puzzle');
  $('scoreText').textContent = numFmt(g.score);
  $('streakNum').textContent = g.streak;
  $('streak').classList.toggle('hot', g.streak >= 2);
  $('levelBadge').textContent = 'L' + g.level;
  const up = $('upBtn');
  up.hidden = !RUN.upTo;
  if (RUN.upTo) up.textContent = '↑ Level ' + RUN.upTo;
  let note = '';
  if (!RUN.practice) {
    if (g.level >= MAX_LEVEL) note = 'Top level!';
    else if (!g.readyFor) { const n = Engine.UNLOCK_RIGHT - g.levelRight; note = `L${g.level + 1} in ${n} right`; }
  } else note = `${Math.max(0, Engine.PRACTICE.length - g.practiceDone)} to go`;
  $('nextNote').textContent = note;
}

function runResult() {
  const g = RUN.g, st = g.stats;
  const total = st.right + st.wrong + st.late;
  return {
    at: Date.now(), score: g.score, level: st.maxLevel, right: st.right, total,
    avg: st.right ? Math.round(st.rtSum / st.right) : null, streak: st.bestStreak, secs: Math.round(st.secs), mirror: st.mirror.slice(),
    sums: { rt: [st.rtSum, st.right], bands: st.bands, cubes: st.cubes },
  };
}
function recordRun(r) {
  S.right += r.right; S.puzzles += r.total;
  if (r.mirror) { S.mirror[0] += r.mirror[0]; S.mirror[1] += r.mirror[1]; }
  if (r.sums) {
    S.rt[0] += r.sums.rt[0]; S.rt[1] += r.sums.rt[1];
    r.sums.bands.forEach((b, i) => { S.bands[i][0] += b[0]; S.bands[i][1] += b[1]; });
    for (const [k, v] of Object.entries(r.sums.cubes)) { const c = S.cubes[k] || (S.cubes[k] = [0, 0]); c[0] += v[0]; c[1] += v[1]; }
  }
  const slim = Object.assign({}, r); delete slim.sums;
  S.runs.unshift(slim);
  S.runs.length = Math.min(S.runs.length, MAX_RUNS);
  S.runCount++;
  if (r.score > S.best) S.best = r.score;
  if (r.streak > S.bestStreak) S.bestStreak = r.streak;
  save();
}
// Keep the run in progress on the phone, so a closed app still counts its score.
function saveRunSnapshot() {
  try {
    if (RUN && !RUN.practice && !RUN.g.over && RUN.g.stats.secs >= 1) localStorage.setItem(RUN_KEY, JSON.stringify(runResult()));
    else localStorage.removeItem(RUN_KEY);
  } catch (e) { /* ignore */ }
}

function finishRun(reason) {
  if (!RUN) return;
  const g = RUN.g;
  g.over = true;
  closePopup();
  const r = runResult();
  const { practice, bestBefore, streakBefore } = RUN;
  const newUnlocks = RUN.newUnlocks.slice();
  RUN = null;
  try { localStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ }
  if (practice) { S.onboarded = true; save(); }
  else recordRun(r);
  sfx.end();
  renderSummary(r, { practice, reason, newUnlocks,
    newBest: !practice && r.score > bestBefore && r.score > 0,
    newStreak: !practice && r.streak > streakBefore && r.streak >= 2 });
  show('summary');
}

function renderSummary(r, o) {
  $('summary').classList.toggle('practice', o.practice);
  $('sumEmoji').textContent = o.practice ? '👍' : o.newBest ? '🏆' : o.reason === 'stopped' ? '🛑' : '⏱';
  $('sumTitle').textContent = o.practice ? 'Practice done!' : o.reason === 'stopped' ? 'Run stopped' : "Time's up!";
  $('sumScore').textContent = numFmt(r.score);
  $('sumScore').parentElement.hidden = o.practice;
  const badges = [];
  if (o.newBest) badges.push('New best score!');
  if (o.newStreak) badges.push(`New best streak: ${r.streak}!`);
  for (const l of o.newUnlocks) badges.push(`Level ${l} unlocked`);
  if (o.practice) badges.push('You are ready to play');
  $('sumBadges').innerHTML = badges.map((b) => `<span>${b}</span>`).join('');
  $('sumLevel').textContent = r.level;
  $('sumLevel').parentElement.hidden = o.practice;
  $('sumCards').textContent = r.total ? `${r.total} (${r.right} right)` : '0';
  $('sumAcc').textContent = r.total ? Math.round((r.right / r.total) * 100) + '%' : '–';
  $('sumRt').textContent = msFmt(r.avg);
  $('sumMirror').textContent = r.mirror && r.mirror[1] ? `${r.mirror[0]} of ${r.mirror[1]}` : '–';
  $('sumStreak').textContent = '🔥 ' + r.streak;
  $('againBtn').textContent = o.practice ? "Let's play ▶" : 'Play again ▶';
}

// ---------- Level-up popup ----------
const popupOpen = () => $('levelOverlay').classList.contains('active');
// A shape and its mirror image side by side, as pictures.
function mirrorPair() {
  const cells = Shapes.makeTarget(5, true, Math.random);
  const q = Shapes.qMul(Shapes.qAxis([0, 1, 0], 30), Shapes.qAxis([1, 0, 0], 10));
  const R = Shapes.radius(cells) * 1.05;
  const a = view.snapshot(cells, q, 130, 120, R), b = view.snapshot(Shapes.mirror(cells), q, 130, 120, R);
  return `<figure><img src="${a}" alt="A shape"><figcaption>Shape</figcaption></figure>` +
    `<figure><img src="${b}" alt="Its mirror image"><figcaption>🪞 Its mirror</figcaption></figure>`;
}
function openPopup(level) {
  RUN.popup = level;
  RUN.popupAt = performance.now();
  const big = BIG_LEVELS.includes(level);
  const cur = RUN.g.level;
  $('levelOverlay').classList.toggle('big', big);
  $('lvlEmoji').textContent = big ? '🎺🏆🎺' : '🎉';
  $('lvlTitle').textContent = big ? `Level ${level}! Amazing!` : `Level ${level} unlocked!`;
  const news = Levels.levelNews(level);
  let text = news ? `What's new: ${news}.` : '';
  let ex = '';
  if (level === Levels.MIRROR_LEVEL) {
    text = 'New: mirror shapes 🪞. A mirror image looks very close, but no turn can ever make it match. Wrong answers now cost a little time.';
    ex = mirrorPair();
  } else if (level === Levels.PEEK_END) {
    text = 'Peek has ended: the shape stops spinning and can\'t be dragged any more. Turn it in your head!';
  } else if (level === Levels.WINDOW_LEVEL) {
    text += ' Watch the bar under the shapes.';
  }
  $('lvlText').textContent = text;
  $('lvlExample').innerHTML = ex;
  $('lvlExample').hidden = !ex;
  $('lvlGo').textContent = `Go to level ${level}`;
  $('lvlStay').textContent = `Stay on level ${cur}`;
  const ov = $('levelOverlay');
  ov.classList.add('active', 'wait');
  setTimeout(() => ov.classList.remove('wait'), POPUP_GUARD_MS);
  if (document.activeElement) document.activeElement.blur();
  if (big) sfx.horns(); else setTimeout(sfx.level, 150);
}
function closePopup() { $('levelOverlay').classList.remove('active', 'wait', 'big'); }
function popupReady() { return popupOpen() && performance.now() - RUN.popupAt >= POPUP_GUARD_MS; }
function popupChoose(go) {
  if (!popupReady()) return;
  const level = RUN.popup;
  closePopup();
  RUN.popup = 0;
  if (go) goUp(level);
  else { RUN.upTo = level; renderHud(true); } // stay: a small "↑ Level N" button lets them go later
  lastFrame = performance.now();
  restartTiming();
}
// After a popup the shapes are new to the eye again: restart the answer time.
function restartTiming() {
  if (!RUN || RUN.g.phase !== 'puzzle') return;
  const run = RUN, p = RUN.g.puzzle;
  RUN.paintedAt = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => { if (RUN === run && run.g.puzzle === p) run.paintedAt = performance.now() - run.g.age; }));
}

// ---------- Yes / No popup ----------
let askCb = null;
const askOpen = () => $('askOverlay').classList.contains('active');
function ask({ emoji, title, text, yes, no }, cb) {
  $('askEmoji').textContent = emoji || '';
  $('askTitle').textContent = title;
  $('askText').textContent = text || '';
  $('askYes').textContent = yes;
  $('askNo').textContent = no || '';
  $('askNo').hidden = !no;
  askCb = cb || null;
  $('askOverlay').classList.add('active');
  if (document.activeElement) document.activeElement.blur();
}
function answer(yes) {
  $('askOverlay').classList.remove('active');
  lastFrame = performance.now();
  const cb = askCb; askCb = null;
  if (cb) cb(yes);
  restartTiming();
  if (updateReady) applyUpdate();
}
// Leaving a run always asks first ("Keep playing" is the big default).
function confirmLeave() {
  if (askOpen()) return;
  if (!isScreen('play') || !RUN) { goHome(); return; }
  ask({
    emoji: '🛑', title: 'Stop playing?',
    text: RUN.practice ? 'The practice is paused.' : `The game is paused. ${Math.ceil(RUN.g.clock)} s left on the clock.`,
    yes: 'Keep playing', no: 'Stop',
  }, (keep) => {
    if (keep) return;
    if (RUN.practice) { RUN = null; S.onboarded = true; save(); goHome(); }
    else finishRun('stopped');
  });
}

// ---------- Main loop ----------
let lastFrame = performance.now();
let activeMs = 0, unsavedSecs = 0;
function tick() {
  requestAnimationFrame(tick);
  const now = performance.now();
  const dt = Math.min(now - lastFrame, 100); // a long stall (e.g. a slow phone) never jumps the game
  lastFrame = now;
  if (!running()) return;
  // Daily play time: counts only while actually playing.
  activeMs += dt;
  if (activeMs >= 1000) {
    const whole = Math.floor(activeMs / 1000);
    activeMs -= whole * 1000;
    const k = todayKey();
    S.dailySecs[k] = (S.dailySecs[k] || 0) + whole;
    if ((unsavedSecs += whole) >= 5) { unsavedSecs = 0; save(); saveRunSnapshot(); }
  }
  onEvents(RUN.g.step(dt));
  if (RUN) { renderWindow(); renderHud(); }
}

document.addEventListener('visibilitychange', () => {
  lastFrame = performance.now();
  if (document.hidden) { save(); saveRunSnapshot(); return; }
  if (isScreen('play') && RUN && !RUN.g.over && !askOpen() && !popupOpen()) {
    // Back from the background in the middle of a run: wait until the player is ready.
    ask({ emoji: '⏸️', title: 'Paused', text: RUN.practice ? 'Ready when you are.' : `${Math.ceil(RUN.g.clock)} s left on the clock.`, yes: 'Continue ▶' });
  }
});
window.addEventListener('pagehide', () => { save(); saveRunSnapshot(); });

// ---------- Home ----------
function goHome() {
  closePopup();
  RUN = null;
  renderHome();
  show('home');
  if (updateReady) applyUpdate();
}
function renderHome() {
  const lvl = startLevel();
  $('homeLevel').textContent = lvl;
  $('homeLevelNote').textContent = lvl < S.unlocked ? `Chosen in settings · highest is ${S.unlocked}` : S.unlocked > 1 ? 'Your highest level' : '';
  $('statBest').textContent = numFmt(S.best);
  $('statHigh').textContent = S.unlocked;
  $('statStreak').textContent = S.bestStreak;
  $('statToday').textContent = 'Today: ' + playedFmt(S.dailySecs[todayKey()] || 0) + ' played';
}

// ---------- Settings ----------
let pickShown = null;
const ROWS = [
  ['cubes', 'Cubes in each shape', (v) => String(v)],
  ['choices', 'Shapes to choose from', (v) => String(v)],
  ['turnMax', 'Turns', (v, s) => `${s.turnMin}° to ${s.turnMax}°`],
  ['tilt', 'Turn axis', (v) => (v >= 90 ? 'any' : v ? `upright, tilted up to ${v}°` : 'upright only')],
  ['motion', 'The shape', (v) => ['spins, drag to peek', 'still', 'still, at an awkward angle'][v]],
  ['mirrors', 'Mirror shapes', (v) => (v ? `up to ${v}` : 'none')],
  ['decoys', 'Other wrong shapes', (v) => ['different shapes', 'different or one cube moved', 'one cube moved'][v]],
  ['windowS', 'Time per puzzle', (v) => (v ? v + ' s' : 'no limit')],
  ['bonusPct', 'Time for a right answer', (v, s) => '+' + secsFmt(s.bonusS)],
  ['penaltyS', 'Mistake or too slow', (v) => (v ? '−' + secsFmt(v) : 'no penalty')],
];
function renderSettings() {
  const cur = startLevel();
  if (pickShown === null) pickShown = cur;
  let html = '';
  for (let n = 1; n <= MAX_LEVEL; n++) {
    const locked = n > S.unlocked;
    html += `<button data-level="${n}" class="${n === cur ? 'on' : ''}" ${locked ? 'disabled aria-label="Level ' + n + ', locked"' : 'aria-label="Level ' + n + '"'}>${n}</button>`;
  }
  $('levelGrid').innerHTML = html;
  $('levelPickInfo').textContent = `Play starts at level ${cur}` + (cur === S.unlocked ? ' (your highest).' : `. Your highest is ${S.unlocked}.`) +
    (S.unlocked < MAX_LEVEL ? ` Levels above ${S.unlocked} are locked.` : '');
  renderLevelDetail(pickShown);
  $('optSound').checked = !!S.settings.sound;
  $('optMotion').checked = !!S.settings.motion;
  renderInstall();
  offlineStatus();
}
function renderLevelDetail(n) {
  const s = Levels.levelSpec(n);
  const news = Levels.levelNews(n);
  const changed = new Set(s.changes);
  if (n === Levels.PENALTY_FROM) changed.add('penaltyS');
  $('levelDetail').innerHTML = `<b>Level ${n}</b>${news ? ' · new: ' + news : ''}<table>` +
    ROWS.map(([k, label, f]) => `<tr class="${changed.has(k) ? 'new' : ''}"><td>${label}</td><td>${f(s[k], s)}</td></tr>`).join('') +
    `<tr><td>Points for a right answer</td><td>${Engine.POINTS_PER_LEVEL * n} · fast ${Engine.POINTS_PER_LEVEL * n * (1 + Engine.FAST_POINTS)}</td></tr>` +
    `<tr><td>Fast answer (+${secsFmt(Engine.FAST_TIME_S)})</td><td>under ${secsFmt(s.fastS)}</td></tr></table>`;
}

// ---------- Stats ----------
function bars(rows) {
  return rows.map(([name, frac, num, small]) =>
    `<div class="op-row"><span class="op-name">${name}</span><span class="op-track"><span class="op-fill" style="width:${Math.round(frac * 100)}%"></span></span>` +
    `<span class="op-num">${num}<small>${small ? ' ' + small : ''}</small></span></div>`).join('');
}
function renderStats() {
  $('stBest').textContent = numFmt(S.best);
  $('stHigh').textContent = S.unlocked;
  $('stStreak').textContent = S.bestStreak;
  $('stRuns').textContent = S.runCount;
  $('stAcc').textContent = S.puzzles ? Math.round((S.right / S.puzzles) * 100) + '%' : '–';
  $('stRt').textContent = msFmt(avg(S.rt));
  $('stMirror').textContent = pctFmt(S.mirror);
  const times = S.bands.map(avg);
  const maxT = Math.max(1, ...times.filter((x) => x != null));
  $('angleBars').innerHTML = bars(S.bands.map((b, i) => [BAND_NAMES[i], times[i] ? times[i] / maxT : 0, msFmt(times[i]), b[1] ? `(${b[1]})` : '']));
  const cubeRows = [];
  for (let k = 4; k <= 10; k++) {
    const c = S.cubes[k];
    if (!c || !c[1]) continue;
    cubeRows.push([`${k} cubes`, c[0] / c[1], Math.round((c[0] / c[1]) * 100) + '%', `${c[0]}/${c[1]}`]);
  }
  $('cubeBars').innerHTML = cubeRows.length ? bars(cubeRows) : '<p class="hint">No puzzles yet.</p>';
  renderHistory();
  $('runRows').innerHTML = S.runs.slice(0, 10).map((r) => {
    const d = new Date(r.at);
    const when = dayKey(d) === todayKey() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return `<tr><td>${when}</td><td>${numFmt(r.score)}</td><td>${r.level}</td><td>${r.total ? `${r.right}/${r.total}` : '–'}</td><td>${msFmt(r.avg)}</td></tr>`;
  }).join('');
  $('noRuns').hidden = S.runs.length > 0;
}
// "Last 30 days": a bar per day (oldest on the left, today on the right), plus totals.
function renderHistory() {
  const today = new Date();
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); const k = dayKey(d); days.push({ d, s: S.dailySecs[k] || 0, i }); }
  const max = Math.max(60, ...days.map((x) => x.s));
  const chart = $('historyChart');
  chart.innerHTML = days.map((x, idx) => {
    const h = x.s ? Math.max(4, Math.round((x.s / max) * 100)) : 0;
    const label = x.i % 7 === 0 ? (x.i === 0 ? 'Today' : x.d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '';
    return `<button class="hbar${x.i === 0 ? ' today' : ''}" data-idx="${idx}" aria-label="${shortDate(x.d)}: ${playedFmt(x.s)}">` +
      `<span class="hfill" style="height:${h}%"></span><span class="hlabel">${label}</span></button>`;
  }).join('');
  const showDay = (x) => { $('historyDetail').textContent = `${shortDate(x.d)}: ${playedFmt(x.s)} played`; };
  chart.onclick = (e) => {
    const b = e.target.closest('.hbar'); if (!b) return;
    chart.querySelectorAll('.hbar.sel').forEach((el) => el.classList.remove('sel'));
    b.classList.add('sel'); showDay(days[+b.dataset.idx]);
  };
  showDay(days[29]);
  const played = days.filter((x) => x.s > 0);
  const total = days.reduce((t, x) => t + x.s, 0);
  // Daily streak: days in a row with any play, counting back from today (or yesterday if today has none yet).
  let streak = 0;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!S.dailySecs[dayKey(d)]) d.setDate(d.getDate() - 1);
  while (S.dailySecs[dayKey(d)]) { streak++; d.setDate(d.getDate() - 1); }
  $('historyTotals').textContent = `Total: ${playedFmt(total)} in 30 days · Average: ${played.length ? playedFmt(total / played.length) : '0 min'} on days played (${played.length}) · Daily streak: ${streak} day${streak === 1 ? '' : 's'}`;
}

// ---------- Install as an app ----------
let installPrompt = null, justInstalled = false;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (isScreen('settings')) renderInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; justInstalled = true; renderInstall(); });
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function renderInstall() {
  const b = $('installBtn'), h = $('installHint');
  if (isInstalled()) { b.disabled = true; b.textContent = '✓ Installed'; h.textContent = 'You are using the installed app.'; return; }
  if (justInstalled) { b.disabled = true; b.textContent = '✓ Installed'; h.textContent = 'Open Spin Match from the home screen.'; return; }
  b.textContent = '📲 Install app';
  if (installPrompt) { b.disabled = false; h.textContent = 'Adds Spin Match to the home screen, and it works without internet.'; return; }
  b.disabled = true;
  h.textContent = isIOS()
    ? 'On iPhone or iPad: tap the Share button in Safari, then "Add to Home Screen".'
    : 'Install is not offered here. Open the app in Chrome on Android (or Chrome/Edge on a computer), then try again, or use the browser menu: "Add to Home screen" / "Install app".';
}
async function installApp() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch (e) { /* ignore */ }
  installPrompt = null;
  renderInstall();
}

// ---------- Offline status ----------
function runningVersion() {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise((res) => {
    const ch = new MessageChannel();
    const done = (v) => { clearTimeout(t); res(v); };
    const t = setTimeout(() => done(null), 1500);
    ch.port1.onmessage = (e) => done(e.data && e.data.version);
    sw.postMessage('version', [ch.port2]);
  });
}
async function offlineStatus() {
  const el = $('offlineState');
  if (!('serviceWorker' in navigator) || !window.caches) { el.textContent = 'This browser cannot save the app for offline use here.'; return; }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg || !reg.active) { el.textContent = 'Not saved for offline use yet. Open the app once with internet (over https).'; return; }
  const v = await runningVersion();
  const keys = await caches.keys();
  const key = keys.find((k) => k.startsWith('spin-match-'));
  const ver = v || (key && key.replace('spin-match-', ''));
  el.textContent = ver ? `Ready to use offline. Version ${ver}.` : 'Saving for offline use…';
  if (updateReady || reg.waiting || reg.installing) el.textContent += ' A new version is downloading and will open on the home screen.';
}

// ---------- Keyboard ----------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (popupOpen()) {
    // Only Enter (go) and Esc (stay) answer the level popup; number keys never do.
    e.preventDefault();
    if (!e.repeat && k === 'Enter') popupChoose(true);
    else if (!e.repeat && k === 'Escape') popupChoose(false);
    return;
  }
  if (askOpen()) {
    if (k === 'Enter' || k === 'Escape') { e.preventDefault(); if (!e.repeat) answer(true); }
    else if (/^\d$/.test(k) || k === ' ') e.preventDefault();
    return;
  }
  if (isScreen('play')) {
    if (/^[1-4]$/.test(k)) { e.preventDefault(); if (!e.repeat) choose(Number(k) - 1); }
    else if (k === 'Escape') { e.preventDefault(); confirmLeave(); }
    else if (k === ' ' || k === 'Enter') e.preventDefault();
    return;
  }
  if (isScreen('summary') && k === 'Enter' && !e.repeat) { e.preventDefault(); startRun(false); }
});

// ---------- Updates ----------
// A new version takes over in the background (sw.js: skipWaiting + clients.claim). Reload straight
// away if the player is on the home screen, otherwise the next time they get there.
let updateReady = false;
function canReloadNow() { return isScreen('home') && !RUN && !popupOpen() && !askOpen(); }
function applyUpdate() {
  if (!canReloadNow()) { updateReady = true; return; }
  let recent = []; // loop guard: at most 3 update reloads in any minute
  try { recent = JSON.parse(sessionStorage.getItem(RELOADS_KEY) || '[]').filter((t) => Date.now() - t < 60000); } catch (e) { /* ignore */ }
  if (recent.length >= 3) { updateReady = false; return; }
  sessionStorage.setItem(RELOADS_KEY, JSON.stringify([...recent, Date.now()]));
  location.reload();
}

// ---------- Wire up ----------
function wire() {
  $('startBtn').onclick = () => startRun(false);
  $('againBtn').onclick = () => startRun(false);
  $('sumHome').onclick = goHome;
  $('homeBtn').onclick = confirmLeave;
  $('upBtn').onclick = () => { if (running() && RUN.upTo) goUp(RUN.upTo); };
  $('askYes').onclick = () => answer(true);
  $('askNo').onclick = () => answer(false);
  $('lvlGo').onclick = () => popupChoose(true);
  $('lvlStay').onclick = () => popupChoose(false);
  // Tiles answer on pointerdown, not click, so phone taps aren't delayed.
  $('choices').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.tile'); if (!b) return;
    e.preventDefault();
    choose(Number(b.dataset.i));
  });
  const openSettings = () => { pickShown = null; renderSettings(); show('settings'); $('settings').querySelector('.settings-body').scrollTop = 0; };
  const openStats = () => { renderStats(); show('stats'); $('stats').querySelector('.settings-body').scrollTop = 0; };
  $('gearBtn').onclick = openSettings;
  $('settingsBack').onclick = goHome;
  let statsFrom = 'home'; // where the Stats back button returns to
  $('homeStats').onclick = () => { statsFrom = 'home'; openStats(); };
  $('openStats').onclick = () => { statsFrom = 'settings'; openStats(); };
  $('statsBack').onclick = () => { if (statsFrom === 'settings') { renderSettings(); show('settings'); } else goHome(); };
  $('levelGrid').onclick = (e) => {
    const b = e.target.closest('button[data-level]'); if (!b || b.disabled) return;
    const n = +b.dataset.level;
    S.startLevel = n >= S.unlocked ? null : n;
    pickShown = n;
    save(); renderSettings();
  };
  $('optSound').onchange = (e) => { S.settings.sound = e.target.checked; save(); };
  $('optMotion').onchange = (e) => { S.settings.motion = e.target.checked; view.reduceMotion = S.settings.motion; save(); };
  $('installBtn').onclick = installApp;
  $('resetBtn').onclick = () => {
    if (!confirm('Reset stats? This clears scores, streaks, run history, practice time and unlocked levels.')) return;
    S = Object.assign(defaults(), { settings: S.settings, onboarded: true });
    save(); pickShown = null; renderSettings();
  };
  $('rerunSetup').onclick = () => show('setup');
  $('setupPractice').onclick = () => startRun(true);
  $('setupSkip').onclick = () => { S.onboarded = true; save(); goHome(); };

  window.addEventListener('popstate', () => {
    navPushed = false; // the back button just removed our guard entry
    const screen = document.querySelector('.screen.active').id;
    if (screen === 'play') { pushNav(); if (popupOpen()) popupChoose(false); else confirmLeave(); } // one back press never leaves a run
    else if (screen === 'stats') $('statsBack').onclick();
    else if (screen === 'settings' || screen === 'summary') goHome();
    else if (screen === 'setup') { if (S.onboarded) goHome(); else pushNav(); } // finish the first setup first
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- Start ----------
// A run that was in progress when the app was closed still counts.
try {
  const left = JSON.parse(localStorage.getItem(RUN_KEY) || 'null');
  localStorage.removeItem(RUN_KEY);
  if (left && typeof left.score === 'number') recordRun(left);
} catch (e) { /* ignore */ }

pruneHistory();
if (!hasWebGL()) {
  show('nogl');
} else {
  view = new ShapeView();
  view.reduceMotion = !!S.settings.motion;
  wire();
  renderHome();
  show(S.onboarded ? 'home' : 'setup');
  requestAnimationFrame(tick);
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadController = !!navigator.serviceWorker.controller; // false on the very first install
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) applyUpdate(); });
  let lastCheck = Date.now();
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // An app left open in the background still looks for new versions (at most every 10 minutes).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60000) {
        lastCheck = Date.now();
        reg.update().catch(() => {});
      }
    });
  }).catch(() => {});
}

// For automated tests only.
window.__sm = { get state() { return S; }, get run() { return RUN; }, get view() { return view; }, choose, startRun, finishRun, goUp, openPopup: (l) => openPopup(l), Levels, Engine, Shapes };
