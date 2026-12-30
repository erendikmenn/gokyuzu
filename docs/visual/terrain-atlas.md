# Atlas daylight terrain

Append `&terrainExp=atlas` to a regional flight. Try [Kapadokya](http://127.0.0.1:5833/index.html?map=tr&spawn=TR-AIR-KAPADOKYA&aircraft=f16&quality=medium&pr=1&look=cinema&clouds=0&telemetry=0&terrainExp=atlas)
or [Ölüdeniz](http://127.0.0.1:5833/index.html?map=tr&spawn=TR-AIR-OLUDENIZ&aircraft=f16&quality=medium&pr=1&look=cinema&clouds=0&telemetry=0&terrainExp=atlas).
Remove the parameter for the control. Use `gpu.html` for WebGPU. Classic, cinema and golden days work.
Night skips the experiment. `lookfx=-ground` skips the lowland treatment and `lookfx=-snow` suppresses snow.
The separate [alpine](terrain-alpine.md) option, map selection and WORLD preview keep their existing defaults.

## Reproduce locally

Use the existing local assets. From the repository root, run `node tools/serve.mjs 5833 --loopback --isolate`.
In another terminal, run each command separately. Stop the server with Ctrl+C afterwards.

```sh
node tools/qa/terrain-alpine.mjs --atlas --shots --wasm
node tools/qa/terrain-alpine.mjs --atlas --shots --gpu
node tools/qa/terrain-alpine.mjs --atlas --only --classic --low --mesh
node tools/qa/terrain-alpine.mjs --atlas --only --high --gpu
```

The first command requires an existing WASM build. Omit `--wasm` for JS. Each comparison launches muted
headless Chrome, restricts the game to loopback, waits for the live F-16 worker flight and checks the
on-screen materials. The script moves only the camera. It saves `<view>-<backend>-{base,atlas}.png`
under `.cache/terrain-atlas/` with `--shots`. Use e.g. `--view=kapadokya` to repeat a single view.
Low and high default to Çukurova and Erciyes and append the quality name to the directory.
The medium views use 1024 × 576, pixel ratio 1, 49° vertical FOV, cinema and no clouds.
Coordinates are metres in the Türkiye grid, with Y above sea level.

| View | Camera X, Y, Z | Look at X, Y, Z | Inspect |
|---|---|---|---|
| cukurova | 585338, 230, 430876 | 585960, 12, 430076 | Field boundaries and orchards |
| adana | 585338, 6200, 430876 | 583038, 20, 423076 | Same ground at cruise height |
| persembe | 705179, 1650, -5013 | 705779, 1430, -5713 | Grass, tracks and shaded hollows |
| kapadokya | 519150, 1470, 237058 | 518550, 1110, 236058 | Dry open ground and pale rock |
| oludeniz | 22722, 510, 497337 | 23922, 60, 495937 | Lagoon, beach and steep faces |
| ordu | 761148, 560, -49884 | 762000, 30, -50984 | Vegetation on coastal slopes |
| pist | 1198870, 1840, -72285 | 1199820, 1790, -72975 | Kars 06L approach |
| erciyes | 568532, 3730, 246943 | 570832, 3450, 244643 | Alpine cliffs and snow |

## Local comparison on 27 December 2026

All eight medium views matched their control heights in Chrome on WebGL2 batch with WASM and
WebGPU with JS. No optional terrain modules were requested by either control. The table shows the
percentage of pixels in the lower half of each screenshot whose mean absolute RGB channel change
from its own control reached 8 out of 255. Moving scenery and water can also affect these figures.

| View | WebGL2 | WebGPU |
|---|---:|---:|
| Çukurova | 32.1% | 32.1% |
| Perşembe Yaylası | 24.8% | 25.1% |
| Kapadokya | 33.8% | 33.6% |
| Ölüdeniz | 18.8% | 18.6% |
| Adana at 6200 m | < 0.1% | < 0.1% |

Comparing the two Atlas renders directly, mean absolute RGB differences on those same lower halves
ranged from 0.23 to 1.26 out of 255 across the eight views. The runway shot waits for the airport
layer as well as its terrain. These are short visual checks without a sustained frame-rate measurement.

## Material and budget

The control showed dark stippling across pastures and orchards, smeared dry slopes and very dark forest
in shadow. Parcel boundaries were already clear from high altitude. Atlas replaces the close grain and
the day look's repeating crowns. It classifies the raw orthophoto by relative green, warmth and luminance,
using slope to pick out rock on neutral ground. Valleys, aspect and canopy adjust the tone. The same
bounded normal perturbation as alpine supplies grazing light. Water coverage, terrain geometry, the
altitude sampler and the streamed object layers are unchanged.

On the node path, Atlas uses shader properties for snow and surface relief. Initialize them once in
the colour graph. In three r187 a variable initialized in a conditional block can be reset when the
normal or lighting graph reads it, flattening the light on the entire surface.

The three rotated projections reuse `detail.png`. A coarser band bends each finer one. All rotations
repeat by whole cycles across the 8192 m camera anchor. Gradients include the height differential on
inclined beds. Distance and surface footprint both fade a band before skipping its read.

| Lowland band | Period | Fades out over distance | Fades out over metres per pixel |
|---|---:|---:|---:|
| Broad | 1024 m | 4–9.6 km | 9–28 |
| Inclined | 256 m | 1.15–3.2 km | 2.5–7 |
| Fine | 64 m | 200–800 m | 0.5–2 |

Low quality, phones, entry GPUs and software renderers only apply lowland tone. Tablets allow the
first band. Medium and integrated GPUs allow two bands. High and ultra allow three on other devices.
With two or more bands available, one extra photo read at mip 2 can restore local contrast on magnified
imagery. Its weight falls to zero at photo boundaries and mixed shore texels. The tint fades by 18 km.
Alpine has its own [costs and shelter buffer](terrain-alpine.md). Atlas adds no textures, tile storage,
draws, CPU terrain passes or background data providers. With the flag absent its optional modules stay unloaded.

## Regional inputs

`src/world-sf/terrain-climate.js` exports a dependency-free `atlasRegion` for a local frame with south
along +Z. A regional map can supply `terrainClimate` with latitude in degrees, humidity in [0, 1]
and snowLine in metres. Latitude falls back to the region origin. Aspect weakens toward the equator
and reverses in the south. Humidity defaults to 0.5. The values are fixed at terrain creation.
Türkiye keeps its 2130 m spring line and the existing spatial rise. Other regions default to no snow.
Mission overrides and the phone rule still apply. WORLD has no new renderer or data source.

Coverage is inferred from imagery. It cannot recover individual trees, road geometry or rock silhouettes
missing from the source data. Check the limits and the tile lifecycle with the following tests.

```sh
node tests/terrain-atlas.test.mjs
node tests/terrain-alpine.test.mjs
node tests/terrain-alpine-node.test.mjs
node tests/terrain-shelter.test.mjs
node tests/terrain-streaming.test.mjs --atlas
```
