# WORLD continuity experiment

Run `node tools/serve.mjs 5812 --loopback` from the repository root. Open
[the local flight](http://127.0.0.1:5812/?map=world&experimental=1&telemetry=0).
The source page redirects to [the standalone chart](http://127.0.0.1:5812/src/maps/world/?map=world&experimental=1&telemetry=0).
The direct URL avoids loading the regional app's module graph. Both entries require an explicit
`map=world` and `experimental=1` on localhost, 127.0.0.1 or [::1]. The registry, saved map choice, resume
and ordinary map selection stay regional. No WORLD data, chart code or frame loop starts on an ordinary flight.

## Fly the chart

Choose a leg, or append `&route=LTFM-KJFK`. The default example is KSFO–KLAX. The other presets
are `LTFM-LGAV`, `date` and `pole`. The last two cross the date line at about 10° N and the north pole.
The route slider seeks and pauses. Use 1× for real time or up to 1024× to cross the Atlantic in about 33 seconds.
The flight stops over the destination at the selected height.

| Control | Action |
| --- | --- |
| Left / right or hold the turn buttons | Leave guidance, steer along a new great circle |
| Up / down or hold the climb / descent buttons | Change ellipsoid height, bounded to 1–18 km |
| G | Fly directly to the original destination from here. Resets the slider origin |
| Space / R | Pause or resume / restart the selected example |
| + / − buttons | Change the local range. Zoom in at KSFO or LTFM for runway lines |
| V or “Tüm rota” | Toggle the local heading-up chart and the fixed whole-route projection |

The teal line shows guidance or a dashed target pointer during manual flight. Orange tracks recent
positions. In the overview the orange meridian is 180° when visible. The circular boundary is a chart
clip. The graticule is geographic, with no terrain or coastline layer. True heading and longitude show
a dash at a pole. The physical forward vector continues through it.

## Local airport catalog

With an existing read-only `.cache/world-airports/manifest.json` and its snapshot, run
`node tools/serve.mjs 5822 --loopback`. Open the
[chart with the picker](http://127.0.0.1:5822/src/maps/world/?map=world&experimental=1&catalog=1&telemetry=0).
The extra `catalog=1` switch enables **Meydan seç**. The selected preset still uses the bundled data.

1. For a close look at the departure, set the time multiplier to 1×. Open **Meydan seç**.
2. Under **Kalkış**, enter `LTFM` or `IST`, press **Ara** or Enter and select the result.
   Repeat under **Varış** with `KJFK` or `JFK`. For Tokyo to Sydney try `Tokyo Haneda` (RJTT) and `SYD` (YSSY).
3. **Rotayı uç** starts the selected flight in the local 10 km view. Move the slider to either end
   to pause over the airport. The header counts the runway lines for each endpoint.
   **Pist çizgisi yok** means the field is a point on the chart. Arrival is an overflight at the
   selected altitude. This mode neither simulates a landing nor verifies runway suitability.

The dialog pauses the flight and suspends its shortcuts. Editing invalidates that side's selection
and pending results. Two distinct fields are required. **Tekrar dene** retries a failed read.
**Kapat** discards the draft and restores the previous flight and pause state. The last confirmed
pair stays in the route selector until replacement or reload.

## Coordinates and motion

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
  The chart projects the aircraft, fixed marks and a 256-sample trail through the same frame.
- `createFlightPoseReader()(view, sourceFrame, renderFrame)` reads the JS or Rust/WASM FlightView
  and reuses one output pose, preserving orientation, velocity and the original snapshot. Supply
  a WORLD tangent frame for the simulated coordinates. Regional UTM origins, grid convergence
  and MSL heights need their own conversion. The preview does not run or move the regional FDM,
  drive the worker, model landing or supply ground, collision or water queries.

## Cells and airport data

`cells.js` maps the geodetic normal to one of six cube faces with 128 × 128 cells each. Neighbours
are generated on demand across face boundaries. The stream takes a provider `load(id, signal)`
and an optional release callback. It keeps up to nine visible cells, nine staged cells and three
outstanding loads including cancelled requests. Payload size must be bounded by the provider.
The chart samples 9 × 9 points per cell. A move keeps matching cells and aborts obsolete work.
The previous window stays in its original coordinates until a complete new window is ready.
`current` is undefined during that fallback. Null or failed loads allow explicit retry.
The in-memory chart is the only consumer. Nothing reads ground height from stale cells.

`airports.js` adapts `data/sf/region.json` and `data/sf/runways.json` via inverse UTM, and
`data/tr/airfields.json` directly. These small datasets load near their regions and are reused.
KLAX, LGAV and KJFK are approximate example fixes with empty runway lists. A runway line is
plan geometry only. Published `elevationM` is field metadata, with no geoid correction or surface model.
See the source notes in the local files for attribution. This experiment is unsuitable for navigation.

Opening the picker loads `catalog-ui.js` through `loadCode`. The first submitted query reads the
directory via `createWorldAirports()` from `../world-airports/index.js`. Exact code hits skip the name
index. Each search requests at most six results. Both inputs share one reader and snapshot revision.
`catalog.js` keeps only chart coordinates, labels and precise strips with two valid recorded ends,
consistent lengths and known positive widths. Estimated and unlocated strips are omitted.
The catalog cell source contains only the two chosen fields. Switching sources replaces the cell
stream so cached cells cannot mix directory and preset geometry, even for identical airport IDs.
Neither a lookup nor a failed query modifies `createAirportSource` or the local examples.

## Checks

```sh
for suite in geo journey cells journey-airports flight-pose chart preview airports airport-runways catalog; do
  node "tests/world-$suite.test.mjs" || exit 1
done
node tests/maps.test.mjs
node tests/world-preview.mjs  # loopback port 5812 and system Chrome
```

With the local snapshot and the catalog server on port 5822, run the following from the repository root.
The last command sends the existing preview test to the same port without modifying its source.

```sh
node tests/world-catalog.test.mjs --snapshot
node tests/world-catalog.mjs
sed 's/127[.]0[.]0[.]1:5812/127.0.0.1:5822/g' tests/world-preview.mjs | node --input-type=module
```

For the same pose test with the existing Rust toolchain and wasm32 target, build offline or use
a local host-math binary as described in [rust-core.md](rust-core.md).

```sh
target_dir=$(mktemp -d)
cargo build --locked --offline --manifest-path rust/Cargo.toml -j 2 --profile wasm \
  --target-dir "$target_dir" --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math
GK_FDM=wasm GK_FDM_WASM="$target_dir/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm" \
  node tests/world-flight-pose.test.mjs
```
