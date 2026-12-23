// The node path's backend (src/core/renderer-backend.js has the interface; docs/perf/webgpu-port.md): three's
// WebGPURenderer on WebGPU, or on its WebGL2 backend (forced with ?renderer=webgl2n, or three's own fallback when the
// browser has no WebGPU adapter). Node-only (imports three.webgpu.js and TSL); loaded by src/core/node-entry.js.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial, NodeMaterialObserver } from 'three/webgpu';
import {
  vec3, vec4, float, fog, mix, context, renderOutput, output, reference, renderGroup, workingToColorSpace, rangeFogFactor,
  densityFogFactor,
} from 'three/tsl';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { findPort, findObjectPort, materialKey, nodeEnv, refreshState, watchVersion } from './node-ports.js';

// r187: a light class needs its node implementation registered before WebGPURenderer can light with it
SunLight.registerNode(SunLightNode);

const told = new Set();
// experimental switches of the node path (query string; development only)
const EXPERIMENTAL = { bundles: typeof location !== 'undefined' && new URLSearchParams(location.search).get('bundles') === '1' };
function tellOnce(key, text) { if (told.has(key)) return; told.add(key); console.info(`[node] ${text}`); }
const BASE_OBC = THREE.Material.prototype.onBeforeCompile;
const FULL = THREE.RenderObjectRefreshType.FULL;

/**
 * Fallback for a ShaderMaterial / RawShaderMaterial that has no port: a flat neutral colour (the source has no colour /
 * roughness / metalness a lit material could read). Pipeline state (side, blending, depth, transparency) stays the
 * source material's, so see-through effects stay see-through (faint).
 */
function fallbackMaterial(m) {
  const f = new MeshBasicNodeMaterial();
  f.colorNode = vec3(0.5, 0.5, 0.5);
  f.opacityNode = float(m.transparent ? 0.25 : 1);
  f.fog = false; f.lights = false;
  return f;
}

/**
 * A port reads the source material's uniforms with materialReference (object-group uniforms). three refreshes an
 * object's bindings only when its NodeMaterialObserver sees a change (object matrix, material properties, geometry);
 * it does not look into `uniforms` / `userData.uniforms`. So a uniform a module changes every frame on an object that
 * does not move kept the value of the object's last refresh: the cloud layer's uTime while parked (the "cloud time
 * state" SSIM outliers), terrain water and LOD morph, airport light blink, a spinning rotor on a parked helicopter.
 * A ported material's observer therefore asks for a full refresh every frame (the flag three's SunShadowNode addon
 * sets for its resized atlas bindings; object-port materials get it from three already, they carry node properties).
 * Trade-off: ported draws no longer skip the refresh as `object.static` / static render bundles would. Cost at
 * downtown-300 (314 draws): renderer.render 3.09-3.18 ms with, 3.14-3.23 ms without, i.e. within the noise.
 */
let tallyInPort = false;
function refreshEveryFrame(nm) {
  if (nm.setupObserver.refreshes) return nm;
  const setupObserver = nm.setupObserver;
  nm.setupObserver = function (builder) {
    const o = setupObserver.call(this, builder);
    tallyInPort = true;   // (refresh tally: who set the flag)
    o.hasNode = true;
    tallyInPort = false;
    return o;
  };
  nm.setupObserver.refreshes = true;
  return nm;
}

/**
 * registerPort(..., { refresh: 'observe' }) (node-ports.js): no per-frame full refresh; three's own change tracking plus
 * a snapshot of the source material's `uniforms` / `userData.uniforms` (node-ports.js watchVersion), taken once per
 * material per render (the observer is shared by every material of the key, the snapshot is per material): a value
 * that changed since a draw's last full refresh makes that draw refresh in full (installRefreshPolicy).
 */
function observeRefresh(nm, port, key) {
  if (nm.setupObserver.observes) return nm;
  const skip = new Set(port.shared || []);
  const setupObserver = nm.setupObserver;
  const sharedRef = {};   // name → holder object of the first material of the key
  nm.setupObserver = function (builder) {
    const o = setupObserver.call(this, builder);
    o.watchSkip = skip;
    o.watchShared = skip.size ? (m) => {
      // (development check: a render-group uniform is read once per render from one material of the key)
      for (const n of skip) {
        const h = (m.userData && m.userData.uniforms && m.userData.uniforms[n]) || (m.uniforms && m.uniforms[n]);
        if (!(n in sharedRef)) sharedRef[n] = h;
        else if (sharedRef[n] !== h) tellOnce(`shared:${key}:${n}`, `port ${port.label}: uniform ${n} is declared shared but "${key}" materials hold different objects (stale values, unless the first material is gone: a rebuilt map)`);
      }
    } : null;
    return o;
  };
  nm.setupObserver.observes = true;
  return nm;
}

