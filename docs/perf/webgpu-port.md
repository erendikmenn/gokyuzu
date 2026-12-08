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
  geometry), not when a value inside `uniforms` / `userData.uniforms` changes: a parked pose froze every per-frame
  uniform of an object that does not move (the cloud layer's `uTime`: the "cloud time state" SSIM outliers). Each
  port therefore declares a refresh policy (see "Refresh" below).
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

### Refresh (per-draw binding updates)

Per draw, `Renderer._renderObjectDirect` asks the material observer (`NodeMaterialObserver.needsRefresh`, through
`renderer._nodes.needsRefresh`) how much to update: FULL (update-before nodes, geometry, every binding group: the
object-group uniforms are re-read and uploaded), SHARED (render-group uniforms only; three gives it to the first draw
of each material key per render) or NONE. FULL is where the node path's extra CPU went: in phase 4b 97 % of the
main-pass draws at downtown-300 took it every frame, because

- `EcoSunShadowNode` (copied from three's `SunShadowNode` addon) set `observer.hasNode` on every shadow-receiving
  material, for its resized atlas bindings: every lit draw, ported or not;
- every ported material forced it too (`refreshEveryFrame`), for its per-frame uniforms.

Now (`src/core/node-backend.js` installRefreshPolicy, `src/core/node-ports.js`):

- Shadows: the sun shadow uniforms are render-group ones (SHARED). A recreated, resized or reset cascade target bumps a
  bindings epoch (`invalidateBindings()`: target creation and resize, `_reset`, the economy's `reset()` /
  `setCascades()`, i.e. before the frame on a live quality switch); every draw takes one FULL refresh afterwards.
- Ports: `registerPort(test, factory, label, { refresh, shared })`, per material key, never per instance.
  - `'frame'` (default, a new port's safe choice): FULL every frame. Sky LUT / dome, clouds, fog bank, airport
    lights, F-16 flame, F-22 plume, UH-60 rotor (reads a holder outside the material), Ada sky / water / clouds.
  - `'observe'`: three's own tracking plus a snapshot of the source material's `uniforms` / `userData.uniforms` taken
    once per material per render (`watchVersion`: values, vectors / colours by copy, textures by identity, version and
    dispose count, replaced holders); a draw whose material changed since its last FULL refresh takes one. City atlas
    (night windows, normal scale), airport ground, landmark ropes / far LODs, F-16 canopy, SF terrain and horizon
    ring, Ada runway / terrain.
  - `shared`: uniforms every material of a key holds as one object and that change while the draws stand still are
    read with `.setGroup(renderGroup)` (SHARED, once per render) and left out of the snapshot: terrain `uTime` (water),
    `uSunVisOn`. A material of the key holding its own object is reported once on the console.
- Limits: an in-place edit of a typed array or plain object inside a uniform is not seen (identity compare); a render
  target's texture disposes through its target (not counted). A texture a factory baked into the graph
  (`texture(m.uniforms.x.value)`) re-binds on a version bump, but a replaced texture object stays baked (as before).
- Dynamic instancing (`installInstancingRule`): three gives an `InstancedMesh` with a `DynamicDrawUsage` instance
  buffer (city trees, street cars, mission markers) FULL on every draw, and `Attributes.update` re-uploads such a buffer
  on every FULL whatever its version: the trees' whole instance buffers, once per pass, every frame. That rule is off
  on the node path (kept for `object.static === true`, where three skips `equals()`): `equals()` already compares
  `instanceMatrix` / `instanceColor` by identity and version, so a draw takes FULL, and the buffer its upload, in the
  frames the module flagged or replaced it, as WebGLRenderer uploads on a version change only. Each render object
  (main and shadow pass) keeps its own stored version, so a draw that was culled or hidden in the frame of a change
  catches up when it is next drawn. Not covered: a static render bundle with a dynamic instanced mesh in it would go
  stale (none today). The street cars still change every frame near the landmarks (FULL while moving); a vehicle type
  with no car drawn no longer flags its buffer (`landmarks_traffic.js`).
- Remaining FULL draws (downtown-300, about 9 of 402 per frame): street cars (4, moving), the 'frame' ports in view
  (sky dome, clouds, fog bank, F-16 flame: 1 each; per-frame uniforms, left as they are: about 10 µs per frame, and each
  would need its own correctness proof), the landmark-lights object port (1, a node material), tree rebuilds (0.1-0.2);
  in the shadow pass three's override node material (tallied as 'ShadowMaterial', hasNode).
- `?refreshstats=1` (development): `window.__nodeRefresh.read()` counts FULL / SHARED / NONE per material key and
  cause (hasNode by nodes / port / late, skinned, dynamic instancing (static objects only), first use, instances (an
  instanced mesh's buffers replaced or updated), epoch, watch, velocity, other observed change), main pass vs render
  targets; `tools/perf/matrix.mjs` and `node-bench.mjs` record it per pose. It sits on the per-draw
  path: do not compare timings of such a run.

Measured (2026-12-08, Apple Silicon, A = 354b6d6, B = this change; interleaved ABABA / BABAB sequences, one server
root switched per run, GPU busy 0-5 % before every run, 8 s windows, settled draws; Codex jobs ran in the first
~30 min, `top` per run). Render cells: mean A (A/A spread) / mean B per sequence, ';' between two sequences of one
phase; gains B - A from unrounded means, in order early, late-1, late-2 (desktop) and early ABABA, early BABAB,
late-1, late-2 (phone):

| | base | now |
|---|---|---|
| FULL share of main-pass draws, downtown-300 WebGPU / webgl2n | 0.973 / 0.973 | 0.125 / 0.125 |
| same, ggb-low / phone preset / Ada | | 0.108 / 0.111 / 0.128 |
| after the dynamic-instancing change (`491a679`), downtown-300 WebGPU / webgl2n | | 0.024 / 0.024 |
| same, ggb-low WebGPU / bay-3000 WebGPU | | 0.026 / 0.018 |

| render ms per drawn frame | early (10:14-10:27) | late (10:43-10:59) | gain |
|---|---|---|---|
| desktop-high downtown-300, A / B | 4.01 (spread 0.16) / 3.33 | 4.07, 4.09 / 3.34, 3.36 | -0.68 / -0.73 / -0.72 |
| desktop-high ggb-low | 4.61 (0.15) / 3.81 | 4.68, 4.62 / 3.83, 3.87 | -0.80 / -0.85 / -0.75 |
| phone-cpu4 downtown-300 | 3.69 / 4.38; 3.61 / 3.77 | 5.63 (1.08) / 5.28; 5.21 / 4.66 | +0.69 / +0.16 / -0.35 / -0.55 |
| phone-cpu4 ggb-low | 4.83 / 4.47; 4.81 / 4.67 | 6.36 (0.87) / 6.09; 6.26 / 5.94 | -0.37 / -0.14 / -0.27 / -0.31 |

- Desktop: -0.7 ms (downtown-300) and -0.8 ms (ggb-low) of `renderer.render`, about 17 %, in every sequence and
  both orders; no A and B run overlap. GPU ms within spread (A 4.73-5.05, B 4.82-5.21), draws equal, heap noisy
  without a trend.
- Phone (throttle measured 3.67-4.2x in every run): no regression shown, no gain proven. ggb-low favours the branch
  in all four sequences (~0.3 ms); downtown-300 changes sign. The early downtown B runs were slow in every subsystem
  (world 14-16 vs 10 ms/s, which the change does not touch), inside the Codex phase. The absolute phone level moved
  from ~3.6-4.8 to ~4.5-6.5 ms between phases for A and B alike, with the same measured throttle (unexplained).
  Expected gain is small there: shadows are off, so ~50 fewer FULL draws per frame (desktop ~340, ~2 us each).
- Pixels: refshots default 33/33; node path within 0.001 of the previous per-shot SSIM (webgl2n tablet-ist-bogaz
  0.9956-0.9972 on base and branch alike). Pinned-time shots branch vs base: SSIM 1.0. Console sweep clean.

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

Every module of Ada and SF / İstanbul is ported (no flat-fallback console line on any of 5 aircraft × 2 maps ×
3 renderers; 29 of 30 combinations without any console output, one transient ANGLE warning burst, see "Console").
Phase 4b state at e888dbf; final measurements and the answers to the open questions below.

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

SF / İstanbul refshots, final (e888dbf, GO window 2), `gpu.html` (WebGPU) and `gpu.html?renderer=webgl2n` against
the default WebGL reference `.cache/perf-ref-0187` (SSIM / worst-tile SSIM; the default gate's noise floor is
≥ 0.995). "before" = the first full capture after the SF ports (c4a0cb9..165ff41, WebGPU). Default WebGL path in the
same window: 32/33 PASS, the one FAIL (desktop-free-sfo 0.9975 / 0.940) PASS on recapture (0.9984 / 0.964, its noise
floor): 33/33. GPU busy before the captures: default 0 %, WebGPU 29 %, webgl2n 0 %. Captures: `.cache/perf-4e/ref-*`
(heatmaps `ref-*-heat`); every shot settled, no console errors (`__errors`) in any capture.

| shot | webgpu before | webgpu | webgl2n |
|---|---|---|---|
| desktop-aircraft-close | 0.9879 / 0.800 | 0.9951 / 0.956 | 0.9974 / 0.957 |
| desktop-cockpit | 0.9861 / 0.925 | 0.9912 / 0.926 | 0.9939 / 0.931 |
| desktop-free-downtown | 0.9748 / 0.679 | 0.9784 / 0.831 | 0.9874 / 0.882 |
| desktop-free-ggb | 0.9880 / 0.826 | 0.9886 / 0.826 | 0.9902 / 0.827 |
| desktop-free-sfo | 0.9866 / 0.813 | 0.9876 / 0.820 | 0.9914 / 0.875 |
| desktop-ist-bogaz | 0.9894 / 0.906 | 0.9914 / 0.907 | 0.9962 / 0.965 |
| desktop-ist-free-15temmuz | 0.9937 / 0.938 | 0.9942 / 0.938 | 0.9976 / 0.952 |
| desktop-ist-free-ltfm | 0.9613 / 0.728 | 0.9618 / 0.728 | 0.9808 / 0.845 |
| desktop-ist-free-sultanahmet | 0.9869 / 0.914 | 0.9873 / 0.914 | 0.9946 / 0.978 |
| desktop-ist-ltfm-ground | 0.8490 / 0.196 | 0.9900 / 0.924 | 0.9945 / 0.934 |
| desktop-sfo-ground | 0.9872 / 0.859 | 0.9892 / 0.908 | 0.9929 / 0.918 |
| phone-aircraft-close | 0.9898 / 0.864 | 0.9990 / 0.998 | 0.9990 / 0.998 |
| phone-cockpit | 0.9916 / 0.965 | 0.9981 / 0.982 | 0.9969 / 0.958 |
| phone-free-downtown | 0.9910 / 0.872 | 0.9974 / 0.930 | 0.9977 / 0.930 |
| phone-free-ggb | 0.9898 / 0.903 | 0.9993 / 0.995 | 0.9993 / 0.995 |
| phone-free-sfo | 0.9752 / 0.832 | 0.9991 / 0.989 | 0.9993 / 0.996 |
| phone-ist-bogaz | 0.9706 / 0.548 | 0.9985 / 0.948 | 0.9995 / 0.998 |
| phone-ist-free-15temmuz | 0.9496 / 0.733 | 0.9994 / 0.994 | 0.9997 / 0.997 |
| phone-ist-free-ltfm | 0.9981 / 0.992 | 0.9986 / 0.992 | 0.9988 / 0.992 |
| phone-ist-free-sultanahmet | 0.9862 / 0.905 | 0.9995 / 0.997 | 0.9996 / 0.998 |
| phone-ist-ltfm-ground | 0.8281 / 0.257 | 0.9987 / 0.994 | 0.9989 / 0.994 |
| phone-sfo-ground | 0.9966 / 0.963 | 0.9991 / 0.995 | 0.9989 / 0.962 |
| tablet-aircraft-close | 0.9914 / 0.890 | 0.9968 / 0.966 | 0.9976 / 0.969 |
| tablet-cockpit | 0.9914 / 0.963 | 0.9949 / 0.966 | 0.9957 / 0.973 |
| tablet-free-downtown | 0.9889 / 0.753 | 0.9920 / 0.942 | 0.9951 / 0.959 |
| tablet-free-ggb | 0.9982 / 0.974 | 0.9980 / 0.968 | 0.9990 / 0.974 |
| tablet-free-sfo | 0.9917 / 0.861 | 0.9925 / 0.864 | 0.9940 / 0.884 |
| tablet-ist-bogaz | 0.9962 / 0.966 | 0.9965 / 0.969 | 0.9983 / 0.977 |
| tablet-ist-free-15temmuz | 0.9965 / 0.958 | 0.9966 / 0.958 | 0.9987 / 0.980 |
| tablet-ist-free-ltfm | 0.9726 / 0.832 | 0.9732 / 0.832 | 0.9824 / 0.863 |
| tablet-ist-free-sultanahmet | 0.9952 / 0.974 | 0.9955 / 0.974 | 0.9978 / 0.991 |
| tablet-ist-ltfm-ground | 0.8704 / 0.269 | 0.9947 / 0.947 | 0.9962 / 0.950 |
| tablet-sfo-ground | 0.9933 / 0.886 | 0.9959 / 0.959 | 0.9971 / 0.969 |

What changed since "before": the cloud time-state outliers are gone (ported materials refresh their per-frame
uniforms on static objects: `ist-ltfm-ground` 0.83–0.87 → 0.990–0.999; see the material observer note above),
the aircraft materials are ported (aircraft-close 0.9879 → 0.9951), and the shadow economy is in. What is left:

- `ist-free-ltfm` (WebGPU 0.9618 desktop / 0.9732 tablet, webgl2n 0.98): the LTFM taxiway shoulders. On the node
  path the light shoulder band between pavement and grass is visible along every taxiway; in the WebGL reference it
  is mostly covered (dark pavement up to the grass). Same on both node backends, so a layering difference between
  the shoulder (bias layer 1), the taxiway (layer 2) and the terrain, not a WGSL issue. Not investigated further.
- `free-downtown` desktop (WebGPU 0.9784, webgl2n 0.9874) and the WebGPU-only 1–2 % everywhere: texture filtering /
  MSAA resolve differences (as on Ada), most visible in the dense facades.
- Phone `ist-bogaz` / `ist-free-15temmuz`: the Bosphorus wave phase, now 0.998–0.9997.
- `?depth=log` on WebGPU (desktop), measured before the observer fix: sfo-ground 0.9913 / 0.866; the biased ground
  layers hold in log depth.

### Console

5 aircraft (F-16C, F-22A, A320neo, 737-800, UH-60M) × SF / İstanbul × default / WebGPU / webgl2n, ground and cockpit
pose each: 29 of 30 combinations without any console error or warning. The 30th (SF, F-22A, webgl2n) logged 12×
`GL_INVALID_VALUE: glGetProgramiv: Program object expected` once; the same combination was clean in 3 reruns. Traced
(getError after every `getProgramParameter`): three's WebGL2-backend `checkStatus` poll of `COMPLETION_STATUS_KHR`
during the start's parallel-link burst, on a program that is valid at the WebGL level and never deleted, i.e. below
three (ANGLE / Metal). Harmless (the poll gets null and retries the next frame), not fixed.

### Measurements (phase 4b final)

GO window 2 on e888dbf (2026-12-07 20:40–21:28), headless Chromium, Apple Silicon (ANGLE Metal / Dawn Metal), server
`:5179`. Raw: `.cache/perf-4d/perf/` (`busy.log`, `ada-*.json`, `json/fin-*.json`). GPU busy (ioreg "Device
Utilization %") right before each run: 0 % except ada-wl-aa0 44 %, ada-wg-sh0 23 %, sf-gl-1 31 %, sf-gl-2 11 % (the
sample lags: most likely the previous run's tail; treat those runs as suspect), and before the uncapped Ada runs
0 % (the first) then 65–100 % (the previous uncapped run saturating the GPU). Open during the window: the Claude desktop app (~130 % CPU), a GUI
Blender (~1 % CPU), Safari: CPU numbers carry that load. Timer scopes differ: WebGL / webgl2n = one
`EXT_disjoint_timer_query` around the main `renderer.render` (its shadow pass included); WebGPU = three's timestamp
queries summed over every render pass of the frame. Cross-backend GPU ms are indicative only.

Ada (`tools/perf/node-bench.mjs`, 1920×1080, A/A ×2, GPU ms median runway / fields):

| run | WebGL | WebGPU | webgl2n |
|---|---|---|---|
| 60 fps, GPU ms | 3.88 / 3.77, 3.65 / 4.20 | 5.12 / 5.18, 5.00 / 4.94 | 5.13 / 4.98, 5.17 / 4.92 |
| 60 fps, CPU ms (rAF), runway | 0.82–0.85 | 1.11–1.13 | 1.06–1.08 |
| antialias off (temporary flag), GPU ms | 3.61 / 3.35 | 4.89 / 4.77 | 3.42 / 3.16 |
| shadows off (temporary flag), GPU ms | 3.69 / 3.92 | 4.76 / 4.31 | 3.81 / 3.62 |
| uncapped (`--uncapped`), fps | 420.7 / 458.7, 420.2 / 460.0 | 479.5 / 549.3, 478.8 / 549.7 | 405.3 / 445.3, 401.5 / 426.3 |
| uncapped, antialias off, fps | 437.5 / 465.8 | 487.5 / 551.5 | 414.8 / 445.2 |

SF / İstanbul (`tools/perf/matrix.mjs --settle-draws 1000`, F-16C, A/A ×2; ranges = the two rounds; per drawn frame;
"render" = `renderer.render` CPU). phone-cpu4: round 2's phone CPU numbers are close to the desktop ones (all three
backends; round 1 / round 2 = 2.1–2.5×, not 4×), so the CDP 4× throttle is unverified in both rounds; phone CPU is
quoted from round 1 (the lower bound of each range is round 2). Phone GPU numbers are this Mac's GPU at the phone
viewport, not a phone GPU.

#### desktop-high

| map / pose | CPU ms/drawn gl · wg · wl | render ms gl · wg · wl | GPU ms/drawn gl · wg · wl | draws gl · wg · wl | heap MB gl · wg · wl | GPU busy before run (r1,r2) gl · wg · wl |
|---|---|---|---|---|---|---|
| sf bay-3000ft | 2.67–2.79 · 3.85–4.42 · 4.23–4.62 | 2.21–2.27 · 3.42–3.87 · 3.81–4.1 | 4.17–4.2 · 3.92–4.75 · 4.06–4.15 | 327 · 335 · 327 | 405–419 · 490–502 · 461–468 | 31,11 · 0,0 · 0,0 |
| sf cockpit | 2.77–5.47 · 4.32–5.85 · 4.56–5.81 | 2.19–4.3 · 3.72–5.07 · 3.97–5.16 | 9.25–9.29 · 3.97–4.48 · 5.74–5.9 | 281 · 296 · 281 | 403–418 · 409–513 · 400–490 | 31,11 · 0,0 · 0,0 |
| sf downtown-300 | 3.24–3.41 · 4.66–4.89 · 5.39–5.73 | 2.57–2.77 · 4.04–4.17 · 4.81–4.98 | 5.19–5.33 · 5.08–5.11 · 4.91–5.18 | 376 · 376 · 376 | 329–346 · 380–393 · 385–387 | 31,11 · 0,0 · 0,0 |
| sf ggb-low | 3.48–3.71 · 5.11–5.52 · 5.83–6.17 | 2.93–3.18 · 4.63–4.94 · 5.37–5.6 | 5.38–5.4 · 4.88–4.92 · 5–5.13 | 477 · 477 · 477 | 384–404 · 460–467 · 448–466 | 31,11 · 0,0 · 0,0 |
| sf sfo-ground | 2.96–4.35 · 4.63–5.41 · 4.96–5.96 | 2.31–3.46 · 3.96–4.75 · 4.31–5.32 | 4.33–4.49 · 3.6–3.64 · 4.05–4.29 | 340 · 355 · 340 | 390–403 · 468–470 · 454–468 | 31,11 · 0,0 · 0,0 |
| ist ist-bagcilar | 2.2–2.35 · 3.63–4.51 · 3.55–3.81 | 1.68–1.84 · 3.09–3.84 · 3.12–3.3 | 4.14–4.22 · 3.04–4.65 · 3.45–3.48 | 278 · 277 · 277 | 242–255 · 297–317 · 291–373 | 0,0 · 0,0 · 0,0 |
| ist ist-bogaz | 1.97–2.56 · 3.35–3.83 · 3.73–4.01 | 1.56–2.07 · 2.91–3.38 · 3.3–3.62 | 4.09–4.9 · 3.65–3.7 · 3.92–4.09 | 235 · 234 · 234 | 249–250 · 288–300 · 341–343 | 0,0 · 0,0 · 0,0 |
| ist ist-cockpit | 2.2–5.29 · 3.57–5.44 · 3.56–5.39 | 1.64–3.92 · 2.96–4.53 · 3–4.53 | 8.08–8.49 · 4.37–4.47 · 5.45–5.49 | 151 · 166 · 151 | 243–255 · 295–296 · 287–347 | 0,0 · 0,0 · 0,0 |
| ist ist-levent | 2.05–2.62 · 3.31–3.93 · 3.66–4 | 1.6–2.07 · 2.83–3.39 · 3.2–3.57 | 4.18–4.97 · 3.51–3.66 · 3.84–4.09 | 231 · 230 · 230 | 227–238 · 285–323 · 312–315 | 0,0 · 0,0 · 0,0 |
| ist ist-ltfm-ground | 2.26–3.89 · 3.4–4.9 · 3.78–4.66 | 1.67–2.91 · 2.79–4.13 · 3.17–4.03 | 3.96–4.24 · 3.64–3.79 · 3.73–3.87 | 216 · 231 · 216 | 248–250 · 278–290 · 275–336 | 0,0 · 0,0 · 0,0 |
| ist ist-peninsula | 2.28–2.79 · 3.79–3.93 · 4.25–4.26 | 1.76–2.22 · 3.21–3.38 · 3.72–3.76 | 3.97–5.04 · 4.27–4.31 · 4.64–4.71 | 296 · 295 · 295 | 257–316 · 284–285 · 269–273 | 0,0 · 0,0 · 0,0 |

#### phone-cpu4

| map / pose | CPU ms/drawn gl · wg · wl | render ms gl · wg · wl | GPU ms/drawn gl · wg · wl | draws gl · wg · wl | heap MB gl · wg · wl | GPU busy before run (r1,r2) gl · wg · wl |
|---|---|---|---|---|---|---|
| sf bay-3000ft | 3.41–7.96 · 5.12–9.98 · 5.11–9.95 | 2.96–6.32 · 4.48–8.3 · 4.57–8.27 | 2.21–2.22 · 1.36–1.37 · 1.53–1.54 | 218–219 · 218–219 · 218–219 | 242–287 · 229–298 · 240–319 | 31,11 · 0,0 · 0,0 |
| sf cockpit | 4.52–8.53 · 6.37–11.18 · 6.25–10.83 | 3.39–6.27 · 5.12–8.7 · 5.03–8.41 | 6.59–7.23 · 1.71–1.72 · 4.76–4.95 | 160 · 175 · 160 | 241–285 · 238–307 · 252–307 | 31,11 · 0,0 · 0,0 |
| sf downtown-300 | 3.44–7.49 · 4.74–9.35 · 4.98–9.18 | 2.71–5.51 · 3.79–7.12 · 4.06–7.17 | 2.95–2.98 · 1.46 · 1.94–1.96 | 210–211 · 210–211 · 210–211 | 240 · 258–266 · 242–251 | 31,11 · 0,0 · 0,0 |
| sf ggb-low | 3.56–7.95 · 5.15–10.58 · 5.52–10.31 | 2.98–6.13 · 4.46–8.64 · 4.78–8.5 | 2.56 · 1.45–1.46 · 1.85 | 227–228 · 227–228 · 227–228 | 222–276 · 227–281 · 269–289 | 31,11 · 0,0 · 0,0 |
| sf sfo-ground | 3.64–7.94 · 4.93–9.78 · 5.38–9.58 | 3.05–6.15 · 4.3–8.09 · 4.69–7.89 | 2.72 · 1.65 · 3.91–3.95 | 207 · 222 · 207 | 225–280 · 229–286 · 280–285 | 31,11 · 0,0 · 0,0 |
| ist ist-bagcilar | 2.32–5.81 · 3.24–7.13 · 3.56–7.43 | 1.77–4.01 · 2.58–5.29 · 2.88–5.65 | 2.67 · 1.07 · 1.49–1.5 | 160 · 160 · 160 | 170–199 · 179 · 185–192 | 0,0 · 0,0 · 0,0 |
| ist ist-bogaz | 2.2–5.89 · 2.93–7.36 · 3.38–7.31 | 1.82–4.28 · 2.48–5.66 · 2.88–5.77 | 1.94–1.95 · 1.05 · 1.3–1.31 | 152 · 152 · 152 | 160–188 · 164–175 · 171–172 | 0,0 · 0,0 · 0,0 |
| ist ist-cockpit | 3.08–6.5 · 3.83–7.07 · 4.3–7.48 | 2.05–4.29 · 2.78–4.96 · 3.17–5.37 | 5.38 · 1.8 · 4.89–4.96 | 74 · 89 · 74 | 168–202 · 177–199 · 183–202 | 0,0 · 0,0 · 0,0 |
| ist ist-levent | 2.29–5.77 · 3.2–7.14 · 3.62–7.02 | 1.8–4.11 · 2.62–5.41 · 2.94–5.44 | 2.29–2.31 · 1.11 · 1.48–1.49 | 148 · 148 · 148 | 173–177 · 167–171 · 164–167 | 0,0 · 0,0 · 0,0 |
| ist ist-ltfm-ground | 2.4–5.75 · 2.84–6.32 · 3.62–6.89 | 2–4.24 · 2.45–4.84 · 3.07–5.39 | 2.4–2.41 · 1.7 · 3.13–3.14 | 143 · 158 · 143 | 157–185 · 170–171 · 177–182 | 0,0 · 0,0 · 0,0 |
| ist ist-peninsula | 2.72–6.1 · 3.46–7.35 · 3.73–7.32 | 2.23–4.53 · 2.86–5.62 · 3.13–5.72 | 2.04–2.07 · 0.91 · 1.33–1.36 | 166 · 166 · 166 | 158–159 · 146–154 · 143–175 | 0,0 · 0,0 · 0,0 |

Reading (Fable's interpretation of these numbers, followed):

- CPU: the node path costs more everywhere. WebGPU +1.3–1.8 ms per frame on desktop SF / İstanbul (+40–65 %),
  webgl2n slightly more; phone class (round 1, throttle unverified) WebGPU +1.9 ms (7.5 → 9.35 at downtown-300). This is three's per-object
  work in `renderer.render`, not the backend (see (d)).
- GPU: WebGPU equal to WebGL within the round-to-round spread on the SF / İstanbul flight poses (ranges overlap on
  bay-3000ft, ist-bagcilar, ist-peninsula; the WebGL SF rounds started at 31 / 11 % GPU busy), lower on the parked
  ground poses and about half in the cockpit views (4.0–4.5 vs 8.1–9.3 ms; large enough to be real, cause not
  investigated). Ada uncapped: WebGPU 14–20 % more frames than WebGL.
  webgl2n is about even with WebGL in SF / İstanbul and 3–7 % slower on Ada uncapped.
- Heap: node path +40–90 MB over WebGL (after the fix in (b)).

Answers to the open questions of the baseline window:

- (a) WebGPU draws ×4 on sfo-ground / cockpit (1217 vs 340): not the shadows (the economy already paced them). The
  airport props' `BatchedMesh`: WebGPU has no multi-draw, three issues one `drawIndexed` per merged draw (877 at
  KSFO). Fixed (d4460ed): WebGPU takes the props' `InstancedBatch` path; draws now 355 vs 340 (sfo-ground), 296 vs
  281 (cockpit). The environment-shadows economy is ported too (1091f19, −128 MB).
- (b) JS heap ~2× (620–650 vs 330 MB in the baseline window): CPU copies of uploaded attributes. Heap snapshot diff
  at desktop downtown-300 (forced GC: WebGL 297 / WebGPU 581 MB): +220 MB ArrayBuffer data, 187 MB of it the city
  tiles' vertex / index arrays (three r187's node backends never call `onUpload`, and the warm-up draw uploaded only
  what its override material reads; see "Seams"). Fixed (e888dbf): 380 MB WebGPU, 362–388 MB webgl2n after a forced
  GC; matrix downtown-300 WebGPU 380–393 vs WebGL 329–346 MB. The remaining +85 MB is the node system (`NodeData`
  21 MB in 225k objects, node graphs, WGSL strings, uniform buffers), per material variant, not per tile.
- (c) Ada WebGPU GPU ms +30 % at 60 fps: a timer / clock artefact, not more GPU work. The gap repeats (A/A within
  ±0.25 ms),
  but uncapped WebGPU draws 14–20 % more frames than WebGL, and the WebGL timer itself reads 2.8 ms uncapped against
  3.65–3.88 ms at 60 fps: at a light 60 fps load the GPU clocks down and every timer reads high, and the WebGPU sum
  counts each pass with its own load / store and MSAA resolve. Antialias off changes WebGPU little (5.1 → 4.9 ms).
  Use uncapped fps for cross-backend GPU comparisons and capped ms within one backend only. The webgl2n reading on Ada
  (3.5–4.2 ms in the baseline window on 8b9a873, 5.1 now) is not explained by a code change (none found in Ada or
  the backend); its antialias-off and shadows-off runs both land back at 3.2–3.8, which looks bimodal (power state)
  rather than additive, and one of them started at 44 % GPU busy. The 5.1 ms webgl2n runs also resolved a timer
  query every frame (359–360 samples in 6 s) where the 3.2–3.8 ms runs and WebGL resolved every second one
  (184–189), another sign of a different GPU state. Uncapped, webgl2n is 3–7 % below WebGL with or without
  antialias. Unconfirmed as a regression: needs the baseline commit and HEAD interleaved in one window.
- (d) Node CPU +30–65 % at equal draws: CPU profile at downtown-300 (sampling, normalised by `updateMatrixWorld`):
  `Renderer.render` ≈ 1.78× `WebGLRenderer.render`. Inside `_renderObjectDirect` (16.7 ms/s): self 3.6, bindings
  update 3.2, geometry update 2.8 (dynamic attribute writes are small: trees' instance matrices ~0.05 MB/frame with
  update ranges), backend draw 2.4, node updates ~3, `getForRender` 0.84, `_needsRenderUpdate` 0.54 ms/s, plus
  projection 1.5; WebGL's `renderBufferDirect` 7.5 (`setProgram` 4.8). Render bundles: not implemented (Fable, see
  below). r187's bundle replay still runs the full per-object refresh for every material whose observer asks for it
  (in phase 4b all ported materials and every shadow receiver did; see Refresh for the narrowed policy), objects inside a bundle are never frustum-culled and
  their visibility / LOD is frozen at record time, and the WebGPU backend executes bundles after the pass's direct
  draws (bundled opaques would draw after sky, water and transparents). Estimated gain 2–4 of ~18 ms/s, i.e. a few
  % of `renderer.render`. `?bundles=1` stays a stub.

### Paired A/B measurements

The phone class could not settle sub-0.5 ms questions with the A/B/A runs above: A/A spread 0.1-1.1 ms and a level
shift between phases at the same measured throttle. `tools/perf/ab.mjs` is a paired, interleaved harness whose
exclusion rule and verdict were fixed before the data below was collected (statistics: `tools/perf/ab-stats.mjs`,
tested by `tests/perf-ab.test.mjs`; report: `tools/perf/ab-report.mjs`). The earlier runner (one browser, parked
pages) is now `tools/perf/ab-parked.mjs`; its medians took the upper middle of an even count (up to ×1.13 at 6
rounds) and are true medians now.

**Method**
- Two sides, each a root (a commit exported with `git archive`, or a directory) served by its own `tools/serve.mjs`:
  A on :5184, B on :5185, started for the run and stopped after it. An A/A serves two separate exports of one commit.
- Blocks of four runs, ABBA or BAAB (seeded); the pairs are runs (1, 2) and (3, 4). The blocks of an A/A arm and of
  the comparison alternate in one session, so the noise floor is measured in the same time window.
- One run = one fresh browser (Chromium profiles of `matrix.mjs`): wait for background CPU ≤ 1.5 cores, then GPU
  busy ≤ 5 %; host snapshot; unthrottled calibration; game load; at least 20 s of rendering since the first playable frame; per
  pose (fixed order, flight step frozen at the game's frame pacing) settle, then an 8 s window in two halves. GPU
  timing is off unless a plan asks for it (the timer queries cost CPU, unevenly between WebGL and WebGPU).
- Logged per run: the fixed JS loop in the throttled page (absolute ms, after load and before / after every pose),
  the same loop in the harness's Node process and in a fresh unthrottled browser, before and after; GPU busy before
  (with the waited time) and after close (every 0.7 s, R4); load average; `top` (second sample); `pmset -g therm / batt /
  assertions`, power mode, screen lock; scheduling priority of the renderer and GPU processes; per pose render ms per
  drawn frame, world ms/s, CPU ms per drawn frame, main-thread task ms (CDP), GPU ms, draws, drawn fps, quality /
  pixel ratio / canvas at the window's start and end, background CPU during the window (machine busy cores from
  `os.cpus()` minus the CPU of the harness's own processes: servers, browsers) with the E / P cluster split.

**Exclusion rule** (frozen; session medians over all runs of an arm, before exclusions; a pair is dropped when either
run, or that pose of either run, is excluded):

- R1: the run failed, the page logged errors, or the backend is not the one the side expects.
- R2 (throttled profiles): a page-loop sample more than 10 % off the session median page loop, or the run's mean page
  loop / session median unthrottled calibration outside 3.4-4.6× (4× profiles). Pair: the two runs' mean page loop
  more than 5 % apart. A run below 60 % of the requested throttle after load fails (R1).
- R3: the Node-side loop before or after the run more than 10 % off its session median. Pair: the two runs' means more
  than 5 % apart. (The fresh-browser calibration is logged only: it varied up to 14 % between runs.)
- R4: GPU busy > 10 % before the run (after up to 120 s of waiting), or, after the browser closed, not 3 samples in
  a row ≤ 25 % within 15 s (sampled every 0.7 s, always through 3 s; samples, decay time and the 3-s reading
  logged). Until pilot 4 the after-close part was one reading 3 s after the close, > 25 % excluded.
- R5: 1-min load average > 8 before or after; battery power; low-power mode; a thermal or speed-limit warning;
  display asleep or screen locked.
- R6 (per pose): not settled; quality, pixel ratio or canvas changed in the window; drawn fps more than 2 % off the
  session median of its side; the window's halves more than 10 % apart on the primary metric.
- R7 (per pose): world ms/s more than 20 % and more than 1 ms/s off the session median (pooled across sides when both
  run the same world code, per side otherwise). Pair, pooled comparisons only: the two runs' world ms/s more than 10 %
  and more than 1 ms/s apart.
- R8 (per pose pair): median main-pass draws more than 1 % apart (not for comparisons that change the draws).
- R9 (per pose): background CPU during the window > 1.5 cores. Pair: the two runs' background CPU more than 0.5 cores
  apart. A run whose background-CPU quiet wait timed out (3 samples of 2 s ≤ 1.5 cores, up to 120 s) is excluded;
  so is a pose whose background CPU was not measured.
- Fly pose (`fly-sfo`, (d) only): the pose is excluded when the aircraft crashed, the autopilot is off, or its
  position at the window's end is more than 300 m from the session median of its side.
- R10 (from pilot 2 on; sessions recorded before it lack the fields and are judged without it): before a run, wait
  until no browser process outside the harness's own process tree (command matching chrome / chromium / headless /
  playwright / webkit / firefox / safari) uses ≥ 1 % of a core: 3 samples of 2 s in a row, up to 120 s. On a timeout
  the run is excluded. Per pose: the pose is excluded when any such process used more than 0.02 cores during the
  window, or when that could not be measured. After every browser close (run and calibration) the harness waits up
  to 5 s for that browser's processes to exit, kills the rest and logs them. Logged per pose, not gated: the five
  largest processes outside the tree, the P-cluster load minus the harness's own CPU, and rig + camera + HUD + audio
  ms/s. A browser process that starts inside the window counts with all its CPU; one that exits before the window
  ends (whenever it started) is missed. Scope: Chrome and its helpers, headless shells, Playwright browsers, Firefox,
  Safari and the system WebKit helpers (used by some non-browser apps). Electron apps (Claude, Slack, VS Code) do not
  match and are covered by R9 only. An open Chrome or Safari with live tabs will usually block the wait, so close
  them for a session.

R2, R3, R7 (pair part) and R9 were revised after a discarded A/A pilot (two smoke blocks, phone-cpu4, 4 s windows),
from its covariates only: in the pilot, render ms per drawn frame of identical builds ran 4.96-6.61 ms and followed
the background CPU of other processes (another agent's test run started mid-block), while the throttled page loop
moved 4 % and the unthrottled calibration up to 14 % from browser-launch noise alone.

R10 was added after pilot 2, also from its covariates only. Pilot 2 was the first 8 runs of the phone session,
2026-12-08 09:30-09:40 UTC; it paused itself on the stop rule and is discarded. Across identical builds, world ms/s
and every other timed per-frame section (landmarks, rig, camera, HUD, audio) ran 1.5-2× apart, and render ms per
drawn frame followed (3.8-6.4 ms). All of this happened at constant draws, settle time, throttled page loop (±1.3 %)
and Node loop, with flat window halves. The level switched once: when a headless Chrome outside the harness's
process tree, using 8-14 % of a core in the host snapshots, disappeared. Background CPU was 0.29-0.33 cores in the
fast windows and 0.44-0.99 in the others, well under R9's 1.5. Settle, R7 and R9 are unchanged; R7 caught the
state through its effect. The phone session runs again from scratch under the tag `w3-phone`.

R4's after-close part was changed after pilot 4, the first 8 runs of the desktop session `w4-desk` (2026-12-08
10:47-10:58 UTC, paused by the stop rule, discarded). Its single reading 3 s after the close exceeded 25 % only on
desktop, in about a third of the runs, while the machine was idle: CPU 97-98 % idle, load 1.3-3.6, no foreign
browser, no leftover process. A GPU counter that still carries the run's own 1920×1080 work 3 s later would give
this pattern. So would an intermittent event after the close: the 3-s readings are bimodal (0, or 16-48). The change
covers desktop sessions from `w5-desk` on; the phone verdicts were collected under the single reading, the rule in
force then, and stand as they are.

`w5-desk`'s logged samples support neither explanation:
- All 28 runs passed. In every run the first sample, about 20 ms after the close, read 18-55 %.
- Of the 140 later samples, only 2 were non-zero (14 % and 19 %), and every 3-s sample read 0.
- So the counter does not decay slowly, and post-close events are rare and small.
- Across the single-reading sessions (`w1-phone`, `w2-desk`, `w3-phone`, `w4-desk`, smoke 4-6), 24 of 68 readings
  were non-zero, at levels that scale with the profile's GPU load.
- Hypothesis (untested): ioreg's "Device Utilization %" is not refreshed while the GPU idles. The first read after a
  quiet spell then returns the run's last interval, and reading it refreshes it. The 31-48 % of pilots 3 and 4
  would be the run's own utilization.
- `at3s` is the fifth poll, not a replica of the old single read. Whether the new reading still catches a truly busy
  GPU (a positive control) is also untested.
- In short, the new reading removes the after-close exclusions (0 of 28 runs, against 5 of 16 in pilots 3-4 on an
  idle machine); its mechanism is a hypothesis and its discrimination is untested.

| session | runs | GPU busy 3 s after close above 25 % |
|---|---|---|
| `w2-desk` (pilot 3), desktop-high | 8 | 31, 48 |
| `w4-desk` (pilot 4), desktop-high | 8 | 45, 40, 47 |
| smoke 4-6, desktop-high | 12 | none above 25 (25, 25, 16, 19, 22) |
| `w3-phone`, phone-cpu4 | 32 | none (0-16) |

Session stop (operational, not part of the rule; `ab-stats.mjs` STOP). A session pauses itself, and continues with
`--resume` under the same plan and rule, in four cases. Only machine-state reasons count. Content reasons (R6, R7,
R8, fly, "no value") never pause: a pause cannot cure scene variance, which extra blocks and the verdict rule handle.
Every other reason (R1-R5, R9, R10) is machine-state.
- 3 runs in a row whose background-CPU or R10 wait timed out.
- More than 3 runs in a row excluded by a machine-state reason of their own or of their pair, at some pose.
- More than a third of the pose-pairs (arm × pair × pose) excluded by a machine-state reason, with at least 4
  complete pairs since the process started.
- More than 15 min of R10 waiting beyond the 6 s minimum per run.

The pair-based stops are checked only when a pair has just completed, so no valid pair spans a pause. The log also
prints valid / complete pairs per cell, which is not a stop.

History of the stop rule:
- The share limit was 30 % until `w3-phone` paused at 2 of 6 excluded pairs (an A/A pair on R7's pair part, an rn
  pair on R6 halves). It was then set to one third, the verdict rule's own limit, without looking at the direction
  of any effect. The pause log did show four rn values at n = 2, as descriptive output.
- The machine-state-only, pose-pair form replaced "excluded at any pose, any reason" after `w5-desk` paused three
  times. The first two pauses came on a quiet machine (load 1.2-1.5, GPU 0 %, background CPU 0.3-0.5 cores); the
  third followed two disturbed runs (see Results).
  - 11:18 UTC: 2 of 5 pairs (R6 halves at sfo-ground, and R10 at 0.027 cores).
  - 11:33 UTC: 4 runs in a row, that is two pairs, each excluded at one pose (R9 pair at downtown-300, R7 pair at
    sfo-ground).
  - 11:45 UTC: 3 of 4 pairs, after a resume had reset the count.
- That change was judged on exclusion flags only:
  - Over w5-desk, 4 of 42 pose-pairs were machine-excluded, so the new form would not have paused.
  - On `w4-desk`'s R4 pattern, the new form still pauses at pair 4.
  - The verdict rule is unchanged.

Ground poses: the pacing switch (pre-registered after `w5-desk`, before any new data; plan field `pacingSteadyS`):
- What w5-desk showed:
  - In all 44 sfo-ground windows of `w2-desk`, `w4-desk` and `w5-desk`, the game's frame pacing was "flight" at the
    window's start and "parked" at its end. The game goes parked 4 s after the last motion; settle is 3 s + 0.4 s.
  - On WebGL, render's second half was higher in 20 of 22 runs (median about +4 %, against medians of +0.5 % and
    +1.2 % at the other poses). R6 halves caught it, and R6 does not check pacing.
  - Whether the switch causes the drift is open.
- With `pacingSteadyS` > 0 (3 for new plans with ground poses; default 0, so earlier plans replay unchanged):
  - The window opens only once the pacing mode has been unchanged for that many seconds, within `settleMax`.
    Otherwise, or when the page reports no pacing mode, the pose is not settled (R6).
  - A window whose start and end pacing differ is not settled (R6).
- No threshold moves. sfo-ground then measures the parked steady state. All non-fly poses of such a plan open their
  window at least `pacingSteadyS` later than before, so the next desktop sessions take new tags and no cell of such a
  plan is pooled with earlier sessions.
- First a short A/A-only smoke checks parked → parked. Its halves drift is reported descriptively, and no threshold
  changes whatever it shows.

**Estimate and verdict** (per comparison, pose and the plan's primary metric; B − A):
- Estimate: the order-balanced mean of the paired differences (mean of the A-first pairs' mean and the B-first pairs'
  mean). Interval: paired t (95 %, df = n − 1), centred on that estimate and widened by sqrt(n (1/nA + 1/nB)) / 2 for
  unequal order counts; with one order only it is the plain interval, flagged order-confounded. Test: exact sign-flip
  randomisation on the plain mean (conservative when an order effect inflates the spread). The sign test, the
  median and a seeded percentile bootstrap are reported as descriptive only (the bootstrap is 22-30 % too narrow at
  n = 6-8). A fit of the difference on the pair's background-CPU difference is a sensitivity analysis, never the
  verdict.
- A/A floor: max(|lo|, |hi|) of the A/A interval of the same profile, pose and page.
- Resolved: the interval excludes 0, sign-flip p ≤ 0.05 and |estimate| > floor. A comparison whose A/A cell is
  inconclusive has no floor, so it cannot be resolved: it reads "unresolved (A/A inconclusive: no floor)". Only (d),
  which has no A/A arm, is judged without a floor. (`ab-report.mjs` printed such a cell as resolved until `w5-desk`;
  fixed before any verdict was written.) Bounded null: the interval contains
  0; reported as "unresolved, bounded: |effect| < max(|lo|, |hi|)". Unresolved: the interval excludes 0 but the
  sign-flip test (p > 0.05) or the A/A floor does not confirm it. Inconclusive: fewer than 6 valid pairs, or more than
  a third of the scheduled pairs excluded (after at most two extra blocks, added on the exclusion flags alone).
- Harness acceptance (A/A): |estimate| ≤ bound and half-width ≤ bound, bound = 0.15 ms (desktop-high) / 0.3 ms
  (phone-cpu4), on the primary metric at 6-8 pairs, with the same inconclusive gate. An A/A interval that excludes 0
  gets one repeat. If the phone
  misses, sub-0.3 ms phone effects cannot be gated on this machine.

**Comparisons and primary metrics** (fixed in advance):
- (a) A/A: phone-cpu4 on `gpu.html` (WebGPU; the page of (b)), judged on render ms per drawn frame; desktop-high on
  `index.html`, judged on CPU ms per drawn frame (the primary metric and the floor of (c)).
- (b) refresh narrowing, phone-cpu4, `gpu.html`, downtown-300 + ggb-low: A = `109ed11` (`feature/altyapi` right
  before the refresh commits), B = `aa4a861`; render ms per drawn frame.
  - R7 is per side, with no pair part. The rule pools R7 only when both sides run the same world code, and
    `109ed11..aa4a861` changes `src/world-sf/node/*`.
  - It was set pooled at first and changed before the `w3-phone` session started (commit `144aec1`). Two discarded
    desktop smoke sessions prompted the change (4 runs each, sfo-ground, 4 s windows): world ms/s 7.7-8.3 at
    `109ed11`, and at `aa4a861` 9.5-10.1 in three runs and 7.7 in one. The world-unchanged sections (audio) rose with
    it, so the cause, commit or thread speed state, is open.
  - Also reported, descriptive only: (b) judged with pooled R7 and its pair part. World ms/s is co-reported.
  - The table above used A = `354b6d6`, whose range to `aa4a861` also holds the sim-worker prerequisites (world-sf
    and `main.js` moves), so it would not isolate the refresh policy.
  - `109ed11..aa4a861` touches `src/core/node-backend.js`, `src/core/node-ports.js`, `src/ada/node/ports.js` and
    `src/world-sf/node/{aircraft,airports,city,ports,shadows,terrain}.js` (the refresh policy, the shadow bindings
    epoch and the dev-only refresh tally, off by default), plus `tools/perf/matrix.mjs`, `tools/perf/node-bench.mjs`,
    a test and this doc (not served to the page).
- (c) WebGL (`index.html`) vs WebGPU (`gpu.html`), `aa4a861`, desktop-high, downtown-300 + ggb-low + sfo-ground: CPU
  ms per drawn frame (render ms and main-thread task ms per drawn frame co-reported; WebGPU works outside rAF too).
  GPU ms from one extra block with timing on, not judged (different timer scopes). R7 per side, no R8 (the backends
  differ in world-side work and draw submission).
- (d) `?sim=worker` vs in-thread, `aa4a861`, `index.html`, desktop-high and phone-cpu4, served with `--isolate` on both
  sides (the SAB transport): the `fly-sfo` pose only (airborne over SFO with the autopilot, a320neo; `setPose`'s frozen
  step does not hold under the worker, so the static poses are not comparable), 20 s windows; main-thread task ms/s
  (CDP) as the primary metric, render / world / draws co-reported; R7 per side, no R8, no A/A floor (none measured for
  this pose). The CDP CPU throttle does not reach workers: on phone-cpu4 the worker side's sim runs unthrottled, so
  that profile's result overstates the gain. Results: docs/arch/sim-split.md.
- (e) refresh tail (pre-registered 2026-12-08 before any data of it; rule R1-R10, estimate and verdict as above,
  unchanged): `gpu.html` (WebGPU) on both sides, downtown-300 + ggb-low, `pacingSteadyS` 0 (airborne poses; 3 is for
  plans with ground poses). A = `68d85b2` (`feature/altyapi`), B = `6493164` (`feature/refresh-tail`: render-object
  shape `0cff2e9`, dynamic instancing `491a679`, idle traffic buffers `6493164`; later commits on the branch are docs).
  Plans (seed, schedule) in `<tag>.meta.json`.
  - `rt-phone` (seed 62): phone-cpu4, render ms per drawn frame, 4 blocks (up to 2 extra for the comparison), A/A arm
    on B (two exports, no extra blocks). Run first.
  - `rt-desk` (seed 61): desktop-high, CPU ms per drawn frame, 3 blocks (up to 2 extra), A/A arm on B. Its floor is
    measured here, on `gpu.html` (`w5-desk`'s 0.09-0.10 ms was on `index.html`).
  - R7: the comparison per side, no pair part (`68d85b2..6493164` changes `src/world-sf/landmarks_traffic.js`, world
    code); the A/A arms pooled. R8 on (the change does not change the draws).
  - Acceptance of the change is the refresh tally: FULL share of main-pass draws at downtown-300 0.125 → 0.024, which
    meets the 0.05 target set for this work (set after the tally existed; not part of this pre-registration). The A/B
    is a non-regression check: a resolved positive estimate at any pose or profile is a regression, to be fixed or the
    change reverted before merge; an unresolved or bounded result is an accepted outcome.
  - Expected size: scaled from (b), which removed about 340 FULL draws per frame for −0.22 / −0.36 ms (phone) and
    −0.7 / −0.8 ms (desktop), about 40 fewer FULL draws give about 0.03-0.09 ms, plus the instance-buffer uploads
    (not measured separately). That is under the phone floors (0.12 / 0.14 ms), so "unresolved, bounded" is the likely
    outcome on both profiles. Fixed poses show the largest gain (no tree rebuilds in the window).

**Results (2026-12-08; one session per profile; Fable's reading)**

- `w3-phone` (phone-cpu4, `gpu.html`, complete: 32 runs, 09:59-10:47 UTC, one pause then a resume; harness `144aec1`,
  runs 12-31 on `f1efc52`, which changed only the stop share and the report; rule thresholds identical).

  | cell | estimate (B − A, render ms per drawn frame) | 95 % CI | n | verdict |
  |---|---|---|---|---|
  | A/A downtown-300 | +0.04 | −0.04..+0.12 | 7/8 | PASS (bound 0.3), floor 0.12 |
  | A/A ggb-low | −0.05 | −0.14..+0.04 | 7/8 | PASS, floor 0.14 |
  | (b) downtown-300, `109ed11` → `aa4a861` | −0.22 | −0.31..−0.13 | 7/8 | resolved (7/7 same sign, p = 0.016) |
  | (b) ggb-low | −0.36 | −0.42..−0.29 | 8/8 | resolved (p = 0.008) |

  - Effect size: on phone-cpu4 (CDP 4× CPU throttle on the desktop's GPU), going from `109ed11` to `aa4a861` lowers
    render ms per drawn frame by 0.22 ms (about 6 %) at downtown-300 and by 0.36 ms (about 8 %) at ggb-low, in
    throttled milliseconds. Drawn fps is 30 on both sides.
  - Robustness: with all 8 pairs and no exclusions the estimates are −0.20 and −0.36. Judged with pooled R7 instead,
    they are −0.24 and −0.34, descriptive only. World ms/s shows no resolved difference (+0.20
    [−0.54..+0.95] and −0.54 [−1.30..+0.22] ms/s).
  - Not claimed:
    - a real-device size, or that the effect exists on a phone GPU;
    - attribution to the refresh policy alone (the range also holds the shadow-bindings epoch and the dev tally);
    - sfo-ground, WebGL, or any fps change;
    - reproducibility across days.
  - The R4 change does not touch these verdicts: the single 3-s reading never exceeded 16 % on the phone.
- `w5-desk` (desktop-high, partial):
  - The session ran 28 runs, 11:04-11:45 UTC, paused three times (see Session stop), and the measurement window was
    then closed. The (c) arm finished its 3 planned blocks; the extra block owed for ggb-low was not run.
  - Primary metric: CPU ms per drawn frame. B − A; for (c), B = WebGPU.

  | cell | estimate | 95 % CI | n | status |
  |---|---|---|---|---|
  | A/A downtown-300 | −0.02 | −0.09..+0.06 | 6/8 | PASS (bound 0.15), floor 0.09 |
  | A/A ggb-low | +0.02 | −0.06..+0.10 | 8/8 | PASS, floor 0.10 |
  | A/A sfo-ground | +0.04 | −0.09..+0.16 | 4/8 | inconclusive |
  | (c) downtown-300, WebGL → WebGPU | +0.49 | +0.44..+0.54 | 6/6 | resolved (6/6 same sign, p = 0.031, floor 0.09); partial session |
  | (c) ggb-low | +0.55 | +0.50..+0.60 | 4/6 | inconclusive; descriptive only |
  | (c) sfo-ground | +0.19 | +0.12..+0.27 | 6/6 | unresolved (A/A inconclusive: no floor); descriptive only |

  - (c) downtown-300 is a main-thread result: WebGPU costs 0.49 ms more main-thread CPU per drawn frame on
    desktop-high (task ms agrees: +29.5 ms/s at 60 fps). It does not say WebGPU uses more CPU in all: in one
    process sample per run (descriptive), the GPU process used less CPU on WebGPU (18.5-19.9 % of a core against
    22.7-24.8 %), and the renderer process slightly more (18.3-20.2 % against 16.8-19.2 %).
  - At sfo-ground, `gpu.html` draws 15 more main draws (355 against 340), and most non-render sections ran 12-33 %
    lower on it (world −24 %, HUD −22 %, audio −25 %; camera −4 %), which no graphics API explains. So sfo is
    confounded twice. World ms/s is lower on WebGPU at downtown-300 (−2.2 ms/s, mostly landmarks −1.7, then terrain
    and city); not claimed as a gain.
  - aa-desk runs 14-15 (11:41-11:43 UTC) ran faster, not slower, while the calibration loops ran 1-4 % slower and
    WindowServer and another app were active. The rule caught sfo-ground and downtown-300. The ggb-low pair passed
    and stays in its A/A cell; pairing absorbs a common shift.
- Deferred to a later window: the rest of (c) in a fresh session (new tag, with `pacingSteadyS`), and (d) on both
  profiles (`w5-sw-desk`, `w5-sw-phone`). `w5-desk` is not resumed, because the ground-pose procedure
  changed.

**Real-device check (recipe; not run yet).** The throttled profiles stand in for a phone: a 4× slower main thread
on a desktop GPU, with workers unthrottled. Before the phone numbers decide anything, repeat (b) on real devices
with the same design: ABBA blocks, 6-8 pairs, a fresh tab per run, 20 s warm-up, the same poses and windows.
- Serving: one root per side, as in `ab.mjs` (`git archive` exports, `node tools/serve.mjs 5184 --assets-from` and
  `5185`). WebGPU needs a secure context, and a LAN address over http is not one. Devices must ship WebGPU on by
  default (to be checked per device: Android Chrome 121+ on Android 12+, Safari on iOS / iPadOS 26), or `gpu.html`
  measures something else. Decide before collecting whether quality and pixel ratio are fixed in the URL
  (`&quality=`, `&pr=`, the same for every run of a comparison) or left to the game's device class, as phone-cpu4
  does (`quality: 'auto'`). Record the choice and the `quality` / pr each run reports.
- Android, Chrome (USB debugging on):
  - `adb reverse tcp:5184 tcp:5184` and `adb reverse tcp:5185 tcp:5185`, so the phone opens
    `http://localhost:5184/gpu.html`, which is a secure context.
  - Automated: Playwright's Android support (experimental; it needs Chrome's "Enable command line on non-rooted
    devices" flag as well as USB debugging): `_android.devices()`, then `device.launchBrowser()`, gives a
    BrowserContext on the phone's Chrome. `lib.mjs` openGame / attach / setPose / settle need only a page. Its
    `launch()` is not used, so the init script must also set `window.__PERF_CFG` and the tutorial-off setting before
    the probe (`context.addInitScript`). The CDP session comes from `context.newCDPSession(page)`.
  - Leave out the CDP throttle: the phone is the throttle.
  - Log per run: battery level and temperature (`adb shell dumpsys battery`), `adb shell dumpsys thermalservice`
    (thermal status), and the screen on with a fixed brightness. Exclude a run whose thermal status is above 0, by
    analogy with R5.
  - Manual alternative: `chrome://inspect` on the Mac, the same page, the Performance panel; record 8 s per pose.
    Poses come from the console with the body of `lib.mjs` setPose.
- iOS / iPadOS, Safari (Settings → Safari → Advanced → Web Inspector on; Mac Safari → Develop → the device):
  - No port forwarding, and `serve.mjs` is HTTP only: put a TLS proxy (a certificate the device trusts) in front of
    each root on the LAN, or use a preview deploy of each commit. Deploys are outside this harness.
  - No CDP: inject the probe from the Web Inspector console after load. Its rAF wrapper then misses the first
    frames, which does not matter after a 20 s warm-up, provided the game loop calls `window.requestAnimationFrame`
    each frame (check that first). Set the pose with the setPose body, wait for settle, then
    read `__perf` summaries over the 8 s window. Timelines → Rendering Frames gives a cross-check of the CPU per
    frame.
  - Log battery state, Low Power Mode off, and the device left to cool between blocks (warm to the touch → wait).
    This replaces R4/R5; there is no background-CPU measure, so keep other apps closed.
- Analysis: write one JSON line per run in `ab.mjs`'s format (arm, idx, side, block, order, poses.{render, cpu,
  world, drawnFps, drawsMain, halves}) and a `<tag>.meta.json` with the plan and schedule. R2/R3/R9 have no inputs on a device, and the rule as written excludes a pose
  without a background-CPU measure. So `ab-stats.mjs` needs a device variant of the rule (R1, R6-R8 and the device
  log checks above), written down before the device data is collected. Not implemented.

### Recommendation

Not the default yet, on any device class.

- WebGPU is a candidate for desktop / Apple Silicon first (opt-in, then default): its extra CPU (+1.5 ms in phase 4b, ~0.7 ms less now) fits a
  16.6 ms frame there and its GPU time is equal or lower. Before that: one interleaved A/B/A window on a quiet machine
  (throttle verified), then real hardware (an Intel or discrete-GPU desktop, an iPhone, a mid-range Android).
- Phones are CPU-bound: WebGPU costs +1.9 ms on the throttled phone class (phase 4b, throttle unverified then; `matrix.mjs` now checks it). Not without real-device data.
- webgl2n has no case as a default (more CPU, no GPU gain): it stays the node path's fallback where WebGPU is missing.
- The per-frame refresh is narrowed (see Refresh): desktop render CPU −0.7 to −0.8 ms (~17 %). On the throttled
  phone class (paired A/B, `w3-phone`), `109ed11` → `aa4a861` is resolved at −0.22 ms (downtown-300) and −0.36 ms
  (ggb-low) render per drawn frame, both above the A/A floor. Next: the real-device recipe above.
- WebGL → WebGPU on desktop-high costs +0.49 ms main-thread CPU per drawn frame at downtown-300 (paired, partial
  session); ggb-low and sfo-ground are still open.
- Refresh tail (see Refresh): dynamic-instanced trees no longer refresh every frame; FULL share at downtown-300 0.125 →
  0.024. Remaining FULL draws: moving street cars, four 'frame' ports in view, one object port, three's shadow
  material. Paired A/B (e): pending.

## What remains: render bundles, meshlets / GPU-driven pipeline

The next roadmap step is GPU-driven drawing: static geometry (city batches, landmark LODs, airport ground) recorded
once into WebGPU render bundles (three's `BundleGroup`) or split into meshlets for GPU culling. Only the seam exists:
`backend.bundleStatic(group)` on the node backend returns the group unchanged; a module that adopts it adds what
comes back, and `?bundles=1` only logs that bundles are a stub. Order (Fable): narrow the refresh first; then bundles
for opaque, never-toggled layers only (airport ground, single-LOD landmarks), once the draw-order issue above is
handled or shown harmless; streamed tiles, LOD groups and trees stay unbundled until a GPU-culling (meshlet) path
exists.
