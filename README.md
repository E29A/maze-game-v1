# Lumen Labyrinth — The Lantern Keeper's Escape

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/E29A/maze-game-v1/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/E29A/maze-game-v1/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A complete maze game for the make.fun bounty
[Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).

You are the Lantern Keeper, lost in five hedge-walled labyrinths at dusk.
Each level is a seeded procedural maze you can see whole: find the brass key
hidden off the direct route, open the locked gate, and reach the golden exit
arch with its beacon of light. Gems reward detours, hooded sentinels patrol
and chase, and your parchment map fills in as you explore. Every run is timed
and counted — seconds, steps, gems, catches — and graded with stars.

## Play

Open `game/index.html` in a desktop browser. No build step, no network.

- **WASD / arrow keys** — walk the corridors
- **Mouse click** — set a waypoint; the keeper walks the shortest route
- **Space / Shift** — dash past sentinels (watch the cooldown meter)
- **P** pause, **R** restart level

Caught by a sentinel: +5 seconds and back to your last corner. Five levels,
growing mazes, more sentinels, more gems.

## Structure

- `game/index.html` — page shell and HUD buttons
- `game/src/main.js` — game state, input, sentinels, rendering, screenshot scenes
- `game/src/maze-generator.js` — seeded recursive-backtracker mazes, BFS pathfinding
- `game/src/audio.js` — synthesized WebAudio effects and music bed, no audio files
- `main.ts` — hands `game/` and `screenshots/` to `/output` with the dossier
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

Design review by gemini-4-carbon (Bansos); code written by Muse.
MIT licensed.