/**
 * Refresh policy on top of three's per-draw decision (renderer._nodes.needsRefresh → NodeMaterialObserver.needsRefresh;
 * docs/perf/webgpu-port.md "Refresh"): FULL also when the bindings epoch (node-ports.js invalidateBindings, e.g. the
 * sun's shadow targets recreated or resized) moved since the draw's last full refresh. The epoch seen is kept on the
 * render object (also on a FULL three decided itself), so each draw refreshes once per bump.
 */
let policyWhy = '';   // (why the policy turned the last decision into FULL: read by the tally)
let policyInstalled = false;
export function installRefreshPolicy(renderer) {   // (exported for tests/renderer-backend.test.mjs)
  const nodes = renderer._nodes;
  if (policyInstalled) return;
  installInstancingRule();
  if (!nodes || typeof nodes.needsRefresh !== 'function') {
    console.warn('[node] renderer._nodes.needsRefresh not found (three changed?): refresh policy not installed, shadow-map bindings may go stale');
    return;
  }
  policyInstalled = true;
  const needsRefresh = nodes.needsRefresh;
  nodes.needsRefresh = (ro) => {
    policyWhy = '';
    // (both fields added to every render object at once, in one order: three's own code reads render objects on every
    // draw, and render objects of two hidden classes would make those reads polymorphic)
    if (ro.__refreshEpoch === undefined) { ro.__refreshEpoch = -1; ro.__watchVersion = -1; }
    let r = needsRefresh.call(nodes, ro);
    const o = ro.getMonitor();
    if (o.watchSkip !== undefined) {   // ('observe' ports)
      const m = ro.material;
      const v = watchVersion(m, nodes.nodeFrame.renderId, o.watchSkip);
      if (ro.__watchVersion !== v) {
        if (ro.__watchVersion === -1 && o.watchShared) o.watchShared(m);
        ro.__watchVersion = v;
        if (r !== FULL) { r = FULL; policyWhy = 'watch'; }
      }
    }
    const ep = refreshState.epoch;
    if (ro.__refreshEpoch === ep) return r;
    ro.__refreshEpoch = ep;
    if (r !== FULL) policyWhy = 'epoch';
    if (refreshState.seen !== ep) { refreshState.seen = ep; refreshState.bumps++; }
    return FULL;
  };
}

/**
 * Instanced meshes with DynamicDrawUsage instance buffers (city trees, street cars, mission markers): three's observer
 * gives them a FULL refresh on every draw (NodeMaterialObserver.hasDynamicInstancing), and Attributes.update re-uploads
 * a dynamic buffer on every FULL whatever its version, i.e. the whole instance buffer once per render pass, every frame.
 * Without that rule the observer's equals() decides, and it already compares instanceMatrix / instanceColor (identity
 * and version) and the morph texture version: a draw takes FULL, and the buffer its upload, in the frames where the
 * module called needsUpdate or replaced the attribute (a tree rebuild, moving cars), as on WebGLRenderer, which also
 * uploads on a version change only. Each render object (main pass, shadow pass) compares its own stored version, so a
 * draw culled or hidden in the frame of the change catches up when it is next drawn. Kept for object.static === true:
 * equals() is skipped for static objects, so three's rule is what refreshes them. Not covered: a static render bundle
 * (BundleGroup.static) with a dynamic instanced mesh in it would go stale (none today; see bundleStatic below).
 * Page-wide (prototype; shadow-pass materials have observers too).
 */
let instancingPatched = false;
export function installInstancingRule() {   // (exported for tests/renderer-backend.test.mjs)
  if (instancingPatched) return;
  const P = NodeMaterialObserver && NodeMaterialObserver.prototype;
  if (!P || typeof P.hasDynamicInstancing !== 'function') {
    console.warn('[node] NodeMaterialObserver.hasDynamicInstancing not found (three changed?): dynamic instanced meshes keep a full refresh every frame');
    return;
  }
  instancingPatched = true;
  const hasDynamicInstancing = P.hasDynamicInstancing;
  P.hasDynamicInstancing = function (object) { return object.static === true && hasDynamicInstancing.call(this, object); };
}

