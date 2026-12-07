# Spin Match: game plan

Dec 7, 2026 · Vinayak Shantaram Joshi · Draft for review

## Overview

Spin Match is a 3D mental rotation game, roadmap game E04 ("Mental Rotation" in the sheet). A shape made of joined cubes floats on the left; two to four more shapes sit beside it. Exactly one of them is the same shape turned around. The others are its mirror image or a near copy with one cube moved. The player taps the match before the clock runs out. Later levels add more cubes, bigger and stranger turns, closer decoys and a short answer window. It lives in its own repo at `vinayakj009.github.io/spin-match/` and gets a card on the BrainGym hub.

- **Goal:** train spatial reasoning: turning a 3D object in your head, and telling an object from its mirror image.
- **Audience:** children about 8 and up, and adults; levels 1 to 5 must feel easy for anyone.
- **Platforms:** phone (portrait, touch) and laptop (keyboard and mouse), installable as an offline app like ChaserRead, NumberCrunch, TurnSmith and Colour Clash.
- **3D:** three.js (WebGL). The sheet marks this game "Yes". Shapes are built from cubes in code, so there are no model files.
- **Pattern:** timer, 50 levels, level-up popup, settings, stats and install work like NumberCrunch and Colour Clash. The streak and cheers work like Spelling Bee. The three.js setup (vendored file, import map, no-WebGL message) works like TurnSmith.

## Core gameplay

The player answers one puzzle at a time and survives as long as the clock lasts.

**The puzzle.**

1. **Target** (top on phone, left on laptop): a shape of 4 to 10 cubes joined face to face, with at least one bend in each of the three directions so that it has a clear left and right hand. It turns slowly on early levels so the player can see it from all sides, and stands still later.
2. **Choices:** 2 to 4 shapes in a row or 2×2 grid below or to the right. Exactly one is the target turned to a new angle. Each decoy is one of:
   - **Different shape:** clearly another shape with the same number of cubes (early levels only).
   - **One cube moved:** the target with one end cube moved to another spot.
   - **Mirror:** the target's mirror image, turned. This is the classic hard decoy, since no turn can make it match.
3. All shapes use the same colour, lighting and camera, with dark cube edges so each cube can be counted. A soft floor shadow helps depth.
4. A thin bar under the choices shows the answer window on levels that have one. If it runs out, the puzzle counts as wrong.

**Turns.** Each choice is the shape turned around a random axis by an angle that grows with level: small turns around the upright axis only at first (up to 60°), then any upright turn, then tilts, then any turn in 3D. The match and the decoys use different turns, so the player can't match by orientation.

**Answering.**

