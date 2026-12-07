# three.js r187 upgrade and WebGPU/TSL port inventory (2026-12)

Phase 4a of the renderer migration: three **0.186.0 → 0.187.0**, still on `WebGLRenderer` (WebGL2). No material was
ported and the renderer was not switched. This file records (1) what the upgrade changed and how it was verified and
(2) an inventory of every place the game reaches into three's shader system or internals, as input for the port to
`WebGPURenderer` + TSL. File:line references are to the commit that adds this file. "r187 equivalent" names the
candidate node/TSL feature in three r187; entries marked *(verify)* are not confirmed against the r187 sources yet.

## 1. What r187 changes for this game

Sources: the r186 → r187 section of the three.js migration guide, the r187 release notes, and `diff -r` of
`node_modules/three` 0.186.0 vs 0.187.0 (`src/`, `examples/jsm/`).

| r187 change | effect here | action |
|---|---|---|
| PMREM rebuilt on cube render targets, `CubeUVReflectionMapping` and the `cube_uv_reflection_fragment` chunk removed (#34585, #34645) | `world-sf/environment.js:113-137` prefilters the sky shader, **including its HDR sun disk**, into `scene.environment`; every MeshStandard/Physical material samples it. r187 keeps much more of the disk's energy in the rough levels: lit surfaces 3-7/255 brighter and warmer, 10/33 reference shots fail (section 3.1). The game never references the CubeUV chunk or constant itself. | the env scene's sun disk ×0.2 (`ENV_SUN_DISK_SCALE`, environment.js:14, 130), restoring r186's diffuse/rough environment light |
| Minimum roughness 0.0525 → 0.045 in `lights_physical_fragment` (a perfect mirror now samples a sharper prefiltered level) | materials with roughness < 0.0525: F-16 canopy 0.035 (`aircraft/f16/model.js:199`), F-22 canopy 0.04 / HUD glass 0.05 (`aircraft/f22/model.js:201, 213`), 737 glass 0.03 (`aircraft/b737/model.js:203`), near water 0.05 (`world-sf/terrain-material.js:227`), city atlas clamp 0.04 (`world-sf/city_material.js:123`) | inside the gate tolerance (section 3.1) |
| `MeshPhysicalMaterial.iridescenceThicknessRange` deprecated (#35039, warns once) | F-22 canopy | `iridescenceThicknessMinimum` / `iridescenceThicknessMaximum` (`aircraft/f22/model.js:202`) |
| `WebGLRenderer.setViewport()` / `setScissor()` no longer scale by the pixel ratio while a render target is bound (#34460) | none: the game never calls them; the sky LUT (`world-sf/environment-atmosphere.js:180-186`) and the city warm-up target (`world-sf/city.js:118`) use the targets' own viewports; the shadow atlas scissor (`world-sf/environment-shadows.js:80-81`) is a render-target scissor in texels | none |
| `WebGLGeometries` / `WebGLTextures` track objects with `WeakRef` + `FinalizationRegistry` (#34368) | supported by every bundle target (`tools/build/bundle.mjs:28`: Chrome 89, Safari 16.4, Firefox 108; WeakRef needs Chrome 84 / Safari 14.1 / Firefox 79). `renderer.properties.get(t).__webglTexture` / `__version` (read by `core/gpu-textures.js:169`, `app/main.js:489`, `world-sf/city_material.js:54`, `world-sf/environment-shadows.js:50`) are unchanged | none |
| `WebGLShadowMap` takes `shadow.camera.layers` when they are set beyond layer 0 (#34670) | the sun's shadow camera keeps the default layers: unchanged behaviour | none |
| `shadowmap_pars_fragment`: PCF radius per axis (`vec2 radius = shadowRadius * texelSize`, #35018), reversed-depth bias, point-light shadow rewrite | **visible**: the sun's cascades share one 2×1 atlas and `shadowMapSize` is the atlas size (`WebGLLights.js:305`, mapSize × frame extents), so r186 blurred 1.5 texels across and 0.75 down; r187 blurs 1.5 both ways, as `shadow.radius = 1.5` says. Softer shadow edges in one direction: the 3 remaining gate fails (section 3.1). No point-light shadows | accepted as an upstream fix, signed off by the maintainer on 7 Dec 2026 (section 3.1; no chunk patch to reproduce the old bug) |
| `SunLight` / `SunLightShadow` addons | only doc comments changed (`SunLight.registerNode( SunLightNode )` replaces `renderer.library.addLight`); the private fields patched by `world-sf/environment-shadows.js` (`_matrices`, `_cascadeData`, `_frameExtents`, `getViewportCount`, `updateMatrices`) are byte-identical | none |
| Draco / Basis decoders and `meshopt_decoder.module.js` | byte-identical (`examples/jsm/libs/draco`, `libs/basis`); `GLTFLoader` / `KTX2Loader` / `DRACOLoader` changed (credentials, embedded KTX2 without Blob, Draco repack bound) | `deploy.sh` keeps serving the decoders at the same URL with a 7-day max-age: no stale-cache mismatch possible |
| Changed chunks the game anchors on: `lights_physical_fragment`, `lights_fragment_begin` (light-probe grids), `uv_*` (diffuse roughness map) | every `#include` / string anchor still present (`tests/shader-chunks.test.mjs`, 81 checks on 0.186 and 0.187) | test added |

## 2. Inventory

Two apps share `src/`: the flight simulator (`index.html` → `src/app/main.js`, worlds in `src/world-sf/`, both maps)
and the older "Ada" island game (`ada.html` → `src/ada/main.js`, own renderer without log depth, stock chunks). The
`src/aircraft/*/preview.html`, `view.html`, `cockpit_check.html` pages are development viewers and are not listed.

### 2.1 Renderer setup

| file:line | feature | r187 WebGPU / TSL equivalent |
|---|---|---|
| app/main.js:63 | `WebGLRenderer({ antialias: quality.antialias, logarithmicDepthBuffer: true, powerPreference })` | `WebGPURenderer({ antialias, logarithmicDepthBuffer: true })` (or `reversedDepthBuffer`; r187 ignores log depth when reversed depth is on, #35276); `await renderer.init()` before `compileAsync` |
| app/main.js:78-82, world-sf/environment.js:38-39 | sRGB output, ACES Filmic (exposure 1.05), `PCFShadowMap` | same properties; tone mapping/colour space run in the output pass (`RenderOutputNode`) |
| ada/main.js:19-26 | second renderer (no log depth), PCF shadows | same |
| app/main.js:153, 450, 514-517, 536; world-sf/index.js:31 | `compileAsync` (pre-warm loop counts `renderer.info.programs`) | `compileAsync` exists (parallel pipelines in r187, #34816); `info.programs` has no WebGPU equivalent: count pipelines differently |
| app/main.js:451, 541, 826; world-sf/terrain.js:213, 428; world-sf/city.js:433 | `initTexture` (spread uploads) | `initTexture` / `initTextureAsync` |

### 2.2 `onBeforeCompile` patches (built-in materials)

| file:line | material | what it does | anchors (replaced unless "append") | uniforms / attributes / defines | cache key | r187 TSL equivalent |
|---|---|---|---|---|---|---|
| world-sf/terrain-material.js:272 | MeshStandardMaterial `sf-terrain`, one per tile | VS: LOD morph (`parentY`, `uMorph`), photo UV, world pos. FS: photo albedo with land alpha, coastline sharpening, water (bathymetry colour, multi-scale wave normals via `textureGrad`, foam, surf), detail grain, water roughness/specular (F0 0.02), baked sun visibility on the sun light only | VS `<common>`, `<begin_vertex>`, `<project_vertex>` (append). FS `<common>` (append), `<map_fragment>`, `<roughnessmap_fragment>`, `<normal_fragment_maps>` (append), `<lights_physical_fragment>` (append), `<lights_fragment_begin>` (copy of the chunk with `getSunLightInfo( sunLight, directLight );` / `getDirectionalLightInfo(…)` anchors, :247-249) | shared uDetailTex, uTime, uWaveTex, uDepthTex, uDepthXform, uLand, uWater*, uWaveScale, uLandSpec, uSunVisOn, uDebug (:57-73); per tile uImg, uImgXform, uTile, uMorph; attrs parentY, sunVis; define SF_WATER 0/1/2 (:262-271) | `sf-terrain-5[o]` (:286) | `MeshStandardNodeMaterial`: `positionNode` (morph), `colorNode`, `roughnessNode`, `normalNode`, specular via `MeshPhysicalNodeMaterial.specularColorNode`/`specularIntensityNode` or a custom `LightingModel`; sun visibility via `receivedShadowNode` (multiplies the shadow term of shadow-casting lights = the sun) *(verify)*; `texture().grad()`, `dFdx`/`fwidth`; SF_WATER → separate node graphs |
| world-sf/terrain-horizon.js:26 | MeshStandardMaterial `sf-horizon` | 500 km horizon ring: procedural land/ocean albedo, roughness, specular | VS `<common>`, `<project_vertex>` (append); FS `<common>` (append), `<map_fragment>`, `<roughnessmap_fragment>`, `<lights_physical_fragment>` (append) | uWaveTex; varying vHzWorld | `sf-horizon-1[o]` (:49) | `colorNode`, `roughnessNode`, specular nodes |
| world-sf/city_material.js:81 | MeshStandardMaterial `city_atlas` / `city_atlas_far` | facade albedo/material/normal from three `sampler2DArray` atlases by per-vertex layer; tint mask; screen-space TBN normal map (near only); night windows into emissive | VS `<common>`, `<begin_vertex>`, `<worldpos_vertex>` (append); FS `<common>` (append, `precision highp sampler2DArray`), `<map_fragment>`, `<roughnessmap_fragment>`, `<metalnessmap_fragment>`, `<normal_fragment_maps>` (removed on far), `<emissivemap_fragment>` (append) | tCityAlbedo, tCityMat, tCityNrm (DataArrayTexture), uCityNight, uCityNormalScale; attrs aFacade, aLayer, aTint (renamed from uv/uv2/color, :156-162) | `city_atlas[_far]_v1` (:147) | `texture(arrayTex, uv).depth(layer)`, `attribute('aLayer')`, `colorNode`/`roughnessNode`/`metalnessNode`/`normalNode`/`emissiveNode` |
| world-sf/airports_ground.js:20-36 (`depthBias`) | pavement, paint, flood pool (airports_extras.js:193) | per-layer log-depth bias (`gl_FragDepth` from `vFragDepth`, `logDepthBufFC`, `vIsPerspective`) + `polygonOffset`, against z-fighting of 6 coplanar layers | FS `<logdepthbuf_fragment>` | scale/offset baked as literals | `apt-bias-${layer}-${name}` (:34) | `material.depthNode` (log-depth formula from `viewZToLogarithmicDepth` *(verify)*), or reversed-Z + `polygonOffset` only |
| world-sf/airports_ground.js:149-171 | pavement (MeshStandard) | macro tone, runway rubber deposits, lanes, joints, centre band, roughness toward rubber | VS `<common>`, `<worldpos_vertex>`; FS `<common>`, `<map_fragment>`, `<roughnessmap_fragment>` (all append) | tMacro, tRubber, uMacroScale, uRubber; attr aRw | via depthBias | `colorNode`, `roughnessNode` |
| world-sf/airports_ground.js:180-194 | paint (MeshStandard, vertex colours) | wear mask, rubber darkening | VS `<common>`, `<worldpos_vertex>`; FS `<common>`, `<color_fragment>` (append) | + tPaint | via depthBias | `colorNode` |
| world-sf/landmarks.js:243 (`widenRopes`, used at :284) | glTF cable materials (any type) | pushes vertices along the normal so ropes stay ~1 px wide; fade by 4 km | VS `<begin_vertex>` (append), uniform prepended | uLmPixel | `lm-rope` (:252) | `positionNode` (`positionLocal.add(normalLocal.mul(w))`) |
| world-sf/landmarks.js:306 | MeshStandardMaterial `lm_far` (merged far LOD) | per-vertex roughness/metalness/emission replace the uniforms | VS `<begin_vertex>` (append); FS anchor `vec3 totalEmissiveRadiance = emissive;`, `<roughnessmap_fragment>`, `<metalnessmap_fragment>` | attrs aLmPbr, aLmEmit; uLmLamp | `lm-far` (:315) | `roughnessNode`/`metalnessNode`/`emissiveNode` from `attribute()` |
| aircraft/f16/model.js:209 | MeshPhysicalMaterial `canopy_glass_rt` | cheap premultiplied canopy: custom output, reflections ×0.22 from inside (`gl_FrontFacing`) | FS `<opaque_fragment>` (replaced), `<premultiplied_alpha_fragment>` (removed) | – | `f16-canopy-glass` (:217) | `outputNode` / `MeshPhysicalNodeMaterial` with `opacityNode`, `frontFacing` select |
| aircraft/uh60/model.js:111 | MeshLambertMaterial rotor disc | analytic time-averaged blade coverage, motion-blur ghosts, tip ring, fresnel edge, discard | VS `<common>`, `<begin_vertex>`; FS `<common>`, `<color_fragment>` (append) | uPsi, uDelta, uFade, uR, uRoot, uChord, uTip, uSweep, uTaper, uCuffR, uCuffW, uBase, uGhost, uRing, uFres, uMaxA | `uh60rotor-${plane}` (:125) | `MeshLambertNodeMaterial.colorNode`/`opacityNode` + `Discard()` |
| aircraft/uh60/model.js:128 | MeshDepthMaterial (alphaHash), `customDepthMaterial` (:211, 215) | hashed-alpha rotor shadow | FS `<common>`, `<alphatest_fragment>` (prepend) | same uniforms | `uh60rotor-depth-${plane}` (:136) | `castShadowNode` / `maskShadowNode` on the rotor NodeMaterial *(verify)* |
| ada/world/runway.js:32 | MeshStandardMaterial | procedural runway markings, rubber, edge bleaching | VS `<common>`, `<uv_vertex>`; FS `<common>`, `<map_fragment>` (append) | uNumbers (CanvasTexture), uRw | none | `colorNode` |
| ada/world/terrainMesh.js:39 | MeshStandardMaterial | farm fields, strata, wet sand, procedural bump from `dFdx`/`dFdy` | VS `<common>`, `<begin_vertex>`; FS `<common>`, `<color_fragment>`, `<normal_fragment_maps>` (append) | uDetail, uFarm, uGridRect; attr surf | none | `colorNode`, `normalNode` (`bumpMap`-style node) |

### 2.3 Global `ShaderChunk` overrides

| file:line | what | r187 TSL equivalent |
|---|---|---|
| world-sf/environment-atmosphere.js:214-311 (`patchAerialPerspective`, called from environment.js:35) | **overwrites** `fog_pars_vertex`, `fog_vertex`, `fog_pars_fragment`, `fog_fragment`, `tonemapping_fragment` for the whole page: every material with `fog: true` (all built-in lit materials and the fog-enabled ShaderMaterials) gets analytic aerial perspective (`sfAerial`) in linear HDR just before tone mapping; sun direction / colour / ambient baked as GLSL constants; `scene.fog` (THREE.Fog, environment.js:37) is a parameter block (near = haze, far = time, color.r/g = fog-bank state, environment.js:215-218) | `scene.fogNode` = a TSL function of `positionWorld`/`cameraPosition` returning the in-scattered colour and extinction (NodeMaterial applies fog before the output/tone-mapping step); uniforms instead of baked constants. The single largest port item: it touches every material |
| world-sf/terrain-material.js:247 | reads `ShaderChunk.lights_fragment_begin` to build the sun-visibility copy | see terrain above |
| world-sf/environment-clouds.js:58, environment-fogbank.js:162, ada/world/water.js:106, ada/world/clouds.js:61 | `UniformsUtils.merge([UniformsLib.fog, …])` | fog nodes are implicit on NodeMaterials (`fog: true`) |

No `ShaderLib` access.

### 2.4 Custom `ShaderMaterial` / `RawShaderMaterial`

| file:line | what | three chunks included | r187 TSL equivalent |
|---|---|---|---|
| world-sf/environment-atmosphere.js:91 | RawShaderMaterial (GLSL3): 192×128 sky-view LUT, ray-marched Rayleigh/Mie/ozone; rendered into a HalfFloat `WebGLRenderTarget` (:85) at :180-186 when the camera height changes (environment.js:224-229) | none | compute shader into a `StorageTexture`, or `QuadMesh` + render target |
| world-sf/environment.js:55 | sky dome `sf-sky` (LUT, sun disk, procedural clouds, fog-bank tint); follows the camera in `onBeforeRender` (:106) | common, logdepthbuf_*, tonemapping_fragment, colorspace_fragment | `MeshBasicNodeMaterial` with `colorNode`, or `scene.backgroundNode` |
| world-sf/environment.js:131-137 | the same shader into `PMREMGenerator.fromScene` → `scene.environment` | as above | `PMREMGenerator` (node version) or `pmremTexture()` of a cube render |
| world-sf/environment-clouds.js:63 | cloud layer at 6.2 km: domain-warped FBM, self-shadowing, discard; `SF_CLOUD_Q` define | common, fog_*, logdepthbuf_*, tonemapping_fragment, colorspace_fragment | `MeshBasicNodeMaterial` (`colorNode`, `opacityNode`, `Discard`) |
| world-sf/environment-fogbank.js:167 | Golden Gate fog bank: noise-displaced polar grid, culling by `gl_Position = vec4(0,0,2,1)`, ground softening from an R16F DataTexture | common, fog_*, logdepthbuf_*, tonemapping_fragment, colorspace_fragment | `positionNode` / `vertexNode` for the culling, `colorNode` |
| world-sf/airports_lights.js:145 | airport light sprites on `InstancedBufferGeometry` (:136-143): screen-space size from `uViewport`, directional beams, PAPI/flasher/wig-wag/beacon animation, own extinction, culling via `gl_Position` | common, logdepthbuf_*, tonemapping_fragment, colorspace_fragment | `SpriteNodeMaterial` or `MeshBasicNodeMaterial` with `instancedBufferAttribute`, `vertexNode` |
| world-sf/landmarks.js:24 | landmark glow `THREE.Points` (:56), `gl_PointSize`, round halo | common, logdepthbuf_* (no tone mapping / colour space) | `PointsNodeMaterial` with `sizeNode` (WebGPU points are 1 px; sized points are instanced quads) |
| aircraft/f16/model.js:100 | afterburner cones (flicker, shock diamonds) | common, logdepthbuf_* (no tone mapping / colour space) | `MeshBasicNodeMaterial`, additive |
| aircraft/f22/model.js:133 | afterburner plumes (Mach disks) | common, logdepthbuf_* (no tone mapping / colour space) | as above |
| ada/world/sky.js:39, water.js:124, clouds.js:70, runway.js:147 | Ada sky, water, billboard clouds (InstancedBufferGeometry), runway glow points | sky: tonemapping/colorspace; water: fog_*, tonemapping, colorspace; clouds: fog_*, colorspace; glow: none | as above |

Port note: the flame / plume / glow shaders include neither `tonemapping_fragment` nor `colorspace_fragment` (they write
linear values to the sRGB canvas); a NodeMaterial port applies the output transform by default and changes their look
unless `toneMapped = false` and the colour space are handled on purpose.

### 2.5 Reaches into three internals

| file:line | what | r187 WebGPU equivalent |
|---|---|---|
| world-sf/environment-shadows.js:22-45 | monkey-patches `shadow.getViewportCount`, `renderer.shadowMap.render`, `shadow.updateMatrices` of the `SunLight` shadow; reads/writes private `_matrices[1]`, `_cascadeData[1]` (far cascade every second frame, optional single cascade) | `SunShadowNode` (examples/jsm/lights) has its own cascade update; re-implement on its API (no `renderer.shadowMap.render` in WebGPURenderer) |
| world-sf/environment-shadows.js:47-62 | `renderer.properties.get(rt).__webglFramebuffer` / `.get(rt.texture).__webglTexture` + raw GL: detaches and deletes the shadow atlas' RGBA8 colour attachment (128 MB at 4096² × 2) | WebGPU shadow maps are depth-only render targets (r187 #34782): drop |
| world-sf/environment-shadows.js:70, 80-81 | `shadow._frameExtents.set(c, 1)`; `shadow.map.scissorTest` / `.scissor` to keep the far cascade on skip frames | re-implement with the node shadow's viewports |
| app/main.js:573-597 | per-mesh `intersectsFrustum` override: small casters skip the far cascade on phones/tablets (`sh.getFrustum(1)`, `getViewportCount()`) | depends on how `SunShadowNode` culls per cascade *(verify)* |
| app/main.js:803-810, 922-924 | shadow pacing: `shadowMap.autoUpdate` / `needsUpdate` | `light.shadow.autoUpdate` / `needsUpdate` (r187 ShadowNode honours `needsUpdate`, #34794, #35093) |
| world-sf/city_material.js:46-61 | anisotropy on the facade `DataArrayTexture` through raw GL (`__webglTexture`, `texParameterf`, `renderer.state.reset()`) | `texture.anisotropy` (sampler state, no re-upload) |
| app/main.js:489-490, core/gpu-textures.js:169-170 | `__webglTexture` / `__version` to see whether a texture is uploaded before releasing its image | no public equivalent: track uploads in the game (e.g. after `initTextureAsync`) |
| core/gpu-textures.js:98-106, 178 | overrides `Texture.needsUpdate` on instances; `mipmaps = []` after KTX2 upload | same (Texture API is shared) |
| core/gpu-meter.js:31-135 (attached in core/gpu-guard.js:125) | wraps the WebGL context (`bufferData`, `texImage2D/3D`, `compressedTexImage2D`, `texStorage2D/3D`, `generateMipmap`, `renderbufferStorage*`, deletes) to meter GPU memory per device budget | wrap `GPUDevice.createTexture` / `createBuffer` / `destroy`, or `renderer.info.memory` |
| core/gpu-guard.js:34, 125, 144, 205-214, 241-242, 270; core/telemetry.js:74 | `getContext()` (renderer string, context-loss events, `isContextLost`), `renderer.info.memory`, `setRenderTarget(null)` after a failed frame | `device.lost` promise; adapter info for the renderer string |
| world-sf/airports_props.js:263 | `renderer.extensions.has('WEBGL_multi_draw')` picks `BatchedMesh` or an instanced fallback | `BatchedMesh` works in WebGPURenderer, but WebGPU has no multi-draw: one `drawIndexed` per merged draw (877 at SFO). The node backend reports no `WEBGL_multi_draw` on WebGPU, so the instanced fallback is used there ([webgpu-port.md](webgpu-port.md) "Seams") |
| world-sf/environment-atmosphere.js:181-186 | `getRenderTarget`/`setRenderTarget`, `renderer.xr.enabled` toggle around the LUT render | `renderer.setRenderTarget` exists; compute alternative above |
| world-sf/city.js:118-123, 233-242, 420-430 | warm-up: 1×1 render target + `overrideMaterial` (colorWrite false) to force buffer uploads, shadow auto-update off meanwhile | `compileAsync` + `initTexture`; WebGPU uploads buffers at first draw |
| world-sf/environment.js:109, aircraft/a320neo/model.js:200-205 | `onBeforeRender` that moves/rescales objects (sky dome follows the camera; sprite minimum angular size) | `onBeforeRender` is still called by WebGPURenderer |
| avionics/index.js:96-102 | wraps `mesh.onBeforeRender` to note when a display was drawn | same |
| world-sf/landmarks.js:326 | compares with `Object3D.prototype.onBeforeRender` before merging meshes | same |
| world-sf/terrain.js:202, world-sf/airports_ground.js:88, world-sf/city_material.js:51, 66, ada/world/textures.js:32, 128; core/gpu-textures.js:117 | `renderer.capabilities.getMaxAnisotropy()` (texture anisotropy cap), `renderer.capabilities.maxTextureSize` (KTX2 / image downscale cap) | WebGPURenderer has no `capabilities`: `renderer.getMaxAnisotropy()`; texture size from `renderer.backend.device.limits.maxTextureDimension2D` *(verify)* |

### 2.6 Feature usage

| feature | where | r187 WebGPU / TSL equivalent |
|---|---|---|
| Logarithmic depth buffer | app/main.js:63; custom log-depth math in airports_ground.js:28-31 | `logarithmicDepthBuffer` or `reversedDepthBuffer` |
| Shadows: `SunLight` addon, 2 cascades in a 2×1 atlas, PCF, mapSize 4096 (preset), far 1600 m (500 m on one-cascade presets), bias −0.0003, normalBias 0.35, radius 1.5 | world-sf/environment.js:5, 143-197; economy in environment-shadows.js | `SunLight.registerNode( SunLightNode )` (r187 API), `SunShadowNode` |
| Fog / aerial perspective | world-sf/environment.js:37 + chunk overrides (2.3); airports_lights.js:172-173 own extinction; ada sky.js:80 plain `THREE.Fog` | `scene.fogNode` |
| PMREM / `scene.environment` | world-sf/environment.js:113-137 (sky shader, `fromScene(envScene, 0, 1, 1000)`, `environmentIntensity`); ada/world/sky.js:100-103 | node `PMREMGenerator` (WebGL fallback uses the WebGL PMREM, #34628) |
| CanvasTexture: cockpit displays | avionics/index.js:111 (all MFD/PFD/HUD canvases via avionics/core.js:217 `makeCanvas`), bound in app/main.js:627-635 (MeshBasicMaterial, toneMapped false, additive premultiplied HUD, polygonOffset) | `CanvasTexture` (uploaded with `copyExternalImageToTexture`); upload cost to re-measure |
| CanvasTexture: other | aircraft f16:47, f22:46, b737:55, 81, a320neo:47, 66, uh60:151; world-sf airports_signs:47, airports_extras:24, 181; ada textures/town/models/missions | same |
| InstancedMesh (`setColorAt`) | world-sf airports_ground 341-387, airports_extras 84-195, airports_props 236, 269, 413, landmarks 581, landmarks_traffic 73, city_trees 88, markers 42, 44, index.js:51; ada runway 124, trees 178, 201, models/airport 753 | supported |
| InstancedBufferGeometry + ShaderMaterial | world-sf/airports_lights.js:136; ada/world/clouds.js:48 | `instancedBufferAttribute()` in node materials |
| BatchedMesh | world-sf/airports_props.js:391 | supported |
| GLTFLoader + DRACOLoader + KTX2Loader + MeshoptDecoder (worker pool) | core/assets.js:8-15, 421-448; app/aircraft-lod.js:14, 158-159; texture policy plugin app/main.js:112 → core/gpu-textures.js:196 | same loaders; `KTX2Loader.detectSupportAsync(renderer)` (async with WebGPURenderer) |
| DataArrayTexture (city atlas), DataTexture (R16F fog-bank ground, terrain) | world-sf/city_material.js:30; environment-fogbank.js:107, 122; terrain-material.js:46; terrain.js:167, 227 | supported (`texture().depth()` for arrays) |
| Render targets | sky LUT (environment-atmosphere.js:85, HalfFloat RGBA, no depth); city warm-up (city.js:118); shadow atlas | `RenderTarget`; compute for the LUT |
| customDepthMaterial | aircraft/uh60/model.js:211, 215 | node shadow masks *(verify)* |
| MeshPhysicalMaterial | f16 canopy (model.js:195, specular, ior, premultipliedAlpha); f22 canopy (model.js:200, iridescence 260-520 nm), f22 HUD glass (:213); no transmission / clearcoat | `MeshPhysicalNodeMaterial` |
| alphaToCoverage | world-sf/landmarks.js:276 (`_clip` materials) | `alphaToCoverage` |
| alphaHash | aircraft/uh60/model.js:127 | `alphaHash` |
| forceSinglePass | aircraft uh60:100, f22:215, glass.js:14, b737:172, a320neo:183 | `forceSinglePass` |
| Sprites (SpriteMaterial) | aircraft f16:53-54, f22:272-273, b737:234-235, a320neo:195-196, uh60:224-225; ada models | `SpriteNodeMaterial` |
| Points with custom size | world-sf/landmarks.js:56; ada/world/runway.js:178 | `PointsNodeMaterial.sizeNode` |
| Post-processing, line materials, clipping planes, `material.precision` | none | – |

## 3. Verification of the upgrade

Measured on an M4 Max (Playwright Chromium, ANGLE/Metal) with `node tools/serve.mjs 5176 --assets-from`. Both three
versions were installed side by side (`node_modules/three-0186`, `node_modules/three-0187`) and opened through two
untracked copies of `index.html` whose import map points at one or the other, so every A/B ran the same game code on
the same server (the Draco/Basis/meshopt decoders, loaded by URL from `node_modules/three/`, are byte-identical in both).

### 3.1 Quality gate (`tools/perf/refshots.mjs`, 33 frozen-time shots)

Reference set and noise floor: two captures of the unchanged 0.186 build (noise SSIM 0.9950-1.0000; desktop Golden Gate
and phone downtown fail against themselves, which the noise floor absorbs). Pass rule (`ssim.py`): SSIM ≥ min(0.995,
noise SSIM − 0.002) and worst 64 px tile ≥ noise tile-min − 0.02.

| build | desktop (11) | tablet (11) | phone (11) | SSIM range | PSNR dB | changed px |
|---|---|---|---|---|---|---|
| 0.186 second capture (noise floor) | 10 | 11 | 10 | 0.9950-1.0000 | 41.8-103 | 0-0.66 % |
| 0.187, plain bump (827c4a1) | 5 | 8 | 10 | 0.9907-0.9986 | 34.0-44.2 | 0.25-16.3 % |
| 0.187 + env sun disk ×0.2 (3e0507a) | **9** | **10** | **11** | 0.9946-0.9997 | 43.5-56.9 | 0-0.66 % |
| diagnostic: + r186 PCF radius line (not committed; the 6 shadowed close-ups only) | 3/3 | 3/3 | – | 0.9986-0.9995 | 46.5-53.2 | 0-0.09 % |

- Plain bump: every shot shifts, the sky is identical, lit surfaces are 3-7/255 brighter and warmer. With
  `scene.environmentIntensity = 0` on both versions the difference disappears (0.1 % of pixels): it is the PMREM.
  A white probe sphere lit only by the environment map (linear float target) gives the diffuse environment light of an
  up-facing surface: 0.186 (0.054, 0.075, 0.111), 0.187 (0.100, 0.114, 0.144); toward the sun ×1.44 / 1.29 / 1.17,
  horizontal ×0.93-0.97, down ×0.78-0.87. With the sun disk removed from the env scene the up/sun-ward ratios are
  ×1.00-1.08: r187 keeps the energy of the sky's HDR sun disk (`uSunDisk`, up to 60000) in the rough levels.
- Calibrated (env scene sun disk ×0.2; 0.12 and 0.16 gave the same residuals): 30/33 PASS. The three FAILs are on the
  tile minimum only: desktop aircraft close-up 0.979 (0.980 needed), desktop LTFM ground 0.965 (0.974), tablet SFO
  ground 0.967 (0.979); heat maps put the difference inside and along the F-16's shadow and on its nozzle. Putting
  r186's PCF radius line back into three (diagnostic) makes all of them pass: the residual is r187's PCF radius fix
  (section 1). Phones have no shadows and pass 11/11.
- Sign-off (maintainer, 7 Dec 2026): r187's PCF radius fix is accepted as is; `shadow.radius` stays 1.5 (no art
  commit to restore r186's narrower vertical blur). The reference set for 0.187 (`.cache/perf-ref-0187`, also copied to
  the default `.cache/perf-ref`; not in git) is the 0.186 set with those three shots replaced by the calibrated 0.187
  captures (`.cache/perf-4a/cand-0187-cal`): desktop aircraft close-up (SSIM 0.9983, tile 0.979), desktop LTFM ground
  (0.9988, 0.965), tablet SFO ground (0.9988, 0.967). The 30 other shots keep their 0.186 images and the 0.186 noise
  floor (`noise.json`), so a later regression on them is still judged against r186; the three replaced shots have no
  noise pair of their own yet (take one with the `noise` command at the next quiet window).
- Outside the gate: looking into the sun across the bay at 60 m (F-22, desktop high, no noise floor for this view),
  calibrated 0.187 vs 0.186: SSIM 0.9944, worst tile 0.866, 1.2 % of pixels > 8/255, the glitter path slightly dimmer;
  plain 0.187: 3.7 % > 8/255, brighter. One scale cannot match r186 in both the rough and the near-mirror levels.
- Smoke run, all five aircraft (F-16C, F-22A, A320neo, 737-800, UH-60M) on both maps, chase + close-up + cockpit:
  no shader compile errors or page errors; the only warning (F-22 `iridescenceThicknessRange`) is fixed; the same
  number of linked programs as 0.186 per aircraft and map.
- Start-up JavaScript (esbuild bundle of the page, entry + modulepreload): 591 474 → 593 715 bytes gzip (+2.2 KB).

### 3.2 Performance

Method:
- Machine: the coordinator cleared it of other headless browsers, image generation and video work for this run.
  ioreg still showed 0-61 % GPU busy from other processes, sampled while the pages were parked.
- One Chromium at a time. Same server and game code; only the import map differs: untracked `perf-0186.html` /
  `perf-0187.html`. These are harness pages, not report pages.
- Settle before each pose: `--settle-draws 1000` (daa1fa1). Streaming must be idle: terrain in flight / pending 0,
  city queue empty, and no new textures / geometries / trees for 1.5 s. In addition, ≥ 90 % of the frames drawn in
  the last second (at least 3) must have main-pass draw calls (the shadow pass excluded) within 2 % of their median.
  Every pose settled (`idle true`). Main-pass draw calls of a pose agree between all four matrix runs, and between the
  two builds within ±1 (matrix sfo-ground 340-341, ab.mjs ist-peninsula 282 / 283).
- **ABBA device matrix** (`matrix.mjs`): 0.186, 0.187, 0.187, 0.186.
  - Profiles: `desktop-high` (1920×1080, high) and `phone-cpu4` (844×390 landscape, DPR 3, phone class, auto preset,
    4× CPU throttle), × SF / İstanbul, F-16.
  - Each run: 30 s of start-up, 30 s of flight, then the matrix's poses at 5 s each (SF 5, İstanbul 6, each with the
    cockpit).
  - Each build runs twice, so the **A/A difference between a build's two runs is the noise floor**, reported next to
    the A/B difference of the pair means. With n = 2 per build, this resolves only differences above roughly 10 %.
- **Interleaved A/B** (`ab.mjs`): both builds loaded in one browser, the inactive page parked. 6 rounds in random
  order, 3 s per window.
  - Desktop: high, 1920×1080.
  - "Phone-sized": `&device=phone`, 844×390, but DPR 1, no CPU throttle and no mobile emulation, so `auto` resolved to
    **ultra**. This is not the phone class; the device matrix is the phone measurement.
  - Poses: ground, a city view and the cockpit per map.
  - Caveat: the GPU means of ab.mjs (10-50 ms at 60 fps) mostly measure contention while pages swap, not frame cost.
    The device matrix's GPU ms per drawn frame (2-6 ms) is the better GPU number.
- Raw output: `.cache/perf-4a/out-final/` (`f-r18x-{1,2}.json`, `fab-*.json`) and `.cache/perf-4a/f-*.log`,
  `fab-*.log`. A first ABBA matrix on a loaded machine (GPU busy 18-100 %, desktop A/A up to ±30 %) is in
  `.cache/perf-4a/out/m-*.json`; it also showed no regression.

Device matrix, ms per drawn frame: the mean over a run's poses, and over its 30 s flight.

| profile · map | metric | 0.186 run 1 / 2 | 0.187 run 1 / 2 | A/A 0.186 | A/A 0.187 | A/B (pair means) |
|---|---|---|---|---|---|---|
| desktop-high · SF | poses CPU | 3.46 / 3.01 | 3.77 / 2.87 | 14 % | 27 % | +3 % |
| desktop-high · SF | flight CPU | 3.32 / 3.23 | 3.41 / 3.13 | 3 % | 9 % | ±0 % |
| desktop-high · SF | poses GPU | 5.76 / 5.82 | 6.13 / 5.77 | 1 % | 6 % | +3 % |
| desktop-high · SF | flight GPU | 5.15 / 5.08 | 5.15 / 4.97 | 1 % | 4 % | −1 % |
| desktop-high · İst | poses CPU | 2.95 / 2.15 | 2.73 / 2.62 | 31 % | 4 % | +5 % |
| desktop-high · İst | flight CPU | 2.95 / 2.74 | 2.96 / 2.95 | 7 % | 0 % | +4 % |
| desktop-high · İst | poses GPU | 5.65 / 5.32 | 5.31 / 5.20 | 6 % | 2 % | −4 % |
| desktop-high · İst | flight GPU | 4.83 / 4.83 | 4.67 / 4.81 | 0 % | 3 % | −2 % |
| phone-cpu4 · SF | poses CPU | 6.46 / 5.36 | 5.84 / 5.69 | 19 % | 3 % | −3 % |
| phone-cpu4 · SF | flight CPU | 6.33 / 5.58 | 6.02 / 5.24 | 13 % | 14 % | −5 % |
| phone-cpu4 · SF | poses GPU | 3.89 / 3.88 | 3.43 / 3.45 | 0 % | 1 % | **−11 %** |
| phone-cpu4 · SF | flight GPU | 2.54 / 2.49 | 2.30 / 2.29 | 2 % | 0 % | **−9 %** |
| phone-cpu4 · İst | poses CPU | 6.75 / 3.81 | 4.44 / 4.59 | 56 % | 3 % | −14 % |
| phone-cpu4 · İst | flight CPU | 5.89 / 4.56 | 5.26 / 4.93 | 25 % | 6 % | −2 % |
| phone-cpu4 · İst | poses GPU | 3.28 / 2.97 | 2.80 / 2.81 | 10 % | 0 % | −10 % |
| phone-cpu4 · İst | flight GPU | 2.48 / 2.47 | 2.30 / 2.30 | 0 % | 0 % | **−7 %** |

Device matrix, other metrics. Each cell gives the range over a build's two runs.

| profile · map | metric | 0.186 | 0.187 |
|---|---|---|---|
| desktop-high · SF | flight frame p50 / p95 ms, frames > 50 ms | 16.7 / 17.4-18.3, 1 | 16.7 / 17.4, 1 |
| desktop-high · SF | draw calls per drawn frame, flight; poses; programs | 496; 362; 70-71 | 496; 362-363; 70-71 |
| desktop-high · SF | start-up worst frame, > 50 ms frames, programs linked after start | 38-50 ms, 0, 5-7 | 32-49 ms, 0, 5-7 |
| desktop-high · İst | flight frame p50 / p95 ms, frames > 50 ms | 16.7 / 17.3-17.5, 1 | 16.7 / 17.4-17.5, 1 |
| desktop-high · İst | draw calls per drawn frame, flight; poses; programs | 411; 236; 63 | 411; 236; 63 |
| desktop-high · İst | start-up worst frame, > 50 ms frames | 29-32 ms, 0 | 27-29 ms, 0 |
| phone-cpu4 · SF | flight frame p50 / p95 ms, frames > 50 ms | 16.7 / 17.6, 1 | 16.7 / 17.6, 1 |
| phone-cpu4 · SF | draw calls per drawn frame, flight (30 fps pacing); poses; programs | 199; 204; 61 | 199; 204; 61 |
| phone-cpu4 · SF | start-up worst frame, > 50 ms frames | 96-101 ms, 6-7 | 93-105 ms, 5-7 |
| phone-cpu4 · İst | flight frame p50 / p95 ms, frames > 50 ms | 16.7 / 17.6, 1 | 16.7 / 17.6, 1 |
| phone-cpu4 · İst | draw calls per drawn frame, flight (30 fps pacing); poses; programs | 159; 140; 54 | 159; 140; 54 |
| phone-cpu4 · İst | start-up worst frame, > 50 ms frames | 57-68 ms, 4 | 61-77 ms, 4-5 |
| desktop · SF / İst | GPU memory, mean over the poses (renderer meter) | 1654-1657 / 1228 MB | 1654-1656 / 1223 MB |
| phone · SF / İst | GPU memory, mean over the poses (renderer meter) | 304-305 / 225 MB | 298-302 / 220 MB |

Interleaved A/B (`ab.mjs`): medians over the 6 rounds (true medians, averaging the middle two). ab.mjs's own printed
summary takes the upper-middle value and so reads up to ×1.13.

| class · map | pose | CPU ms 0.186 → 0.187 (median per-round ratio) | GPU ms (ratio) | main-pass draws |
|---|---|---|---|---|
| desktop · SF | downtown-300 | 1.38 → 1.31 (×1.02) | 12.4 → 11.6 (×0.99) | 376 / 376 |
| desktop · SF | sfo-ground | 1.29 → 1.27 (×1.01) | 12.4 → 11.7 (×0.98) | 340 / 340 |
| desktop · SF | cockpit | 1.35 → 1.35 (×1.01) | 49.6 → 48.3 (×0.97) | 281 / 281 |
| desktop · İst | ist-ltfm-ground | 1.12 → 1.15 (×1.03) | 10.8 → 10.3 (×0.96) | 216 / 216 |
| desktop · İst | ist-peninsula | 0.86 → 0.97 (×1.06) | 11.7 → 11.5 (×0.96) | 296 / 296 |
| desktop · İst | ist-cockpit | 1.09 → 1.13 (×1.01) | 44.0 → 41.8 (×1.00) | 151 / 151 |
| phone-sized, ultra · SF | downtown-300 | 1.23 → 1.23 (×1.07) | 11.7 → 10.8 (×0.94) | 314 / 314 |
| phone-sized, ultra · SF | sfo-ground | 1.21 → 1.19 (×0.98) | 10.1 → 10.3 (×1.02) | 309 / 309 |
| phone-sized, ultra · SF | cockpit | 1.35 → 1.25 (×0.99) | 29.2 → 26.4 (×0.89) | 258 / 258 |
| phone-sized, ultra · İst | ist-ltfm-ground | 0.97 → 1.05 (×1.10) | 9.5 → 9.2 (×0.97) | 202 / 202 |
| phone-sized, ultra · İst | ist-peninsula | 1.04 → 1.06 (×1.05) | 10.0 → 9.2 (×0.91) | 282 / 283 |
| phone-sized, ultra · İst | ist-cockpit | 1.21 → 1.16 (×1.05) | 27.8 → 26.1 (×0.92) | 125 / 125 |

Reading:
- **CPU: no regression detectable at this resolution.**
  - In the device matrix every CPU A/B difference lies inside the A/A noise floor of that cell (0-56 % per build;
    differences under ~10 % are not resolvable with n = 2).
  - Pooling all 72 interleaved ab.mjs rounds gives a CPU ratio geomean of ×1.018 (41 rounds up, 27 down). That is
    about +2 % or +0.02 ms per frame, not significant.
  - Desktop İstanbul flight (+4 %, both 0.187 runs ≥ both 0.186 runs) is the only cell worth re-measuring if anyone
    cares about 0.1 ms.
- **GPU: 0.187 is cheaper on the phone class.** GPU ms per drawn frame is 7-11 % lower, with an A/A of 0-2 % in three
  of the four cells (poses İstanbul 10 %). On desktop the difference is within noise (−4 to +3 %).
  - The likely cause is r187's PMREM lookup: one `textureLod` on a cube map instead of the CubeUV atlas's
    two-sample blend. This is not separately verified.
- Draw calls and programs are equal per pose within ±1; texture and geometry counts vary run to run with streaming;
  GPU memory is 0-5 MB lower on 0.187 (pair means).
- The cockpit draw-call swings reported by another session are absent here once settled. ab.mjs's old `calls` column
  was a one-frame snapshot that includes the shadow pass, which the game forces every 2 s.
