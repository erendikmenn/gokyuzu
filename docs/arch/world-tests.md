# World test guide

The [game](world.md) supplies the map registry, menu, regional artwork, aircraft and
SF terrain. The tests mount the relevant game components directly. A local archive
supplies data only. The browser fixtures intercept requests and need no server.

## Where the page checks moved

All file names in this table are relative to `tests/`. The first column includes
historical names to make old test failures searchable.

| Former check | Current coverage |
| --- | --- |
| `world-preview.test.mjs` and entry in `world-preview.mjs` | `world-entry.test.mjs` checks loopback, other hosts, old links, stored choices, lazy imports, the three production buttons and the explicit staging flag. |
| Chart, flight controls and interrupted reads in `world-preview.mjs` | `world-chart.test.mjs`, `world-route-entry.test.mjs` and `world-game-menu.test.mjs` cover chart changes, poles, the date line, range retry and stale searches. The journey, cells and pair-flight tests retain the navigation and moving-origin checks. |
| Airport chooser, presets and chart | `world-catalog.mjs` uses the game picker, keyboard and original İstanbul and Bay Area images. `world-catalog.test.mjs` and `world-journey-airports.test.mjs` use the catalog and regional runway records, including six LTFM strips. |
| `world-route-resume.mjs` and route saves | `world-route-save.test.mjs` exercises the [game recorder](../map/world-rota-kaydi.md), field re-selection, pause, tab conflicts, backup and recovery. `world-journey-resume.test.mjs` covers kinematic continuity. |
| `world-runway.mjs` | `world-game-flight.test.mjs` flies the [game starts](world-runway.md) with the A320neo. `world-scene-archive.mjs` checks the exterior and chase camera for 30 frames after 18 warmup frames. `world-airfield-webgl.mjs` measures the draws. |
| Mountains on a planned route | `world-terrain-route.test.mjs` flies synthetic ridges with the A320neo and the F-16. It also checks the landing end, cruise height, circles, glide slope, where relief pages and survey cells land, slow or missing height data, map edits, a reset and warnings. |
| Runway, apron and lights | `world-airfield.test.mjs` and `world-runway-surface.test.mjs` inspect the game geometry, markings, lights, stands, taxi links and materials. `world-scene.test.mjs` checks five camera rays and survey crossings at 1× through 16×. |
| A350 seat and custom instruments | `world-pilot-seat.test.mjs`, `world-seat-airframe.test.mjs`, `world-seat-displays.test.mjs` and `world-seat-telemetry.test.mjs` use the aircraft rig, game camera, avionics, flight model and clock. |
| Clouds, precipitation and glass | `world-route-clouds.test.mjs` and `world-weather.test.mjs` use the game's weather passes. `world-seat-rain.test.mjs` checks droplets on the A320 and excludes opaque A350 surfaces and instruments. |
| Ground, night, water and grain | `world-soil-relief.test.mjs`, `world-night.test.mjs`, `world-day-sea.test.mjs` and `world-field-detail.test.mjs` check the game terrain, cover worker, SF material, colour inputs and sampling across origin shifts. |
| Photo objectives | `world-challenges.test.mjs` keeps the mission logic and mounts its own controls for the optional DOM test. It adds no menu entry. |

## CPU and silent browser checks

Run the 23 source tests from the repository root. Repeat with `GK_FDM=wasm` and
the local WASM binary for the tests that use the flight model.

```sh
for suite in entry catalog game-menu route-entry chart journey-airports challenges \
  game-flight route-save airfield runway-surface scene pilot-seat seat-airframe \
  seat-displays seat-telemetry seat-rain route-clouds weather soil-relief night \
  day-sea field-detail; do
  node "tests/world-$suite.test.mjs" || exit 1
done
```

The Chrome checks below disable GPU acceleration, WebGL and audio. The two seat
checks decode the original GLBs. The menu check draws the two regional images on a
CPU canvas. The final two commands read a local stage in `.cache/`. The Node check
uses `map.json` and the blocks. The browser run also needs Earth and atlas images.

```sh
node tests/world-catalog.mjs
node tests/world-challenges.test.mjs --chrome
node tests/world-pilot-seat.test.mjs --dom
node tests/world-seat-rain.test.mjs --dom
STAGE_DIR=.cache/world-stage node tests/world-scene.test.mjs
STAGE_DIR=.cache/world-stage node tests/world-scene-archive.mjs
```

`world-scene-archive.mjs` builds the current worker in memory and reads byte ranges
through the game reader. It checks decoded images and heights at Ölüdeniz, Aletsch,
Konya and offshore, five views at each of YSSY, LTFM and KSFO, and grid changes on
the way to KJFK. A parent image is acceptable only for an absent centre tile. The
renderer is a test double, so the results describe the inputs to drawing.

## Separate WebGL checks

These checks need WebGL. Terrain checks use the same `STAGE_DIR` as above.

- `world-airfield-webgl.mjs` retains five runway pixel comparisons, both depth modes
  and the A320 frame budget. Use `--snapshot LTFM` with a local airport catalog.
- `world-day-sea.test.mjs`, `world-field-detail.test.mjs` and `world-weather.test.mjs`
  accept `--webgl`. The field test also accepts `--ova` for Konya.
- `world-pilot-seat.test.mjs` and `world-seat-rain.test.mjs` use `--chrome` for rendered
  checks. `world-route-clouds.mjs` and `world-route-weather-detail.mjs` sample cloud passes.
- `tools/qa/world-glacier.mjs`, `tools/qa/world-stability.mjs` and
  `tools/perf/world-crossings.mjs` measure relief, image stability and frame timing
  on the game scene. Paths in this item are relative to the repository root.
