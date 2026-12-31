# World in the game

World uses the same `index.html`, `src/app/main.js` and `createSFWorld` as San Francisco,
İstanbul and Türkiye. The registry adds Dünya only when the staging build sets
`globalThis.irtifaStageGame` to the boolean `true`. A normal build has three maps.
Localhost follows the same rules. The first visit still defaults to San Francisco.

In a World-enabled build, `?map=world&from=LTFM&to=KJFK` selects an airport pair.
Use the **Kalkış** and **Varış** fields in the game menu for code or name searches.
A city is found by its Turkish or English name (`src/maps/world-airports/cities.js`), its main airport first.
The departure can stand alone. An unusable arrival leaves the valid departure available.
The game uses its own [runway starts](world-runway.md), flight model, navigation chart,
weather, aircraft and [free-flight saves](../map/world-rota-kaydi.md).

## Scene and directory

- `game-map.js` projects the selected records into the game's runway and spawn format.
  Free flight uses `free-grid.js`. A pair uses `game-route.js`. The menu and in-flight
  charts in `game-chart.js` share the flight grid, including the original regional artwork.
- `route-relief.js` reads the ground a planned route has to clear, before the world is built: the installed relief
  pages around both fields and along the route (for an airliner only under 1,000 km: a longer flight cruises above
  every summit), and the 90 m survey cells next to hilly fields. The start waits up to six seconds. The relief pages
  alone serve on a slow line. Where a page did not come or a field has none (Greenland, Iceland), the route is planned
  as over flat land and the player is told. So is the player of a flight too short for a fighter's or a helicopter's
  steps down (under 88 and 30 km) with a mountain in its way: it is not planned around.
  `game-route.js` picks the landing end, the cruise height and the warnings; that of the arrival comes again 180 km
  before a far field. `src/nav/arrival.js` searches the vectors with the clearances of `src/nav/terrain-path.js`,
  whose `climbOut` is the climb measured with the autopilot of each airliner, light and at its take-off limit, at 0
  to 3,300 m.
- `game-terrain.js` assembles the streamed survey and airports. `survey-terrain.js`
  uses the SF terrain material. `region-stream.js` brings the original regional layers
  into the flight. The main-thread flight model queries the same ground.
- `game-data.js` opens the staged data with `stage-reader.js`. The catalog reader in
  `src/maps/world-airports/` pins a revision and loads only the requested shards.
  Exact codes skip the name index. The menu shows up to six results. The selected pair
  stays separate from nearby streamed fields. See [data preparation](../../tools/geo/world/README.md).
- `tools/geo/world/stage.cjs` prepares the data archive and worker. The staging game
  build is separate in `tools/build/private-world.mjs --base <page>` and is published with
  `tools/deploy/staging_add.mjs`. The local surface overlay can build its fallback worker with `node tools/geo/world/local-worker.cjs`.

## Coordinate and flight checks

The following utilities also support the offline accuracy tests. They do not start a page.

- `src/maps/world/geo.js` uses geodetic degrees and ellipsoid height `altitudeM` in metres.
  WGS84 has semi-major axis 6,378,137 m and inverse flattening 298.257223563. ECEF positions
  and local differences stay in JS doubles. A tangent frame's x, y and z point east, up and south.
  Local y includes curvature relative to the origin. Read height from the global point.
- `greatCircle(a, b).at(metres)` samples the short arc on the sphere of geodetic normals,
  mean radius 6,371,008.8 m, with linear height interpolation and a true course in degrees.
  The distance is spherical and independent of elevation. Exactly antipodal endpoints use the
  northbound choice. At coincident endpoints the horizontal distance is zero.
- `journey.js` is a kinematic experiment at 240 m/s along that sphere. It holds flight height
  independently of the endpoints. Manual turns rotate the tangent about the geodetic normal.
  Time scaling accelerates travel and vertical speed while steering remains in pilot time.
  At 16 km displacement a new tangent frame takes over. Only position receives a translation.
- `createFlightPoseReader()(view, sourceFrame, renderFrame)` reads the JS or Rust/WASM FlightView
  and reuses one output pose, preserving orientation, velocity and the original snapshot. Supply
  a WORLD tangent frame for the simulated coordinates. Regional UTM origins, grid convergence
  and MSL heights need their own conversion.

`cells.js` maps the geodetic normal to one of six cube faces with 128 × 128 cells each.
Its bounded stream keeps matching cells and aborts obsolete reads. The previous window
stays in its original coordinates until a complete new window is ready.

## Verification

Run from the repository root. The game directory fixture uses compressed, in-memory
byte ranges and the normal data reader. The default checks need no browser or service.

```sh
for suite in entry game-map game-menu route-entry catalog game-flight game-terrain route-save \
  geo journey cells journey-airports flight-pose chart; do
  node "tests/world-$suite.test.mjs" || exit 1
done
node tests/world-terrain-route.test.mjs
node tests/maps.test.mjs
node tests/menu-choice.test.mjs
```

With a read-only local airport snapshot, `node tests/world-route-entry.test.mjs --all`
checks every ident. `node tests/world-catalog.test.mjs --snapshot` checks two international
pairs. `node tests/world-catalog.mjs` is an optional silent browser check of the real
menu and keyboard interaction at three viewport sizes.

The [World test guide](world-tests.md) maps the former page checks to the game
entry, menu, aircraft, terrain, weather and archive tests. It separates CPU checks
from optional pixel and frame measurements.

For the same pose test with the existing Rust toolchain and wasm32 target, build offline or use
a local host-math binary as described in [rust-core.md](rust-core.md).

```sh
target_dir=$(mktemp -d)
cargo build --locked --offline --manifest-path rust/Cargo.toml -j 2 --profile wasm \
  --target-dir "$target_dir" --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math
GK_FDM=wasm GK_FDM_WASM="$target_dir/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm" \
  node tests/world-flight-pose.test.mjs
```
