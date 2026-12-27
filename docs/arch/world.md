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

The optional `createAirportSource(read, lookup)` callback accepts one ID and returns a record or
promise. Once `../world-airports/index.js` exists, bind its lookup through a lazy `loadCode` import
at the demo boundary. The current checkout makes no speculative import or HTTP probe.
A missing or invalid record keeps the local example. Coordinates are in degrees.

```js
{ id, lat, lon, elevationM, runways: [{ a: { lat, lon }, b: { lat, lon }, lengthM, widthM }] }
```

## Checks

```sh
for suite in geo journey cells journey-airports flight-pose chart preview; do
  node "tests/world-$suite.test.mjs" || exit 1
done
node tests/maps.test.mjs
node tests/world-preview.mjs  # with the loopback server above and system Chrome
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
