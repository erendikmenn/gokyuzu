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