/**
 * Refresh tally (development, ?refreshstats=1): what three's per-draw refresh decision (NodeMaterialObserver.needsRefresh
 * through renderer._nodes.needsRefresh) returns, per material key and cause. FULL re-reads and uploads every binding
 * group of the draw (plus geometry and update-before nodes), SHARED only the render-group uniforms, NONE nothing:
 * FULL is where the node path's per-draw CPU goes (docs/perf/webgpu-port.md "Refresh"). Causes, in three's order:
 *   hasNode:nodes (the source material carries nodes), hasNode:port (refreshEveryFrame), hasNode:late (set during the
 *   build, i.e. a shadow node's _setupCascades), skinned, dynamic-instancing (static objects only, installInstancingRule),
 *   first, velocity, instances (an instanced mesh's instance buffers replaced or updated since the draw's last FULL),
 *   changed (equals(): matrix, material properties, geometry, lights, target switch, disposed attributes), epoch / watch
 *   (installRefreshPolicy: bindings epoch, an 'observe' port's uniform snapshot).
 * Passes: 'main' = renders to the canvas, 'rt' = renders into a render target (shadow maps, warm-up, RTT).
 * window.__nodeRefresh: reset(), read() → { renders, main: {full, shared, none}, rt: {…}, keys: { key: {…, causes} } }.
 * The cause is classified before three's call (firstInitialization() has a side effect). The tally sits on the per-draw
 * path: CPU timings of a ?refreshstats=1 run are not comparable with a normal run.
 */
let tallyInstalled = false;
function installRefreshTally(renderer) {
  const nodes = renderer._nodes;
  if (tallyInstalled || !nodes || typeof nodes.needsRefresh !== 'function') return;
  tallyInstalled = true;   // (one renderer per page: the prototype patch and window.__nodeRefresh are page-wide)
  // who sets observer.hasNode: an accessor on every observer (set up before any material is built)
  const setupObserver = NodeMaterial.prototype.setupObserver;
  NodeMaterial.prototype.setupObserver = function (builder) {
    const o = setupObserver.call(this, builder);
    let v = o.hasNode;
    o.__hnBy = v ? 'nodes' : '';
    Object.defineProperty(o, 'hasNode', {
      configurable: true, enumerable: true,
      get: () => v,
      set: (x) => {
        if (x && !v) o.__hnBy = tallyInPort ? 'port' : 'late';
        else if (x && v && !tallyInPort) o.__hnBy = `${o.__hnBy}+late`.replace('+late+late', '+late');
        v = x;
      },
    });
    return o;
  };
  const NAMES = ['none', 'shared', 'full'];
  let T;
  const reset = () => { T = { renders: 0, bumps0: refreshState.bumps, main: { full: 0, shared: 0, none: 0 }, rt: { full: 0, shared: 0, none: 0 }, keys: {} }; };
  reset();
  const keyOf = (m) => (m && (materialKey(m) || m.type)) || '?';
  const orig = nodes.needsRefresh.bind(nodes);
  nodes.needsRefresh = (ro) => {
    const o = ro.getMonitor();
    let cause = '';
    if (o.hasNode) cause = `hasNode:${o.__hnBy || 'nodes'}`;
    else if (o.hasAnimation) cause = 'skinned';
    else if (o.hasDynamicInstancing(ro.object)) cause = 'dynamic-instancing';
    else if (!o.renderObjects.has(ro)) cause = 'first';
    else if (ro.object.isInstancedMesh === true && ro.object.static !== true) {   // (read before three's call: equals() syncs these fields; static objects skip equals())
      const d = o.renderObjects.get(ro), obj = ro.object, ic = obj.instanceColor;
      if (d.instanceMatrix !== obj.instanceMatrix || d.instanceMatrixVersion !== obj.instanceMatrix.version
        || d.instanceColor !== ic || d.instanceColorVersion !== (ic !== null ? ic.version : null)) cause = 'instances';
    }
    const r = orig(ro);
    const main = renderer.getRenderTarget() === null;
    const pass = main ? 'main' : 'rt';
    const name = NAMES[r] || 'none';
    T[pass][name]++;
    const k = keyOf(ro.material);
    let e = T.keys[k];
    if (!e) e = T.keys[k] = { main: { full: 0, shared: 0, none: 0 }, rt: { full: 0, shared: 0, none: 0 }, causes: {} };
    e[pass][name]++;
    if (r === 2) {
      const c = `${pass}:${cause || policyWhy || (o.needsVelocity(renderer) ? 'velocity' : 'changed')}`;
      e.causes[c] = (e.causes[c] || 0) + 1;
    }
    return r;
  };
  // main-pass renders (frames) counted at the renderer
  const render = renderer.render;
  renderer.render = function (scene, camera) {
    if (renderer.getRenderTarget() === null) T.renders++;
    return render.call(this, scene, camera);
  };
  if (typeof window !== 'undefined') {
    window.__nodeRefresh = {
      reset,
      read() {
        const share = (p) => { const n = p.full + p.shared + p.none; return n ? +(p.full / n).toFixed(4) : 0; };
        return { ...JSON.parse(JSON.stringify(T)), fullShareMain: share(T.main), fullShareRt: share(T.rt), epochBumps: refreshState.bumps - T.bumps0 };
      },
    };
  }
  tellOnce('refreshstats', '?refreshstats=1: refresh tally on (window.__nodeRefresh.read())');
}

