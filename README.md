# lantern-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/sanqiy/lantern-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/sanqiy/lantern-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Maze** — carry a lantern through five fog-bound mazes. In each depth, gather the
three lost flames to unchain the golden gate, chart the keeper's map as your light reveals
it, follow the compass, and mind the gloom wisps whose touch dims your flame. Every run is
timed and step-counted against par, across three difficulties (Calm, Standard, Gloom).

- **Walk** with WASD / arrow keys, hold Shift to hurry, or **click a corridor** and the
  keeper pathfinds there.
- **Fog of war**: you see only what your lantern lights; explored stone stays dimly charted
  on the minimap, which fills in as you go.
- **Compass** points to the nearest lost flame, then to the gate once it stands open.
- **Gloom wisps** wander the dark; their touch gutters your lantern and costs +5 seconds.
- **Ledger**: flames, steps vs par, and time vs par, ending in a letter grade.
- Synthesized WebAudio sound (no audio files), seeded mazes, zero network requests.

## Run it

```sh
# Play: serve the static game, then open http://localhost:8080
npx serve game        # or any static file server; game/index.html also opens directly

# Hand the entry in the way the grader does:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are staged deterministically with `game/index.html?shot=title|play|gate|win&seed=20261212`
(see `shots.json`); each scene walks the keeper along real shortest paths, so the frame is
what play actually looks like.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
