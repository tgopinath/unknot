# Unknot

An original arrow puzzle game for phones and the web. The board is packed with bent arrows: tap one and it slides out the way its head points. If another arrow is in the way it bumps back and you lose a heart. Clear the board to win.

- **Solo:** levels with 1–3 stars (based on mistakes), hints, best times and stats.
- **Difficulty:** Easy, Medium, Hard and Expert presets, or Custom sliders (columns, rows, longest arrow, twistiness, tangle, hearts, hints), with an optional "ramp up each level".
- **Versus** (every player gets the same board): Face-off (two players, split screen on one device), Race the bot (Rookie, Pro, Master) and Pass & play (2–6 players, ranked by time).
- **Daily puzzle:** one board a day, the same for everyone (seeded from the date, so it works offline). A month calendar shows solved days; past days of the month can be caught up, and trophies come for the first daily, seven in a month and a full month.
- **Relaxed:** endless boards with no clock and no hearts.
- **Handmade pack:** 30 boards drawn by hand, cell by cell, each with a name: pictures (Heart, House, Smile, Pine), spirals and onion rings up to 10×10, and swivel and shift-tile puzzles where the order of your taps matters (about half of random tapping on the swivel boards gets stuck; the tile boards need 2 to 11 tile moves). The drawings live in `tools/handmade.txt`; `tools/build-handmade.mjs` checks every cell belongs to one arrow, every head points along its last step and the solver can clear the board (also turned for landscape), then writes `levels/handmade.json`. It never changes a board.
- **Puzzle packs:** 3,100 more stored boards in six packs (Starter 600, Classic 700, Tricky 700, Master 500, Twist 300, Shift 300) with stars and progress per level. These are **generated and curated**: `tools/build-levels.mjs` makes them with the game's own generator, keeps a board only if it passes quality filters (how full the board is, how few arrows start free, how many rounds it takes) and the solver proves it can be cleared, drops duplicates and orders each pack easiest first. `tools/verify-levels.mjs` re-checks every level (and its landscape copy) by replaying the solver's answer in a separate simulator.
- **Swivels (Twist pack):** ringed one-cell arrows that turn a quarter clockwise every time any arrow leaves the board, so timing matters. Every Twist board has a swivel that starts blocked and can get stuck if cleared carelessly.
- **Shift tiles (Shift pack):** grey tiles that never leave. Tap one to slide it the way its chevron points until it hits something; then it turns around. Every Shift board is impossible without moving a tile. On Twist and Shift boards the game warns you when there's no way out left, and hints follow a real solution (one plan is kept while you follow it, so on tile boards a hint never sends you back to undo your last tap).
- **Boosters:** magic wand (plays up to five arrows of a real solution for you), eraser (lift any one arrow, even a blocked one) and zoom (pinch, mouse wheel or +/−, drag to pan). One wand and one eraser per level, pack level or daily; more in Endless and Relaxed.
- **Ranks (global leaderboards):** the longest Endless run (today, this week, all time) and the fastest solve of today's daily puzzle, on the shared Baniantree leaderboards (`unknot-endless`, `unknot-daily`). `leaderboard.js` uses the Baniantree SDK: inside games.baniantreee.com scores post to the player's Baniantree account; on this site the SDK posts as a guest from this browser. Offline (or if the SDK can't load) the tab shows this device's bests and a friendly note; the all-time Endless best and today's daily time are posted again the next time the game opens online.
- Six colour themes, sound and vibration. Every generated board can be fully cleared.

Live: https://unknot-sandy.vercel.app

## Run locally

A static site with no build step: `index.html` (UI and game), `core.js` (generator, level decoding, solver; shared with the tools), `levels/*.json` (the packs; `tools/handmade.txt` is the source of the Handmade pack), `manifest.webmanifest`, `sw.js` and `icon.svg`.

```sh
python3 -m http.server 5178
```

## Offline

`sw.js` caches the page, `core.js` and all seven level packs on the first visit, so everything except the global Ranks list plays with no connection (offline, Ranks shows your bests on this device): packs, levels, Endless, Relaxed, daily puzzle and Versus.

## Tests

```sh
node tools/build-levels.mjs     # rebuild the generated packs (deterministic)
node tools/build-handmade.mjs   # check and pack the hand-drawn boards (--show prints them)
node tools/verify-levels.mjs    # check every level is unique and clearable
python3 -m http.server 5178 & node tools/smoke.mjs   # headless Chrome: packs, boosters, offline
```

Installable as a PWA. The Android app (GitHub Releases) is a Capacitor shell that opens the live site.
