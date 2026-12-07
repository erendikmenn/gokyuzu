# WebGPURenderer + TSL port (phase 4b)

Phase 4b of the renderer migration (phase 4a: [three-r187-inventory.md](three-r187-inventory.md), the inventory this
port works through). Goal set by the owner: three's `WebGPURenderer` with TSL node materials becomes the primary
renderer, with its WebGL2 backend as the fallback. The current `WebGLRenderer` path stays the default, unchanged, until
a map is fully green on the new path. No big-bang: modules move one at a time.

## Pages and entry

| page | three build | renderer |
|---|---|---|
| `index.html`, `ada.html` (default, production) | `three.module.js` | `WebGLRenderer`, unchanged |
| `gpu.html` (SF game), `ada-gpu.html` (Ada) | `three.webgpu.js` | `WebGPURenderer` on WebGPU; three falls back to its WebGL2 backend without an adapter |
| `gpu.html?renderer=webgl2n`, `ada-gpu.html?renderer=webgl2n` | `three.webgpu.js` | `WebGPURenderer` forced onto its WebGL2 backend (the node path on WebGL2) |

- The two three builds never load together: the node pages have their own import map. `"three"` points at
  `src/core/three-node.js`, which re-exports `three.webgpu.js` and adds inert stand-ins for the WebGL-only names it
  lacks (`ShaderChunk`, `ShaderLib`, `UniformsLib`, `UniformsUtils`). Unported modules therefore load. `"three/webgpu"`
  and `"three/tsl"` point at the build files, so addons get the same module instances.
- The module script of a node page is `src/core/node-entry.js`. It registers the node backend and the app's ported
  materials, then imports the app's own `main.js`.
- `index.html` does not pick by query parameter yet. The production CSP (`script-src 'self'`) forbids an inline
  selector, and an external blocking script would change the default page. The selector (`?renderer=`) moves into
  `index.html` in the commit that promotes a map. Until then, `index.html?renderer=webgpu` logs a hint and draws with
  WebGL.
- The node pages are development pages. `tools/build/bundle.mjs` bundles `index.html` and `ada.html` only, and the
  default bundle contains no `three.webgpu.js` code. `tests/renderer-backend.test.mjs` checks that no shared module
  imports TSL or a node-only module.

## Backend adapter (`src/core/renderer-backend.js`)

One object for what differs between the two renderers. main.js, Ada's main.js, the GPU guard, the texture policy and
the performance probe read it.

| member | WebGL (`wrapWebGL`) | node (`src/core/node-backend.js`) |
|---|---|---|
| `kind` / `api` / `isNode` | `webgl` / `webgl` / false | `webgpu` or `webgl2n` / the API actually used / true |
| `depth` | `log` | `reversed` (WebGPU; WebGL2 with `EXT_clip_control`), else `log` |
| `programCount()` | `info.programs.length` | `info.memory.programs`: shader modules, vertex and fragment counted apart. Only its changes are used (pre-warm loop, `pc`) |
| `drawCalls()` | `info.render.calls` | `info.render.drawCalls` |
| `textureReady(t)` | `__webglTexture` present at the texture's version | three's texture data initialised at its version, not the default texture |
| `gl()` | the context | the WebGL2 backend's context, `null` on WebGPU |
| `onLost(fn)` | – (the guard keeps its `webglcontextlost` handler) | three's `onDeviceLost` (WebGPU device lost, WebGL2 context lost), chained and latched |
| `createGpuTimer(glTimer)` | `EXT_disjoint_timer_query_webgl2` | WebGPU timestamp queries (`wg`); on WebGL2 the same GL timer, with three's own timestamp tracking off |
| `devFields()` | `rb=gl` `dz=l` | `rb=wg` / `wl`, `dz=r` / `l` |

Node renderer construction: `new WebGPURenderer({ antialias, powerPreference, forceWebGL, reversedDepthBuffer: true,
logarithmicDepthBuffer: false, trackTimestamp })`, then `await renderer.init()`; log depth is switched on right after
the backend's init when reversed-Z did not survive (WebGL2 without `EXT_clip_control`; `?depth=log`), instead of passing both flags
(three then drops log depth with a console warning on every WebGPU start). `compileAsync` and `initTexture` are the
same API on both renderers.

### Material conversion seam

three converts every non-node material when it builds a render object (`renderer.library.fromMaterial`). The node
backend wraps that call:

