# Spin Match

A 3D mental rotation game: a shape made of joined cubes sits at the top, and exactly one of the shapes below it is the same shape turned around. The others are its mirror image, a near copy with one cube moved, or a different shape. Tap the match before the clock runs out. Right answers add time and build a 🔥 streak. It works offline once opened and installs on a phone like an app.

**Live app:** https://vinayakj009.github.io/spin-match/ · **All games:** https://vinayakj009.github.io/

## How to play

- Find the shape that is the target **turned around**. Tap it, or press 1 to 4 (the small number in each tile's corner).
- A **mirror image** 🪞 looks very close, but no turn can make it match.
- On levels 1 to 10 the target spins slowly and you can **drag it** to look around it (peek). From level 11 it stands still and you turn it in your head.
- **Right:** time is added, you earn 10 × level points (+50% for a fast answer), and the streak grows. Streaks of 2, 4, 8, 16 … play the horns with a big burst, as in Spelling Bee.
- **Wrong or too slow:** the tile shakes, the right tile glows, and the target turns smoothly until it lines up with the right answer, so you see why. A tag says what the wrong shape was (🪞 Mirror, 1 cube moved, Other shape). From level 6 a mistake costs a little time.
- A run starts with 60 seconds (never more than 90). The clock only runs while a puzzle is waiting for you.

## Levels

50 levels, all from one formula in `docs/levels.js` (`levelSpec`). Ten settings move in small fixed steps from level 1 to their level 50 limit; each level takes exactly one step. Each step has a range of levels it can happen in (the ladder below), and a seeded pseudo-random choice decides which setting steps at each level (the same on every play).

| Setting | Level 1 | Level 50 |
|---|---|---|
| Cubes in each shape | 4 | 10 |
| Shapes to choose from | 2 | 4 |
| Turns | 20° to 60°, upright axis only | 60° to 180°, any axis |
| The target | spins, drag to peek | still, at an awkward angle (peek ends at 11) |
| Mirror shapes | none (levels 1 to 5) | up to 2 |
| Other wrong shapes | a different shape | one cube moved only (from 41) |
| Time per puzzle | no limit (to level 15) | 14 s |
| Time for a right answer | 6 s | about 12.6 s (see below) |
| Mistake or too slow | no penalty (to level 5) | −2 s |

Milestones: 5 cubes by level 5, first mirrors at 6, 3 choices and any upright turn by 10, peek ends at 11, tilted turns from 13, the answer window at 16, one-cube-moved shapes at 22, 4 choices at 24, any axis at 27, two mirrors at 31, awkward angle at 34, only mirrors and moved shapes from 41, 10 cubes at 42.

**Time for a right answer** is 4 s plus a share of the level's expected answer time (`expectS`, from a simple mental rotation model: about 1 s plus roughly 1 s per 60 to 90° of turn for each pair of shapes compared, slower for bigger shapes and turns in depth). The share shrinks from 120% at level 1 to 80% at level 50. So bigger puzzles give more time, but a smaller share of what they take. The plan's 6 s → 4 s bonus and 6 s answer window would have made levels 25 and up lose several seconds per puzzle even at 80% right; `scripts/simulate.mjs` shows the numbers.

**Unlocking:** 10 right answers at level N in one run unlock level N+1. The game pauses and offers **Go to level N+1** (Enter) or **Stay** (Esc); the popup ignores input for 0.5 s and number keys never answer it. The level 6 popup shows a shape and its mirror side by side.

## How puzzles are made

- Shapes are grown cube by cube on a grid; each new cube touches exactly one cube already there (no loops), the shape fits in a 4 × 4 × 4 box and bends in all three directions. When mirrors are in play the target must be chiral (different from its mirror image).
- "Same shape" is checked exactly: every shape is compared in all 24 turns of the grid (`canonKey`). Every puzzle has exactly one match.
- Each choice has its own turn inside the level's range, so the match can't be found by orientation. All shapes of a puzzle are drawn at the same scale, so size gives no clue.
- A moved cube is always visible from the shown angle (at least 30% of its faces), and poses are picked so that every cube of every shape shows if possible.
- No target shape repeats within 10 puzzles from 6 cubes up (4 and 5 cubes have only a handful of shapes).

## Stats

Best score, highest level, best streak, accuracy, average answer time, **angle cost** (answer time by turn angle in four bands: 0–45°, 45–90°, 90–135°, 135–180°), **mirrors caught** (how often you didn't fall for a mirror), accuracy by cube count, recent runs and a 30-day practice chart with a daily streak. Answer times are measured from the frame the shapes are painted.

## Files

- `docs/` is the whole app, served by GitHub Pages from `main` `/docs`. Plain HTML, CSS and JavaScript, no build step.
  - `levels.js`: the level formula. `shapes.js`: shapes, the 24 turns, mirrors, decoys, visibility and the puzzle generator. `engine.js`: puzzles, clock, score, streak and unlocks (no DOM). `view3d.js`: the three.js view. `app.js`: screens, input, saving.
  - All shapes are drawn by one WebGL renderer into one canvas, each into its own tile's box, because phones limit WebGL canvases. It renders only while something moves.
  - `vendor/three/`: three.js r187 (MIT), one minified file loaded with an import map (as in TurnSmith).
  - `sw.js`: service worker, scoped to `/spin-match/`, cache named `spin-match-<version>`. Everything saved uses keys starting with `spinmatch.`.
- `scripts/test.mjs`: checks the shape maths, the level ladder, the engine, and 300 puzzles per level (`node scripts/test.mjs 2000` for more): one exact match, decoy kinds and counts, mirror decoys really mirrors, moved decoys differ by exactly one cube and show it, turn angles and axes inside the level's range, no repeats.
- `scripts/simulate.mjs`: plays every level with simulated players and reports how the clock moves (`node scripts/simulate.mjs 0.8 1` = 80% right at typical speed, `0.8 0.7` = a 30% faster player).
- `scripts/build.mjs`: refreshes the offline file list and version in `docs/sw.js`.
- `scripts/icons.mjs`: draws the app icons.
- `server.js`: tiny local server (`node server.js`, then http://localhost:8086/).

**After changing anything in `docs/`, run `node scripts/build.mjs`**, otherwise installed apps keep the old cached version.