- **Phone:** tap a choice. Each choice tile is at least 120 px square.
- **Laptop:** click a choice, or press 1 to 4 (small numbers in each tile's corner).
- **Peek (levels 1 to 10 only):** drag the target to turn it yourself. From level 11 the target can't be turned, because that would remove the challenge. (Open question 3.)

**After an answer.**

- **Right:** the tile flashes a green tick, a cheer plays, time and points are added, the streak goes up, and the next puzzle appears about 400 ms later.
- **Wrong or too slow:** the tile shakes and the right tile glows. The target then turns smoothly, in about 0.8 seconds, until it lines up with the right choice, so the player sees why. If the picked decoy was a mirror, a small "🪞 Mirror" label shows on it. The streak resets to 0 and time is cut if the level has a penalty.

**Timer.**

- A run starts with 60 seconds (longer than Colour Clash, since each puzzle needs a few seconds of thought).
- A right answer adds time: about 6 s at level 1, shrinking slowly to about 4 s at level 50, plus a small extra for a fast answer.
- A wrong or late answer costs nothing on levels 1 to 5, then a penalty that grows to −2 s at level 50. (Colour Clash's build found that a heavy penalty makes top levels lose time even at 85% right, so this one stays modest.)
- The clock is capped at 90 seconds.
- The run ends at zero, then a summary shows.

**Score.** Each right answer earns 10 × level points, with +50% for an answer under the level's "fast" time. Wrong answers earn nothing.

**Streak (like Spelling Bee).** "🔥 N in a row" at the top. Every right answer gets a small star burst and a short cheer word. Doubling the streak, at 2, 4, 8, 16, 32 and so on, plays the horns and a big 🎺🎉🔥 burst. The streak lasts for the run; the best streak ever is saved.

## Levels and scoring

There are 50 levels; each unlocks after 10 right answers at the level below in one run, and every level stays beatable. (10, not Colour Clash's 20, because each puzzle takes longer.)

**Difficulty settings.** Each level mixes these settings, each moving between a level 1 value and a level 50 limit:

| Setting | Level 1 | Level 50 (limit) |
| --- | --- | --- |
| Cubes per shape | 4 | 10 |
| Choices | 2 | 4 |
| Turn of the choices | up to 60°, upright axis only | any angle, any axis |
| Target turning by itself | slow spin | still, at an awkward angle |
| Decoy types | different shape | mirror and one-cube-moved only |
| Mirror decoys | none (levels 1 to 5) | up to 2 per puzzle |
| Peek (drag the target) | allowed | not allowed (from level 11) |
| Answer window | none (levels 1 to 15) | 6 s |
| Time bonus per right answer | 6 s | 4 s |
| Penalty for wrong or late | none (levels 1 to 5) | −2 s |

**Rough ladder** (the exact steps come from the formula below):

| Levels | What's new |
| --- | --- |
| 1 to 5 | 4 to 5 cubes, 2 choices, decoy is a clearly different shape, small upright turns, spinning target, peek allowed, no penalty |
| 6 to 10 | 3 choices, first mirror decoys, any upright turn, penalty starts at −0.5 s |
| 11 to 20 | 6 cubes, peek ends, target stops spinning, tilts join, answer window starts (generous, 15 s) at 16 |
| 21 to 30 | 7 cubes, 4 choices, one-cube-moved decoys, any 3D turn |
| 31 to 40 | 8 to 9 cubes, two mirror decoys, target shown at an awkward angle, shorter window |
| 41 to 50 | up to 10 cubes, only mirror and one-cube-moved decoys, 6 s window, smallest bonus |

**The surprise mix (same as ChaserRead, NumberCrunch and Colour Clash).** Overall difficulty rises steadily. At each level a fixed, seeded pseudo-random choice decides which one or two settings take that level's step, so one level adds a cube and the next adds a mirror decoy. The mix is the same on every play, no step is big, and all levels come from one formula plus the ladder above. The settings screen shows what each level changes.

**Keeping every level survivable.**

- Every puzzle is checked in code: the match really is a turn of the target, and no decoy is, by comparing all 24 possible cube turns. Shapes that look the same as their own mirror are never used.
- Decoys never hide the moved cube behind other cubes from the shown angle, so the difference can always be seen.
- The time bonus and penalty are tuned so a player getting about 80% right inside the window slowly gains time.
- The answer window never drops below 6 s. (Adults take roughly 1 to 4 s per mental rotation in lab tests, and these puzzles also need comparing several choices.)
- Levels 35 to 50 must be play-tested before release, on a phone and a laptop.

**Unlocking.** At level N, the next level unlocks after 10 right answers at level N in one run. Players can only pick unlocked levels; unlocks are saved.

**Level-up popup (same as ChaserRead).** The game pauses, shows "Level 7 unlocked!" and what changes, with **Go to level 7** (Enter) and **Stay on level 6** (Esc). Input is ignored for the first 0.5 s, and choice taps and 1 to 4 keys never trigger the popup buttons. Score, time and streak carry over. A small "↑ Level 7" button lets a player who stayed go up later. Levels 10, 20, 30, 40 and 50 get a bigger celebration. The popup for the first mirror level shows a shape and its mirror side by side and explains that no turn can make them match; level 11's popup explains that peek has ended.

## Screens and features

| Screen or feature | What it does |
| --- | --- |
| Home | Play (highest unlocked level), best score, highest level, best streak, today's practice time, ← All games, ⚙ settings |
| First-run setup | 30-second how-to ("find the same shape, turned around"), drag to turn a shape, then 4 untimed practice puzzles including one mirror; "Run setup again" in settings |
| Play | Timer, score, level and 🔥 streak at the top; target; choices; answer window bar; 🏠 button |
| Level-up popup | As above |
| Run summary | Score, level reached, puzzles answered, accuracy, average answer time, mirror catch rate, best streak this run, new-best markers, Play again |
| ⚙ Settings | Level picker (unlocked only, with what each level changes), sound on or off, reduce motion (turns off the spin and the replay turn), reset stats, run setup again, About with version and offline status |
| Stats | Best score, highest level, best streak, accuracy, average answer time, **angle cost** (answer time against turn angle in 4 bands, 0-45°, 45-90°, 90-135°, 135-180°; the slope should flatten with practice), **mirror catch rate** (how often mirror decoys are rejected), accuracy by cube count, recent runs, 30-day practice chart with daily streak |
| Install app | Chrome on Android and computers; iPhone gets Share, then Add to Home Screen instructions |
| Offline | Service worker caches the app and three.js after the first visit; updates apply on the home screen |
| No WebGL | A short message on the rare device without WebGL, with a link back to the hub (like TurnSmith) |
| Pause and protect | Pauses when the app goes to the background; 🏠 and the phone back button ask "Stop playing?" with Keep playing as the big button |

**Reset stats** clears scores, history, streaks and unlocked levels after a confirm.

## Repo and hub

| Repo | Live address | Local folder |
| --- | --- | --- |
| `Vinayakj009/spin-match` (new, public) | https://vinayakj009.github.io/spin-match/ | `…/Programs/spin-match` |
| `Vinayakj009/vinayakj009.github.io` (hub) | https://vinayakj009.github.io/ | `…/Programs/BrainGym` |

- Plain HTML, CSS and JavaScript, no framework, no build step beyond `scripts/build.mjs` (regenerates the service worker's cache list). GitHub Pages from `main` `/docs`.
- Own manifest and icons, own service worker with cache `spin-match-<VERSION>`, own localStorage prefix `spinmatch.`.
- No shared code with other repos; start from a copy of Colour Clash's `docs/` (timer, levels, popups, settings, stats, install, streak, horns and burst), and copy `vendor/three/` with its licence from TurnSmith.
- Back link "← All games" to https://vinayakj009.github.io/.
- Hub: one line in the `GAMES` list, emoji 🧊, "Same shape or mirror? Spin it in your head." (Open question 1.)

## Build notes

- **One WebGL canvas:** all shapes are drawn in one three.js renderer, using a viewport per tile, because phones limit how many WebGL canvases a page can have. Rendering runs only while something moves; a still puzzle costs no battery.
- **Shape generator:** shapes are grown cube by cube on a grid, rejected if they look the same as their own mirror or are too flat, and stored in a canonical form (smallest of the 24 turns) so "same shape" checks are exact.
- **Generator tests:** a test script makes thousands of puzzles for every level and checks exactly one right answer, decoy types and counts as the level says, turn angles inside the level's range, the moved cube visible from the shown angle, and no shape repeated within 10 puzzles.
- **Camera and look:** a fixed slightly-above perspective camera, one key light plus soft fill, flat-coloured cubes with dark edge lines, light and dark mode colours. Every shape is scaled to fill its tile the same way, so size gives no clue.
- **Timing:** answer times use `performance.now()` from when the choices are first drawn (after paint, via `requestAnimationFrame`) to the tap; timers use real elapsed time so pausing is exact.
- **Input:** tiles respond on `pointerdown`; a tap in the 400 ms gap between puzzles is ignored. Peek uses pointer drag on the target only.
- **Size:** three.js minified, about 170 KB compressed, vendored with an import map like TurnSmith.
- **Spelling Bee freeze:** its repo stays untouched until after 12 Dec 2026.
- **Publishing:** the public GitHub repo is created through Claude in Chrome and Pages turned on from `main` `/docs`; pushing uses the SSH remote on the Mac, so the build runs on the Mac.

**Done when:** Spin Match is live at its address, the hub links to it, it installs and works offline on a phone, and levels 1 to 50 have been checked as beatable.

## Open questions (my default in bold)

1. **Name:** **Spin Match, repo `spin-match`** / Mental Rotation, repo `mental-rotation` (the sheet's working name).
2. **Shape style:** **joined cubes in one colour, like the classic lab test** / each cube a different shade (easier to track, but colour then gives a clue).
3. **Peek (drag to turn the target):** **allowed on levels 1 to 10 only** / never allowed / allowed at all levels for a time cost.
