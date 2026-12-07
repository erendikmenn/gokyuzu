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
logarithmicDepthBuffer: true, trackTimestamp })`, then `await renderer.init()`. `compileAsync` and `initTexture` are
the same API on both renderers.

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

A custom `scene.fogNode` (SF's neutral fog for now) is applied as given, after the transform.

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

- `renderer.capabilities` (`getMaxAnisotropy`, `maxTextureSize`) and `renderer.extensions.has()` (true for
  `WEBGL_multi_draw` only: `BatchedMesh` draws natively) on the node renderer.
- `world-sf/city_material.js setAnisotropy`: on the node path the new value takes effect only at the next upload
  (three r187 sets a texture's anisotropy at upload).
- `world-sf/environment-shadows.js`: an inert economy on the node path (no colour-attachment strip, no far-cascade
  alternation). The SunLight shadow node runs its own cascades.
- GPU memory meter on WebGPU: three's allocation counters (`createInfoMeter`), not the wrapped-GL meter.
- SF fog: `scene.fogNode` is neutral until aerial perspective is ported. The game's `THREE.Fog` is a parameter block
  (near = haze, far = time), which three's node fog would misread as range fog.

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
| city_material.js | `city_atlas_far_v1` | not yet (stock material; anisotropy seam above) |
| environment.js (sky, SunLight) | `sf-sky` | not yet (flat fallback: grey sky) |
| fog (aerial perspective) | – | not yet (neutral `scene.fogNode`) |
| environment-clouds / -fogbank | `sf-clouds`, `sf-fogbank` | not yet (flat fallback) |
| terrain-horizon / terrain-material | `sf-horizon-*`, `sf-terrain-*` | not yet (stock material: white terrain) |
| airports_ground | `apt-bias-*` | not yet (`src/core/node-depth.js` bias helper drafted, uncommitted) |
| environment-shadows | – | inert economy on the node path |
| aircraft | `f16-canopy-glass`, an unnamed RawShaderMaterial, uh60 rotor | not yet |

Port notes (from the review of these commits): a port's `positionNode` does not reach the shadow pass (three builds
the shadow material from the source material), the same as WebGL, where the depth material ignores the patch.
Instanced ropes are widened in post-instance space on the node path (pre-instance in the GLSL): not pixel-identical.
`material.clone()` of an `lm-rope` / `lm-far` material would copy `userData.uniforms` by value (frozen uniform).

SF desktop capture on `gpu.html` (WebGPU) against `.cache/perf-ref-0187`, this state: SSIM 0.40–0.76 per pose
(`.cache/perf-4b/sf-wg-1`), dominated by the unported sky and terrain. Not yet a quality gate.

## Out of scope: render bundles, meshlets

Static geometry (city batches, landmark LODs, airport ground) could be recorded once into WebGPU render bundles
(three's `BundleGroup`) or split into meshlets for GPU culling. Not part of 4b. The seam is
`backend.bundleStatic(group)` on the node backend: it returns the group unchanged today; a module that adopts it
adds what comes back. `?bundles=1` on a node page is the experimental switch: in this build it only logs that
bundles are a stub.