/**
 * BufferAttribute.onUpload on the node path. WebGLRenderer calls attribute.onUploadCallback once the data is on the GPU;
 * three r187's node backends never do (the WebGL2 backend's call is commented out). The city tiles free their JS
 * vertex / index arrays from that callback (city.js), so on the node path they stayed: 187 MB of attribute arrays at
 * downtown-300, the bulk of the node path's ~2x JS heap (581 vs 297 MB). The callback now runs after the first
 * upload, as in WebGLRenderer. The node backends still read the array's type after that (index format at draw time,
 * vertex format at pipeline creation), so an array the callback dropped is replaced by an empty one of the same type.
 */
function uploadCallbacks(renderer) {
  const attrs = renderer._attributes;
  if (!attrs || !attrs.update) return;
  const update = attrs.update.bind(attrs);
  // (three's Attributes.update: per buffer, i.e. interleaved attributes come through as their shared buffer; the
  // callback runs after three's memory accounting, which reads array.byteLength, so the GPU meter still counts them)
  attrs.update = (attribute, type) => {
    const fresh = (type === 1 || type === 2) && attrs.get(attribute).version === undefined;   // (AttributeType VERTEX / INDEX)
    update(attribute, type);
    if (!fresh || typeof attribute.onUploadCallback !== 'function') return;
    const T = attribute.array && attribute.array.constructor;
    attribute.onUploadCallback();
    // (as on WebGL, the module owns a freed attribute: a later needsUpdate uploads nothing, and CPU reads (raycast,
    // bounding boxes, a wireframe index) see an empty array here where WebGL would throw on null)
    if (!attribute.array && T) attribute.array = new T(0);
  };
}

/**
 * renderer.uploadGeometry(geometry): every vertex attribute and the index on the GPU now. WebGLRenderer uploads all of a
 * geometry's attributes at its first draw whatever the material reads; the node path only those the material's shader
 * reads. The city's warm-up draw (1x1 target, position-only override material) therefore left normals and the facade
 * attributes, and with them the tile's whole buffer (freed when its last part is uploaded), on the JS heap until the
 * tile was first drawn for real. Registered with three's geometry bookkeeping, so geometry.dispose() frees the buffers.
 */
function installUploadGeometry(renderer) {
  const geos = renderer._geometries, be = renderer.backend;
  if (!geos || !geos.attributes || !geos.initGeometry) return;
  renderer.uploadGeometry = (geo) => {   // (plain geometries: storage attributes are not vertex buffers here)
    if (!geos.has(geo)) geos.initGeometry(geo);
    for (const a of Object.values(geo.attributes)) if (!a.isStorageBufferAttribute && !a.isStorageInstancedBufferAttribute) geos.attributes.update(be.getBufferAttribute(a), 1);   // (AttributeType.VERTEX)
    if (geo.index) geos.attributes.update(geo.index, 2);   // (AttributeType.INDEX)
  };
}

/**
 * Wrap three's material conversion: a registered port (src/core/node-ports.js) builds the material; an unported
 * ShaderMaterial falls back to a flat material; an unported onBeforeCompile patch is dropped (three's own conversion of
 * the built-in material). Each unported kind says so once on the console.
 */
function hookLibrary(renderer, stats) {
  const lib = renderer.library;
  const convert = lib.fromMaterial.bind(lib);
  lib.fromMaterial = (m) => {
    if (!m || m.isNodeMaterial) return m;
    const key = materialKey(m);
    const port = findPort(m, key);
    if (port) {
      try {
        const nm = port.factory(m, key, convert);
        if (nm) { stats.ported++; return port.refresh === 'observe' ? observeRefresh(nm, port, key) : refreshEveryFrame(nm); }
      } catch (e) { console.warn(`[node] port ${port.label} failed for ${key || m.type}`, e); }
    }
    if (m.isShaderMaterial) {   // (RawShaderMaterial too)
      stats.fallback++;
      tellOnce(`s:${key}`, `not ported: ${m.type} "${key || '(unnamed)'}" → flat fallback material`);
      return fallbackMaterial(m);
    }
    if (m.onBeforeCompile !== BASE_OBC) tellOnce(`p:${key}`, `not ported: ${m.type} patch "${key || '(unnamed)'}" → three's stock node material`);
    return convert(m);
  };
}

