# Unknot

An original arrow puzzle game for phones and the web. The board is packed with bent arrows: tap one and it slides out the way its head points. If another arrow is in the way it bumps back and you lose a heart. Clear the board to win.

- **Solo:** levels with 1–3 stars (based on mistakes), hints, best times and stats.
- **Difficulty:** Easy, Medium, Hard and Expert presets, or Custom sliders (columns, rows, longest arrow, twistiness, tangle, hearts, hints), with an optional "ramp up each level".
- **Versus** (every player gets the same board): Face-off (two players, split screen on one device), Race the bot (Rookie, Pro, Master) and Pass & play (2–6 players, ranked by time).
- **Daily puzzle:** one board a day, the same for everyone (seeded from the date, so it works offline). A month calendar shows solved days; past days of the month can be caught up, and trophies come for the first daily, seven in a month and a full month.
- **Relaxed:** endless boards with no clock and no hearts.
- **Eraser booster:** lift any one arrow off the board, even a blocked one (one per level or daily, more in Endless and Relaxed).
- Six colour themes, sound and vibration. Every generated board can be fully cleared.

Live: https://unknot-sandy.vercel.app

Not added: hand-made level packs (boards are generated) and rotating or sliding arrows.

## Run locally

A static site with no build step: `index.html` (all code inline), `manifest.webmanifest`, `sw.js` and `icon.svg`.

```sh
python3 -m http.server 5178
```

Installable as a PWA. The Android app (GitHub Releases) is a Capacitor shell that opens the live site.
