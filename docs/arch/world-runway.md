# World runways in the game

In a World-enabled staging build, choose a departure and optionally an arrival in the
[game menu](world.md). The same menu lists runway, gate and final approach starts when available.
The map adapter in `src/maps/world/game-map.js` projects the recorded runway ends into
the flight grid. The runway heading in that grid and its geographic bearing can differ.
The game uses the grid for forces and guidance and corrects the HUD heading.

The first runway start is inset by up to 55 m. The final start uses the selected landing
end and the game's glide slope, 9 km before the threshold. The practice-start check can
shorten the approach or move the aircraft above an obstruction. In a planned flight a hill
in the final raises that end's glide slope, in tenths of a degree up to 4.5. The elevations in
`data/world/field-elevations.js`, published ones and one read from the terrain, replace missing or impossible catalog values. Approach and runway data are for simulation only.

`src/world-sf/index.js` assembles the scene. `game-terrain.js` and `game-airfield.js`
use the same projected airport records as the flight model. Nearby airports may stream
in and out independently of the selected pair. Regional packs supply the original
San Francisco and İstanbul airports where applicable.

## Offline checks

The former `tests/world-runway.mjs` exercise runs as `tests/world-game-flight.test.mjs`.
It opens the staged directory in memory, builds the game's scene and exercises brakes,
rotation, climb, manual takeover, autopilot, touchdown, rollout and restart with the A320neo.
No renderer or audio device is required. The menu and runway geometry have separate checks.

```sh
node tests/world-game-menu.test.mjs
node tests/world-game-flight.test.mjs
GK_FDM=wasm node tests/world-game-flight.test.mjs
node tests/world-runway-surface.test.mjs
node tests/world-game-airfield.test.mjs
node tests/world-game-terrain.test.mjs
node tests/world-pair-flight.test.mjs
```

The independent flight and runway accuracy checks still support local catalog snapshots.
`world-runway-fdm` checks the GLB contact positions, both runway phases and the final stop.
`world-pair-flight` tests guidance over the full route, including the antimeridian and poles.

```sh
node tests/world-runway.test.mjs --snapshot
node tests/world-runway-fdm.test.mjs --snapshot
node tests/world-runway-fdm.test.mjs --snapshot --wide
node tests/world-pair-flight.test.mjs --snapshot
```