let objectHooked = false, objectStats = null;
/**
 * Object ports (node-ports.js registerObjectPort): an object tagged userData.nodeObject is ported the moment it is
 * added to a parent: its own draw is switched off (instance flags) and the replacement becomes its child.
 */
function hookObjectPorts(stats) {
  objectStats = stats;
  if (objectHooked) return;
  objectHooked = true;
  const add = THREE.Object3D.prototype.add;
  THREE.Object3D.prototype.add = function (...objs) {
    const r = add.apply(this, objs);
    for (const o of objs) {
      const port = o && o.userData && !o.userData.__nodePorted && findObjectPort(o);
      if (!port) continue;
      o.userData.__nodePorted = true;
      try {
        const rep = port.factory(o);
        if (!rep) continue;
        o.isPoints = false; o.isMesh = false; o.isLine = false; o.isSprite = false;   // (the renderer skips it; children still render)
        add.call(o, rep);
        objectStats.ported++;
      } catch (e) { console.warn(`[node] object port ${port.label} failed`, e); }
    }
    return r;
  };
}

/** perf-telemetry GPU timer on WebGPU timestamp queries (kind 'wg'): sampled, never waited for. */
function createWgpuTimer(renderer) {
  let open = false, pending = false, value = -1, gen = 0, polls = 0;
  return {
    kind: 'wg',
    get busy() { return pending || open; },
    begin() { if (pending || open) return false; open = true; return true; },
    end() {
      if (!open) return;
      open = false; pending = true; value = -1; polls = 0;
      const g = ++gen;   // (a reset() meanwhile makes this result stale)
      // the queries of every pass since the last resolve are read back; the result is the sum of the last frame's
      // passes (the frame just submitted); mapAsync resolves on a later task, the frame never waits for it
      renderer.resolveTimestampsAsync('render').then((ms) => { if (g === gen) value = typeof ms === 'number' && ms >= 0 ? ms : -2; }, () => { if (g === gen) value = -2; });
    },
    poll() {
      if (!pending) return -1;
      if (value === -1) { if (++polls > 120) { pending = false; gen++; } return -1; }   // a result that never comes: start again
      pending = false;
      const v = value; value = -1;
      return v >= 0 ? v : -1;
    },
    reset() { open = false; pending = false; value = -1; gen++; },
  };
}

/**
 * WebGLRenderer applies tone mapping and the sRGB transfer in every material's fragment shader, skipped per material
 * by material.toneMapped = false (sky, clouds, glows, HUD and cockpit displays, plumes), and blends in sRGB.
 * WebGPURenderer instead renders into a linear framebuffer target and runs one output pass for everything
 * (needsFrameBufferTarget): toneMapped is ignored and the "unlit" materials come out ACES-greyed. This puts the
 * output transform back into the materials, per material, for renders to the canvas:
 *  - needsFrameBufferTarget is pinned to false (no intermediate target, no output pass; MSAA on the canvas);
 *  - renderer.contextNode is a context whose getOutput does renderOutput(toneMapped ? toneMapping : none, sRGB),
 *    the same hook three uses for XR layers (r187 XRManager);
 *  - renders into a render target (shadow maps, PMREM, RTT) swap back to the plain context: linear output there, as
 *    in WebGL. contextNode id is part of every render object's cache key, so the two never share a pipeline;
 *  - fog goes after the output transform, as WebGL's fog_fragment comes after tonemapping_ / colorspace_fragment
 *    (the linear fog colour mixed into the encoded colour: Ada's sky is matched to exactly that);
 *  - a port of GLSL that writes gl_FragColor without tonemapping_ / colorspace_fragment sets material.rawOutput = true
 *    (no output transform: the value goes to the canvas as written, as in WebGL);
 *  - a port can add its own after-output step (material.afterOutput(vec4Node, builder, fog) → vec4Node, fog = the
 *    scene fog's { color (output space), near, far, factor } nodes or null: GLSL that edits
 *    gl_FragColor after colorspace_fragment, e.g. Ada's cloud fog);
 *  - a Color background / clear colour is cleared with its output-space (sRGB) value, as WebGLBackground does.
 */