1. A registered port (`src/core/node-ports.js`, keyed by `material.userData.nodeKey`, else an own
   `customProgramCacheKey()`, else the name) builds the TSL material. The modules keep building and updating their
   WebGL materials unchanged. Ports read per-material uniforms with `materialReference('uniforms.<name>.value')`.
2. An unported `ShaderMaterial` / `RawShaderMaterial` falls back to a flat grey `MeshBasicNodeMaterial` (faint when
   the source is transparent). It logs once per kind: `[node] not ported: …`.
3. An unported `onBeforeCompile` patch is dropped (three's own conversion of the built-in material) and logs once.

Pipeline state (side, blending, depth, transparency) stays the source material's. Ports must put any JS-side branch
into the source's cache key: three caches built graphs by `customProgramCacheKey()` plus the material's properties,
without `name` / `userData`.

### Output transform (tone mapping, sRGB, fog) per material

`WebGLRenderer` tone-maps and sRGB-encodes inside every material's fragment shader, skips tone mapping for
`toneMapped: false`, blends in sRGB and mixes fog after the encode (`fog_fragment` follows `tonemapping_fragment` and
`colorspace_fragment`, with the fog colour uploaded in the output colour space). Stock `WebGPURenderer` renders into a
linear framebuffer target and runs one ACES + sRGB pass over everything: `toneMapped` is ignored (sky, clouds, glows,
HUD and cockpit displays come out greyed) and the fog is mixed before the encode. First Ada capture on WebGPU this
way: SSIM 0.981–0.992 against WebGL, 40–99 % of the pixels changed.

`node-backend.js installMaterialOutput` puts the transform back into the materials:

- `needsFrameBufferTarget` is pinned to false (no intermediate target, no output pass, MSAA on the canvas). Done
  before `init()`: the WebGL2 backend creates its canvas context with `antialias` only when no framebuffer target is
  needed.
- `renderer.contextNode` is a context whose `getOutput` (the hook three's XR layers use) applies
  `renderOutput(toneMapped ? toneMapping : none, outputColorSpace)` per material, then the scene fog with its colour
  converted to the output space, then a port's own `afterOutput(color, builder, fog)` step (GLSL that edits
  `gl_FragColor` after `colorspace_fragment`, e.g. Ada's cloud fog). `rawOutput = true` on a port skips the transform
  (GLSL without `colorspace_fragment`, e.g. Ada's runway glow).
- Renders into a render target (shadow maps, PMREM, RTT) use the plain context: linear output, as WebGL. The context
  id is part of every render object's cache key, so screen and target pipelines never mix.
- A `Color` background or the clear colour is cleared with its output-space value, as `WebGLBackground` does.

A custom `scene.fogNode` is applied as given, after the transform, unless it is flagged `beforeOutput`: then three's
stock `setupFog` mixes it in linear HDR before the transform (SF's aerial perspective, which replaces
`tonemapping_fragment` on WebGL). An app supplies it through `nodeEnv.sceneFog(scene)` (`node-ports.js`).

Other backend-level facts the SF ports rely on:

- WebGPU has no single-component 8/16-bit vertex formats: normalized `itemSize` 1 Int8/Uint8/Int16/Uint16 vertex
  attributes are widened to float32 at upload (index buffers untouched; logged once).
- Pipelines compile asynchronously and three skips a draw until its pipeline is ready, so a one-shot render into a
  target can be lost. SF re-renders its sky LUT and environment map a few times in the first seconds on the node path.
- Render-target V convention on both node backends: the texel sampled at `v` lies at clip `y = 1 − 2v`.
- three refreshes an object's bindings only when its material observer sees a change (matrix, material properties,
  geometry), not when a value inside `uniforms` / `userData.uniforms` changes. Ported materials force a full refresh
  every frame (`refreshEveryFrame` in `node-backend.js`; ported draws therefore gain nothing from `object.static`
  refresh skipping). Before that, a parked pose froze every per-frame uniform of an object that does not move (the
  cloud layer's `uTime`: the "cloud time state" SSIM outliers).
- `?depth=log` turns the reversed-Z depth buffer off (log depth), to test the log-depth code paths.
- TSL emits an expression where it is first used: a value that must be taken before a variable changes, or outside a
  branch (derivatives, texture samples), needs `.toVar()`.

Known limits of this scheme (review of the Ada pilot commit):

- Anything that reads the canvas back (viewport texture nodes, transmission) gets encoded, tone-mapped colour. Nothing
  in `src` uses them.
- `PassNode` / `RenderPipeline` render into targets under the plain context, without the pass's own merged context.
  Revisit before adopting post-processing.
- `renderer.toneMapping` / `outputColorSpace` are baked into the graphs; changing them at run time needs a rebuild.
- A texture or node `scene.background` is tone-mapped (WebGL's background is not). Ada and SF use a Color and domes.
- `compileAsync` is not wrapped: a pre-warm compile for a render target builds under the screen context (wasted, not
  wrong).
- Object ports are one-way: `clone()` of a ported object draws twice, and the original geometry's attributes stay
  flagged per-instance.

### Object ports

`THREE.Points` with a per-vertex `gl_PointSize` draws 1-px points on `WebGPURenderer`; sized points need an
instanced `Sprite` with a `PointsNodeMaterial`. A module tags such an object (`userData.nodeObject = key`), and
`node-ports.js registerObjectPort(key, factory)` builds the replacement when the object is added to a parent. The
original stops drawing (instance flags), the replacement is its child and reads the original's buffer attributes
(marked per-instance), so the module's own updates (`needsUpdate`) keep working.

### Seams (WebGL-API stand-ins to remove as callers port)

- `renderer.capabilities` (`getMaxAnisotropy`, `maxTextureSize`) and `renderer.extensions.has()` on the node
  renderer. `extensions.has()` is the WebGL2 backend's real extension list, false on WebGPU. WebGPU has no
  multi-draw: three issues one `drawIndexed` per merged `BatchedMesh` draw there (SFO's airport props: 877 draws in
  the view and again in the far shadow cascade), so the props take their `InstancedBatch` path (one `InstancedMesh`
  per part, culled per part instead of per instance) on WebGPU.
- `world-sf/city_material.js setAnisotropy`: on the node path the new value takes effect only at the next upload
  (three r187 sets a texture's anisotropy at upload).
- `world-sf/environment-shadows.js` reaches the node economy (`world-sf/node/shadows.js`) through
  `renderer.nodeEnv.shadowEconomy` (shared modules must not import node-only code).
- `BufferAttribute.onUpload` runs on the node path too (three r187's node backends never call it; the node backend
  calls it after the first upload and keeps an empty array of the same type, which three still reads for the index
  and vertex formats). `renderer.uploadGeometry(geometry)` uploads every attribute of a geometry (WebGLRenderer's
  behaviour at a first draw; the node path uploads only what the material reads): used by the city's warm-up.
- GPU memory meter on WebGPU: three's allocation counters (`createInfoMeter`), not the wrapped-GL meter.
- SF fog: the game's `THREE.Fog` is a parameter block (near = haze, far = time, colour = fog-bank amount / top),
  read by the aerial-perspective fog node (`world-sf/node/atmo.js`). As on WebGL, the colour channels are read
  sRGB-encoded (WebGL uploads `fog.color` in the output colour space): kept for parity, a latent WebGL-side quirk.

## Status

Work in progress; the sections below are filled per commit.

### Ada (pilot): every material ported

`src/ada/node/ports.js`, keys set in `src/ada/world/{sky,water,clouds,runway,terrainMesh}.js` (`userData` only: the
WebGL path is unchanged, Ada shots on `ada.html` before / after: SSIM 1.0000 on 4 poses, 0.9997 on the chase pose,
equal to the run-to-run noise).

| port | source | what it does |
|---|---|---|
| `ada-sky` | ShaderMaterial | `skyColor()` gradient, sun halo and disc; the dome keeps its real depth (no `xyww`) |
| `ada-water` | ShaderMaterial | ocean and lake: height-texture depth, scrolling normals, fresnel sky reflection, glint, foam, shallow alpha |
| `ada-clouds` | ShaderMaterial | billboarded puffs (`vertexNode`), atlas tile, sun-side light, own fog (`afterOutput`) |
| `ada-runway` | MeshStandard + patch | markings from `uv` (edges, centreline, keys, numbers, touchdown zone); numbers sampled outside the branch |
| `ada-terrain` | MeshStandard + patch | field colours, detail / rock / canopy terms, bump normal in view space |
| `ada-runway-glow` | Points (object port) | instanced sprite, `gl_PointSize` formula in device pixels, raw output |

Shots: `tools/perf/ada-shots.mjs` (fixed poses on Playwright's paused clock, HUD hidden; `--hide <nodeKey>` and
`--eval` for layer-by-layer debugging), compared with `tools/perf/ssim.py`. Reference: `ada.html` (WebGL).
Headless Chromium 153, Apple Metal 3, 1280×720, DPR 1.

| pose | noise (WebGL A/A) | webgl2n | webgpu |
|---|---|---|---|
| runway (chase) | 0.9997 / 0.967 | 0.9955 / 0.825 | 0.9916 / 0.809 |
| runway-low | 1.0000 / 0.997 | 0.9993 / 0.940 | 0.9954 / 0.919 |
| fields | 1.0000 / 1.000 | 0.9991 / 0.938 | 0.9941 / 0.929 |
| coast | 1.0000 / 1.000 | 0.9998 / 0.994 | 0.9940 / 0.932 |
| clouds | 1.0000 / 1.000 | 0.9971 / 0.874 | 0.9912 / 0.870 |

(SSIM / worst-tile SSIM.) What is left:

- Both: anti-aliased edges (mountain silhouettes, trees, wires) and shadow filtering around the aircraft. The water
  animates from the page's frame count, which differs by a few frames between backends (the lake in "clouds").
- `runway` (chase): the WebGL reference has a dotted line along |x| = 10 m (its GLSL samples the numbers texture
  inside a branch, so the mip level is undefined at the branch edge). The port samples outside the branch and has no
  line. A WebGL-side bug, not fixed here.
- Log-depth mode (WebGL2 without `EXT_clip_control`) is untested: both test machines' backends run reversed-Z. The
  cloud port writes the billboard's depth explicitly there.
- The terrain port samples textures and takes `fwidth` inside branches, as its GLSL does; derivatives are undefined
  at the branch edges on both.
- WebGPU only: 1–2 % of pixels differ by a few levels everywhere (PSNR 36–43 dB against 44–56 dB on webgl2n):
  different texture filtering and MSAA resolve. No structure in the difference image.

The default gate (`ssim.py`: ≥ min(0.995, noise − 0.002)) is made for the same renderer; the node backends are
reported against it, not gated by it.

### SF modules

| module | key(s) | state |
|---|---|---|
| landmarks.js | `sf-landmark-lights` (object port), `lm-rope`, `lm-far` | ported (8ebb162) |
| airports_lights.js | `apt-lights` | ported (748fe54); night check at KSFO 28R matches WebGL |
| city_material.js | `city_atlas_v1`, `city_atlas_far_v1` | ported (cf20cda); anisotropy hack WebGL-only |
| environment.js + -atmosphere (sky LUT, dome) | `sf-sky-lut`, `sf-sky` | ported (941607f); SunLight is three's stock DirectionalLight |
| fog (aerial perspective) | scene `fogNode` (`beforeOutput`) | ported (941607f) |
| environment-clouds / -fogbank | `sf-clouds-q<N>`, `sf-fogbank-d<N>-m<N>` | ported (941607f); cloud pattern offset, see below |
| terrain-horizon / terrain-material | `sf-horizon-1*`, `sf-terrain-5*-w<N>` | ported (9b145a3) |
| airports_ground | `apt-bias-<n>-*` (`node-depth.js`) | ported (8b5d49c) |
| environment-shadows | `EcoSunShadowNode` (`node/shadows.js`) | ported: one depth-only target per cascade (−128 MB on high), far cascade every second frame, 1-cascade mode |
| aircraft | uh60 rotor disc `uh60rotor-xz/-yz` | ported (c31c662); hashed rotor shadow ported as the source material's `maskShadowNode` (three's shadow pass ignores `customDepthMaterial`) |
| aircraft | `f16-canopy-glass`, `f16-flame`, `f22-plume` | ported: canopy re-weights three's `totalDiffuse` (no shader premultiply; the GLSL's back-face × 0.22 is dead code on WebGL: BackSide pass with a flipped front face, so not ported), flame / plume raw output. Forced afterburner / plume shots vs WebGL: F-16 0.9902 / 0.9939, F-22 0.9898 / 0.9938 (webgpu / webgl2n) |

Shadow economy on the node path (`src/world-sf/node/shadows.js`). three's `SunShadowNode` renders both cascades into
one 2×1 atlas that has an RGBA8 colour texture nobody reads (128 MB for the atlas at 4096² per cascade) and clears the whole atlas
before each pass (a WebGPU clear is a load op over the attachment, no scissor), so a cascade cannot be kept between
frames. `EcoSunShadowNode` (installed as `sun.shadow.shadowNode`) gives each cascade its own depth-only render target
(`count: 0`) and maps the atlas matrix onto it (`u = 2·u_atlas − i`), so three's cascade fitting, texel snapping and
insets are unchanged. On 2-cascade presets the far cascade is drawn every second frame while the map updates every
frame (paced refreshes draw both), as on WebGL. `?shadowfar=1` / `?shadowcolor=1` as on WebGL. Measured at SFO, high:
`info.memory.texturesSize` −128 MB; a moving frame draws near 117 + far 122 (WebGPU; webgl2n 103 + 108), the next one
near only. Live quality switch (4096 ↔ 2048, single cascade, shadows off → on) resizes / rebuilds both targets.

Port notes (from the review of these commits): a port's `positionNode` does not reach the shadow pass (three builds
the shadow material from the source material), the same as WebGL, where the depth material ignores the patch.
Instanced ropes are widened in post-instance space on the node path (pre-instance in the GLSL): not pixel-identical.
`material.clone()` of an `lm-rope` / `lm-far` material would copy `userData.uniforms` by value (frozen uniform).

SF / İstanbul refshots after the ports (c4a0cb9..165ff41), `gpu.html` (WebGPU) and `gpu.html?renderer=webgl2n`
against the default WebGL reference `.cache/perf-ref-0187` (SSIM / worst-tile SSIM; the default gate's noise floor is
≥ 0.995). Default WebGL path re-checked after the series: PASS (free-ggb 0.9951, sfo-ground 0.9984). Captures:
`.cache/perf-4c/ssim-{wg,wl}`; console clean (no `__errors` in any capture).

| shot | webgpu | webgl2n |
|---|---|---|
| desktop-aircraft-close | 0.9879 / 0.800 | 0.9902 / 0.800 |
| desktop-cockpit | 0.9861 / 0.925 | 0.9884 / 0.930 |
| desktop-free-downtown | 0.9748 / 0.679 | 0.9839 / 0.712 |
| desktop-free-ggb | 0.9880 / 0.826 | 0.9914 / 0.827 |
| desktop-free-sfo | 0.9866 / 0.813 | 0.9904 / 0.874 |
| desktop-ist-bogaz | 0.9894 / 0.906 | 0.9939 / 0.964 |
| desktop-ist-free-15temmuz | 0.9937 / 0.938 | 0.9969 / 0.952 |
| desktop-ist-free-ltfm | 0.9613 / 0.728 | 0.9802 / 0.845 |
| desktop-ist-free-sultanahmet | 0.9869 / 0.914 | 0.9942 / 0.978 |
| desktop-ist-ltfm-ground | 0.8490 / 0.196 | 0.8536 / 0.196 |
| desktop-sfo-ground | 0.9872 / 0.859 | 0.9911 / 0.865 |
| phone-aircraft-close | 0.9898 / 0.864 | 0.9898 / 0.864 |
| phone-cockpit | 0.9916 / 0.965 | 0.9920 / 0.965 |
| phone-free-downtown | 0.9910 / 0.872 | 0.9896 / 0.874 |
| phone-free-ggb | 0.9898 / 0.903 | 0.9898 / 0.903 |
| phone-free-sfo | 0.9752 / 0.832 | 0.9959 / 0.983 |
| phone-ist-bogaz | 0.9706 / 0.548 | 0.8885 / 0.251 |
| phone-ist-free-15temmuz | 0.9496 / 0.733 | 0.9292 / 0.565 |
| phone-ist-free-ltfm | 0.9981 / 0.992 | 0.9982 / 0.992 |
| phone-ist-free-sultanahmet | 0.9862 / 0.905 | 0.9864 / 0.936 |
| phone-ist-ltfm-ground | 0.8281 / 0.257 | 0.8282 / 0.257 |
| phone-sfo-ground | 0.9966 / 0.963 | 0.9967 / 0.932 |
| tablet-aircraft-close | 0.9914 / 0.890 | 0.9922 / 0.890 |
| tablet-cockpit | 0.9914 / 0.963 | 0.9921 / 0.963 |
| tablet-free-downtown | 0.9889 / 0.753 | 0.9920 / 0.759 |
| tablet-free-ggb | 0.9982 / 0.974 | 0.9986 / 0.974 |
| tablet-free-sfo | 0.9917 / 0.861 | 0.9933 / 0.881 |
| tablet-ist-bogaz | 0.9962 / 0.966 | 0.9946 / 0.960 |
| tablet-ist-free-15temmuz | 0.9965 / 0.958 | 0.9979 / 0.986 |
| tablet-ist-free-ltfm | 0.9726 / 0.832 | 0.9819 / 0.863 |
| tablet-ist-free-sultanahmet | 0.9952 / 0.974 | 0.9978 / 0.991 |
| tablet-ist-ltfm-ground | 0.8704 / 0.269 | 0.8720 / 0.269 |
| tablet-sfo-ground | 0.9933 / 0.886 | 0.9944 / 0.888 |

What is left:

- `ist-ltfm-ground` (0.83–0.87, all classes, both backends) and the other low worst tiles: the high cloud layer. Its
  pattern differs from WebGL in some captures. The same pose matches in another capture run (desktop-free-ggb 0.873
  in a 2-pose run, 0.988 in the full run), and the port matches the GLSL term for term (Fable review). So the likely
  cause is the cloud `uTime` / state at capture, not the material. Next step: pin `uTime` on both paths, then output
  `fract(vWorld.xz / 5000)` on both to separate time from world position.
- Phone `ist-bogaz` / `ist-free-15temmuz` on webgl2n: the Bosphorus water (wave phase), no structural difference.
- `?depth=log` on WebGPU (desktop): free-ggb 0.8734 / 0.287 (the cloud case above), sfo-ground 0.9913 / 0.866. Same
  as reversed-Z: the biased ground layers hold in log depth.
- Not ported yet: environment-shadows economy (both cascades every frame on the node path), the f16 canopy patch,
  the f16 / f22 ShaderMaterials (flame, plume: flat fallback, one console info line), the uh60 hashed rotor shadow.

### Baseline perf (before the SF ports) and open questions

Baseline A/A×2 on 8b9a873 (GO window 1; GPU busy 0 % before every run except ada-gl-2 33 % and ada-wl-2 44 %;
Blender jobs from another project ran during the window, so CPU numbers are flagged). Raw: `.cache/perf-4c/base/`.
Ada (runway): WebGL GPU 3.6–3.8 ms, webgl2n 3.5–4.2, WebGPU 5.0–5.3. SF desktop downtown-300: render ms WebGL
2.25–2.61, WebGPU 3.47, webgl2n 3.45–3.63 at equal draws (376 / 377). SF numbers then were partial (sky and
terrain unported). The post-port numbers need the next measurement window.

Open questions (to measure in that window):

- (a) WebGPU draws ×4 on sfo-ground (1217 vs 340) and cockpit (1158 vs 281). Probable cause: the environment-shadows
  economy is inert on the node path, so three's shadow node renders both cascades every frame (shadow casters count
  as draws). Check by counting draws with `shadows=0`.
- (b) Node-path JS heap ~2× (desktop 620–650 vs 330 MB). Answered: CPU copies of uploaded attributes. Heap snapshot
  diff at desktop downtown-300 (WebGL 297 MB used / WebGPU 581 MB): +220 MB is ArrayBuffer data, 187 MB of it the city
  tiles' vertex / index arrays. city.js frees them from `BufferAttribute.onUpload`, which three r187's node backends
  never call; and the tile's warm-up draw (position-only override material) uploads only the attributes that material
  reads, so the tile's shared buffer stayed until its last part went up. Fixed in `core/node-backend.js` (the callback
  after the first upload and after three's memory accounting; `renderer.uploadGeometry()` at tile placement):
  WebGPU 380 MB, webgl2n 362–388 MB (two runs; GC forced before each reading). The remaining +85 MB is the node system itself (`NodeData` 21 MB in 225k objects, node graphs, WGSL source strings, uniform
  buffers): per material variant, not per tile.
- (c) Ada WebGPU GPU ms +25–35 % while webgl2n is even. webgl2n shares the per-material output transform and
  reversed-Z, so those are unlikely. Remaining suspects: MSAA resolve on the canvas texture, the canvas format and
  present path, texture filtering. Test with `antialias` off on both and with the canvas format.
- (d) Node CPU +30–45 % at equal draws: per-render-object bookkeeping in `renderer.render` (render lists, uniform
  group updates, bind groups). Render bundles (`BundleGroup`, seam `backend.bundleStatic`) would record the static
  city / airport / landmark draws once. Profile before estimating the gain.

## Out of scope: render bundles, meshlets

Static geometry (city batches, landmark LODs, airport ground) could be recorded once into WebGPU render bundles
(three's `BundleGroup`) or split into meshlets for GPU culling. Not part of 4b. The seam is
`backend.bundleStatic(group)` on the node backend: it returns the group unchanged today; a module that adopts it
adds what comes back. `?bundles=1` on a node page is the experimental switch: in this build it only logs that
bundles are a stub.
