# Alpine terrain experiment

Add `terrainExp=alpine` to a daytime flight. The switch works on the local classic day as well as
`look=cinema` and `look=golden`. Night and URLs without that exact option keep their existing materials.
There is no new map or start point.

## Local comparison

Start `node tools/serve.mjs 5813 --loopback --isolate` from the repository root with the local game assets.
Open [Erciyes](http://127.0.0.1:5813/index.html?map=tr&spawn=TR-AIR-ERCIYES&aircraft=f16&quality=medium&pr=1&look=cinema&clouds=0&telemetry=0&terrainExp=alpine)
and remove `&terrainExp=alpine` for the control. The airborne start is at X 576001, Z 230670,
2720 m MSL, heading 200°. Use `gpu.html` for the node renderer.

The following commands use headless system Chrome in a temporary profile. The test mutes the game, blocks
off-origin page requests, waits for the real worker flight and terrain detail, then fixes the camera for two views.
It checks the optional chunk, material variant, rendering errors and ground heights. The TR catalog declares that it has no free-flight challenge module.
Both runs check for failed responses, including missing optional modules.

```sh
node tools/qa/terrain-alpine.mjs --shots
node tools/qa/terrain-alpine.mjs --gpu --shots
node tools/qa/terrain-alpine.mjs --only --mesh --classic
```

Use `--wasm` with an existing local WASM build to require the Rust flight model. The offline build used here was
`cargo +1.94.0 build --offline --locked -j 2 --manifest-path rust/Cargo.toml --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math`.
Screenshots go to `.cache/terrain-alpine/` when requested. Stop the local server with Ctrl+C.

| View | Camera X, Y, Z (m) | Look at X, Y, Z (m) | Height under camera (m) | Selected tiles |
|---|---|---|---:|---:|
| Erciyes | 568532, 3730, 246943 | 570832, 3450, 244643 | 2916.512 | 52 |
| Ridge | 570032, 3280, 244143 | 570732, 3520, 244543 | 3198.116 | 55 |

## Short smoke on 27 December 2026

1024 × 576, pixel ratio 1, 49° vertical field of view, medium, cinema, clouds off, F-16.
Each view used 24 warm-up animation frames and 42 sample intervals. Times are medians from the game's
whole-frame GPU timer (`__game.card.last`, `gputime=1` on WebGPU) and browser animation callbacks.
These few samples include other rendering work and scheduling noise. They cannot establish sustained FPS or
isolate the cost of the terrain pass. Compare each backend with its own control.

| Renderer and worker | View | GPU ms, control → alpine | GPU samples | Animation interval ms, control → alpine |
|---|---|---:|---:|---:|
| WebGL2 batch, WASM | Erciyes | 2.13 → 2.41 | 5 → 4 | 75.00 → 58.33 |
| WebGL2 batch, WASM | Ridge | 1.75 → 1.66 | 5 → 5 | 83.33 → 83.33 |
| WebGPU, JS | Erciyes | 1.38 → 1.67 | 5 → 6 | 83.33 → 83.33 |
| WebGPU, JS | Ridge | 1.11 → 1.25 | 5 → 5 | 83.33 → 83.33 |

Both views showed darker, broken outcrops, smaller snow tongues and more local variation in the lit rock.
The measured heights and selected tile counts matched in each pair. The skyline is still limited by the
original elevation grid, typically 32–64 m on these mountains.

## Material and budget

- Türkiye keeps its regional rise above 2130 m and the mission's replacement line when supplied.
  Other maps use a provisional 2850 m line for the experiment. Phones retain the mission-only snow rule.
  `lookfx=-snow` disables snow. The north-facing bias and prevailing westerly are fixed assumptions,
  independent of changing flight weather. The imagery colour only approximates vegetation.
- At tile build time the second differences use the same one-sample border as the normals.
  Concave slopes retain snow and convex ones shed it. Each mesh gets one normalized byte per vertex,
  including copied skirt values. WebGPU widens scalar byte attributes to floats on upload.
  The WebGL batch adds one R8 atlas with the existing slot layout, 4225 bytes per slot, plus one
  reused staging tile. Half grids sample within their own slot. The atlas is disposed with the batch.
- The four filtered projections reuse the existing detail texture. Their rotations give whole repeats
  across the 8192 m camera raster. Only mountain or potential snow pixels can reach the reads.
  The 32, 128 and 512 m layers fade out by 500, 2400 and 8500 m. The simplest water quality also skips
  the two finest layers. Surface gradients perturb lighting, bounded below 0.58 in magnitude.
- No vertex displacement, new imagery or change to the height sampler, flight model, screen error
  thresholds or eviction budgets. At the 950-tile preset the extra batch atlas takes about 4.4 MiB.
  Without the switch there is no shelter buffer or alpine module request. In a local comparison against
  `771aac46`, 72 combinations of mesh type, anchor, water quality, day/night and snow produced identical
  WebGL shader text, defines, uniform names and cache keys.

Run `node tests/terrain-alpine.test.mjs`, `node tests/terrain-alpine-node.test.mjs` and
`node tests/terrain-shelter.test.mjs` for the material, anchoring, bounds and seam checks.
Run `node tests/terrain-streaming.test.mjs` with and without `--alpine` for tile ownership, height,
budget, quality changes, fallbacks and disposal.

The local `terrain-patch.test.mjs` also checked the shared SF and İstanbul assets. Six of eight checks passed.
The KNGZ mound still reached 7.21 m with a 3.13 m edge maximum, and the LTFM taxiway sample at
X −17600, Z −24800 was 88.29 m. That test, its height decoder, sampler, airport helper and patch
specifications match `771aac46`. It reads the height files directly, independently of the material.

## Local height verification after rebuilding

In the integrated preview, rerunning the existing terrain corrections on independent copies fixed both
failures. All eight checks passed, including the unchanged samples outside the affected areas. The
shared asset store and released files were left untouched. Run these commands on a private copy of
the generated assets with the geographic build dependencies available.

```sh
GEO_REGION=sf python3 tools/geo/terrain_patch.py
GEO_REGION=ist python3 tools/geo/terrain_patch.py
node tests/terrain-patch.test.mjs
node tools/assets/packs.mjs --maps sf,ist --only pins
```