function installMaterialOutput(renderer) {
  const plain = renderer.contextNode;
  const fogParts = new WeakMap();
  // scene.fog in the output pass's terms: WebGL uploads fogColor in the output colour space (refreshFogUniforms,
  // getUnlitUniformColorSpace) and mixes it into the encoded colour, so the fog colour is converted here too
  const partsOf = (f) => {
    let p = fogParts.get(f);
    if (!p) {
      const ref = (name, type) => reference(name, type, f).setGroup(renderGroup);
      const color = workingToColorSpace(vec4(ref('color', 'color'), 1), renderer.outputColorSpace).rgb;
      const near = f.isFog ? ref('near', 'float') : null, far = f.isFog ? ref('far', 'float') : null;
      const factor = f.isFogExp2 ? densityFogFactor(ref('density', 'float')) : rangeFogFactor(near, far);
      p = { color, near, far, factor };
      fogParts.set(f, p);
    }
    return p;
  };
  const nodeMaterialOf = new WeakMap();   // builder → the node material being built (builder.material is the source)
  const getOutput = (outputNode, builder) => {
    const m = nodeMaterialOf.get(builder) || builder.material;
    const tm = m && m.toneMapped === false ? THREE.NoToneMapping : renderer.toneMapping;
    let out = outputNode;
    if (!(m && m.rawOutput === true)) {   // (rawOutput: a GLSL source without tonemapping_ / colorspace_fragment)
      out = renderOutput(outputNode, tm, renderer.outputColorSpace);
      out.premultipliedAlpha = !!(m && m.premultipliedAlpha);
    }
    const sceneFog = builder.scene && builder.scene.fog;
    const parts = sceneFog && (sceneFog.isFog || sceneFog.isFogExp2) ? partsOf(sceneFog) : null;
    if (m && m.fog === true && builder.fogNode) {
      if (builder.fogNode.beforeOutput) { /* applied by the stock fog slot, before this transform (see setupFog below) */ }
      else if (builder.scene && builder.scene.fogNode) { output.assign(out); out = vec4(builder.fogNode.toVar()); }   // (a custom fog node: as given)
      else if (parts) {
        // premultiplied output: WebGL fogs before premultiplying, i.e. the fog colour enters scaled by alpha
        const fc = m.premultipliedAlpha ? parts.color.mul(out.a) : parts.color;
        out = vec4(mix(out.rgb, fc, parts.factor), out.a);
      }
    }
    if (m && typeof m.afterOutput === 'function') out = m.afterOutput(out, builder, parts);
    return out;
  };
  // the flag rides on the function: three's getSharedContext() (shadow / RTT material builds) drops getOutput, and
  // with it the fog skip below
  getOutput.fogAfterOutput = true;
  getOutput.nodeMaterialOf = nodeMaterialOf;
  const screen = context({ ...plain.getFlowContextData(), getOutput });
  if (!protoPatched) {
    protoPatched = true;
    const fogAfter = (builder) => { const g = builder.context.getOutput; return g && g.fogAfterOutput ? g : null; };
    const setupOutput = NodeMaterial.prototype.setupOutput;
    NodeMaterial.prototype.setupOutput = function (builder, outputNode) {
      const g = fogAfter(builder);
      if (g) g.nodeMaterialOf.set(builder, this);
      return setupOutput.call(this, builder, outputNode);
    };
    const setupFog = NodeMaterial.prototype.setupFog;
    // a fog node flagged beforeOutput (SF aerial perspective: WebGL applies it in linear HDR before tone mapping)
    // keeps three's own slot: after the lighting, before premultiplied alpha and the output transform
    NodeMaterial.prototype.setupFog = function (builder, outputNode) {
      const before = builder.fogNode && builder.fogNode.beforeOutput === true;
      return fogAfter(builder) && !before ? outputNode : setupFog.call(this, builder, outputNode);
    };
  }
  Object.defineProperty(renderer, 'needsFrameBufferTarget', { configurable: true, get: () => false });
  renderer.contextNode = screen;
  const render = renderer.render.bind(renderer);
  // (the previous context is restored, not assumed: shadow maps render from inside a render, e.g. ShadowNode
  // updateBefore, and a render-target render can nest inside a screen render and the other way round)
  renderer.render = (scene, camera) => {
    const prev = renderer.contextNode;
    if (renderer.getRenderTarget() !== null) {
      renderer.contextNode = plain;
      try { render(scene, camera); } finally { renderer.contextNode = prev; }
      return;
    }
    renderer.contextNode = screen;
    const bg = scene.background;
    try {
      if (bg && bg.isColor) {
        // raw output-space numbers: Background clears with getRGB(working space)
        scene.background = bg.getRGB(new THREE.Color(), renderer.outputColorSpace);
        try { render(scene, camera); } finally { scene.background = bg; }
      } else if (!bg) {
        const cc = renderer._clearColor;   // (Color4) the renderer's clear colour, same treatment
        const keep = cc.clone();
        const o = cc.getRGB(new THREE.Color(), renderer.outputColorSpace);
        cc.setRGB(o.r, o.g, o.b, THREE.LinearSRGBColorSpace);
        try { render(scene, camera); } finally { cc.copy(keep); }
      } else render(scene, camera);
    } finally { renderer.contextNode = prev; }
  };
  // compileAsync is left as it is: a compile for a render target meanwhile would hold the plain context across its
  // awaits. Pre-warm compiles target the canvas, under the screen context like the frames that follow.
}
let protoPatched = false;

/**
 * createNodeBackend({ request: 'webgpu' | 'webgl2n', antialias, powerPreference, timestamps }) → Backend.
 * timestamps: track GPU timestamp queries (perf telemetry / tools); off otherwise (every pass would write two queries).
 */
export async function createNodeBackend({ request = 'webgpu', antialias = true, powerPreference = 'high-performance', timestamps = false } = {}) {
  const forceWebGL = request === 'webgl2n';
  // Depth: reversed-Z, else the logarithmic buffer. The WebGPU backend keeps reversed-Z; the WebGL2 backend keeps it only
  // with EXT_clip_control (r187: its init clears reversedDepthBuffer otherwise). Log depth is switched on right after
  // the backend's init (the chosen one or three's automatic fallback) when reversed-Z did not survive: three's own
  // rule for both flags drops log depth with a console warning on every WebGPU start.
  // ?depth=log (testing): reversed-Z off, i.e. the mode of a WebGL2 backend without EXT_clip_control (log depth; on
  // WebGPU too, where three then writes the logarithmic depth from the fragment stage)
  const forceLog = typeof location !== 'undefined' && new URLSearchParams(location.search).get('depth') === 'log';
  const renderer = new THREE.WebGPURenderer({ antialias, powerPreference, forceWebGL, reversedDepthBuffer: !forceLog, logarithmicDepthBuffer: false, trackTimestamp: !!timestamps });
  const logIfNotReversed = (backend) => {
    const init = backend.init.bind(backend);
    backend.init = async (r) => { await init(r); r.logarithmicDepthBuffer = !r.reversedDepthBuffer; };
    return backend;
  };
  logIfNotReversed(renderer.backend);
  if (renderer._getFallback) { const fb = renderer._getFallback; renderer._getFallback = (e) => logIfNotReversed(fb(e)); }
  // before init: the WebGL2 backend sizes the canvas context (antialias) from currentSamples, 0 while a framebuffer
  // target is needed
  installMaterialOutput(renderer);
  await renderer.init();
  // (safety net should the fallback hook above stop matching a later three: never plain depth)
  if (!renderer.reversedDepthBuffer && !renderer.logarithmicDepthBuffer) renderer.logarithmicDepthBuffer = true;
  const be = renderer.backend;
  const api = be.isWebGPUBackend ? 'webgpu' : 'webgl';
  // WebGL2 backend: three's own timer queries would collide with perf-telemetry's EXT_disjoint_timer_query timer (one
  // TIME_ELAPSED query at a time): off; the GL timer is used there
  if (api === 'webgl') be.trackTimestamp = false;
  // WebGPU has no single-component 8 / 16-bit vertex formats (three r187: "Vertex format not supported yet", and the
  // pipeline fails): such an attribute (e.g. the terrain's baked sun visibility, Uint8 normalized) is widened to float32
  // on its first upload, on this backend only (the module's own typed array is replaced on the attribute)
  if (api === 'webgpu' && be.attributeUtils) {
    const au = be.attributeUtils, create = au.createAttribute.bind(au);
    const SMALL = [Int8Array, Uint8Array, Int16Array, Uint16Array];
    au.createAttribute = (attribute, usage) => {
      // (vertex buffers only: index buffers come through here too, GPUBufferUsage.VERTEX = 0x20)
      const a = attribute && !attribute.isInterleavedBufferAttribute && (usage & 0x20) ? attribute : null;
      if (a && a.itemSize === 1 && a.normalized && SMALL.some((T) => a.array instanceof T)) {
        const s = a.normalized ? { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[a.array.constructor.name] : 1;
        const f = new Float32Array(a.array.length);
        for (let i = 0; i < f.length; i++) f[i] = s === 1 ? a.array[i] : Math.max(a.array[i] / s, -1);
        a.array = f; a.normalized = false;
        tellOnce('widen', 'single-component 8/16-bit vertex attributes widened to float32 (no such WebGPU vertex format)');
      }
      return create(attribute, usage);
    };
  }
  uploadCallbacks(renderer);
  installUploadGeometry(renderer);
  const depth = renderer.reversedDepthBuffer ? 'reversed' : renderer.logarithmicDepthBuffer ? 'log' : 'standard';
  const gl = api === 'webgl' ? be.gl : null;
  const maxTex = api === 'webgpu' ? (be.device && be.device.limits.maxTextureDimension2D) || 8192 : gl.getParameter(gl.MAX_TEXTURE_SIZE);
  Object.assign(nodeEnv, { depth, api });   // (facts for the ports)
  renderer.nodeEnv = nodeEnv;   // (for shared modules, which must not import node-only code: e.g. environment-shadows.js)
  const stats = { ported: 0, fallback: 0 };
  hookLibrary(renderer, stats);
  hookObjectPorts(stats);
  installRefreshPolicy(renderer);
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('refreshstats') === '1') installRefreshTally(renderer);

  // WebGL-API stand-ins read by modules that are not ported yet (texture anisotropy / size caps, the BatchedMesh switch).
  // Seams to remove as the callers move to the backend (docs/perf/webgpu-port.md "Seams").
  if (!renderer.capabilities) renderer.capabilities = { getMaxAnisotropy: () => renderer.getMaxAnisotropy(), maxTextureSize: maxTex, logarithmicDepthBuffer: depth === 'log' };
  // BatchedMesh: three's WebGL2 backend draws it with one multi-draw where the browser has WEBGL_multi_draw; WebGPU has
  // no multi-draw, so three issues one drawIndexed per merged draw (SFO's props batch: 877 per pass, in the view and in
  // the far shadow cascade). Without multi-draw the airport props take their InstancedBatch path (airports_props.js,
  // one InstancedMesh per part), as WebGLRenderer does in Firefox.
  if (!renderer.extensions) renderer.extensions = { has: (n) => api === 'webgl' && !!(be.extensions && be.extensions.has(n)) };

  // device / context lost: latched, so a subscriber that comes later (the GPU guard is created after loading starts)
  // still hears about a loss during loading
  const lostFns = [];
  let lost = null;
  const origLost = renderer.onDeviceLost;
  renderer.onDeviceLost = (info) => {
    try { origLost.call(renderer, info); } catch { /* ignore */ }
    lost = { api: (info && info.api) || api, reason: (info && info.reason) || '', message: (info && info.message) || '' };
    for (const fn of lostFns) { try { fn(lost); } catch (e) { console.error(e); } }
  };

  const kind = request;
  console.info(`[renderer] WebGPURenderer (${kind}) on ${api === 'webgpu' ? 'WebGPU' : 'WebGL2'}, depth ${depth}`);
  if (EXPERIMENTAL.bundles) tellOnce('bundles', '?bundles=1: render bundles are a stub in this build (backend.bundleStatic seam; static groups drawn as before)');
  return {
    kind, api, isNode: true, renderer, depth, stats,
    programCount() { return renderer.info.memory.programs || 0; },
    drawCalls() { return renderer.info.render.drawCalls; },
    textureReady(t) {
      const tx = renderer._textures;   // (private: wrapped here only; unknown = not ready)
      const d = tx && tx.data && tx.data.get ? tx.data.get(t) : null;
      // (three marks a texture initialised at its version also when it only bound the default texture: version 0, or an
      // incomplete image; WebGL's __webglTexture exists only after a real upload, so those count as not ready here)
      return !!(d && d.initialized && d.isDefaultTexture === false && t.version > 0 && d.version === t.version);
    },
    gl() { return gl; },
    maxTextureSize() { return maxTex; },
    onLost(fn) { lostFns.push(fn); if (lost) fn(lost); },
    get lost() { return lost; },
    createGpuTimer(glTimer) {
      if (api === 'webgpu') return renderer.backend.trackTimestamp && renderer.hasFeature('timestamp-query') ? createWgpuTimer(renderer) : null;
      return glTimer ? glTimer(gl) : null;
    },
    devFields() { return { rb: api === 'webgpu' ? 'wg' : 'wl', dz: depth[0] }; },
    /** SF game: its THREE.Fog is a parameter block for the WebGL aerial-perspective chunks (environment-atmosphere.js),
     * not a range fog. The app's ports register nodeEnv.sceneFog(scene) → fog node (SF: aerial perspective, flagged
     * beforeOutput); without one the node path draws without fog (fog(output, 0) = output). */
    prepareScene(scene) { scene.fogNode = nodeEnv.sceneFog ? nodeEnv.sceneFog(scene) : fog(vec3(0), float(0)); },
    /**
     * Seam for render bundles / meshlets (out of scope in phase 4b; docs/perf/webgpu-port.md "Out of scope"): a module
     * that builds a static group (city batches, landmark LODs, airport ground) may hand it here and add what comes
     * back. Today it returns the group unchanged; ?bundles=1 (experimental) only says so once on the console. A later
     * phase can wrap the group in three's BundleGroup on WebGPU here, without touching the callers.
     */
    bundleStatic(group) {
      if (EXPERIMENTAL.bundles) tellOnce('bundles', '?bundles=1: render bundles are a stub in this build (static groups drawn as before)');
      return group;
    },
  };
}
