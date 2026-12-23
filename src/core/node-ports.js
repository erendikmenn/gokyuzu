// Registry of the ported materials of the node path (WebGPURenderer + TSL, docs/perf/webgpu-port.md). Node-only: the
// factories that register here import 'three/tsl'; the default page never loads this module.
//
// A port replaces one kind of WebGL material (a ShaderMaterial, or a built-in material with an onBeforeCompile patch)
// at the moment three converts it for the node renderer (renderer.library.fromMaterial, wrapped in node-backend.js).
// The game's modules keep building and updating their WebGL materials unchanged; the factory returns a NodeMaterial
// that reads the source material's uniforms through materialReference('uniforms.<name>.value') (per material: three
// shares one built graph between materials with the same cache key, so a factory must never capture one material's
// uniform objects), or shared uniform() nodes for page-wide values.
//
// Key of a material: material.userData.nodeKey, else its customProgramCacheKey() when the module defines one, else its
// name. Any JS-side branch inside a factory (defines, quality variants) must be part of the source material's
// customProgramCacheKey(), or two variants share one graph. three's cache key leaves `name` and `userData` out: two
// built-in materials keyed by name only, with equal properties and the same patch source, share one graph as well.

const ports = [];
/** The running backend's facts for factories (set by node-backend.js after init): depth mode, GPU API. */
export const nodeEnv = { depth: 'reversed', api: 'webgpu', sceneFog: null, shadowEconomy: null };
// (sceneFog(scene) → fog node for scene.fogNode, set by an app's ports: node-backend.js prepareScene;
// shadowEconomy(renderer, sun) → the sun's shadow economy, read by shared modules as renderer.nodeEnv.shadowEconomy)

/**
 * registerPort(test, factory, label, { refresh, shared }): test = exact key string, RegExp on the key, or
 * fn(material, key) → bool; factory(material, key, convert) → NodeMaterial (built by three, then dropped: pipeline state
 * stays the source material's). convert(material) = three's own conversion (a built-in material's node twin with every
 * property copied): the starting point for a patched built-in.
 *
 * refresh (per key, never per instance; node-backend.js "Refresh"): when three re-reads the draw's object-group
 * uniforms (the materialReference values) and uploads them:
 *   'frame' (default): every frame. For uniforms that change every frame (uTime), or values the material snapshot
 *     cannot see (a reference() to a holder object outside the material's uniforms).
 *   'observe': three's own change tracking (matrix, geometry, lights, built-in material properties) plus a snapshot
 *     of the source material's `uniforms` and `userData.uniforms` (numbers, vectors / colours / matrices, textures by
 *     identity and version), taken once per material per render: a draw refreshes in the frame one of them changed.
 * shared: names of uniforms whose holder object is the same for every material of the key and that the factory reads
 *   with .setGroup(renderGroup) (refreshed once per render by three's SHARED refresh, not per draw): left out of the
 *   snapshot. A material of the key with a different holder object is reported on the console (development).
 */
export function registerPort(test, factory, label = String(test), { refresh = 'frame', shared = [] } = {}) {
  ports.push({ test, factory, label, refresh, shared });
}

/**
 * Bindings epoch: a module that recreates GPU resources the draws bind (e.g. the sun's shadow-map targets) without a
 * change three's observer sees calls invalidateBindings(); every draw takes a full refresh once afterwards.
 */
export const refreshState = { epoch: 0, seen: 0, bumps: 0 };   // (bumps: epochs the draws have seen, for the tally)
export function invalidateBindings() { refreshState.epoch++; }

const SCALARS = ['side', 'transparent', 'opacity', 'blending', 'depthWrite', 'depthTest', 'depthFunc', 'toneMapped', 'alphaTest',
  'alphaToCoverage', 'premultipliedAlpha', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'forceSinglePass',
  'colorWrite', 'vertexColors', 'fog', 'wireframe', 'name'];
/** A new node material carrying the source's pipeline / output flags (fog as the source has it; lights off). */
export function withSource(nm, m) {
  for (const k of SCALARS) if (k in m) nm[k] = m[k];
  nm.lights = false;
  return nm;
}

const PROTO_KEY = (m) => Object.getPrototypeOf(m).customProgramCacheKey;
export function materialKey(m) {
  if (m.userData && m.userData.nodeKey) return m.userData.nodeKey;
  if (m.customProgramCacheKey && m.customProgramCacheKey !== PROTO_KEY(m)) {
    try { const k = m.customProgramCacheKey(); if (k) return String(k); } catch { /* fall through */ }
  }
  return m.name || '';
}

export function findPort(m, key = materialKey(m)) {
  for (const p of ports) {
    const t = p.test;
    if (typeof t === 'string' ? t === key : t instanceof RegExp ? t.test(key) : t(m, key)) return p;
  }
  return null;
}

export const portCount = () => ports.length;

// ---- object ports -----------------------------------------------------------------------------------------------
// For a draw that has no node-material equivalent on the same object type: THREE.Points with a per-vertex size
// (gl_PointSize) draws 1-px points on WebGPURenderer; sized points are an instanced Sprite with a PointsNodeMaterial.
// The module tags the object (object.userData.nodeObject = key) and keeps it and its geometry; node-backend.js stops
// drawing it (isPoints / isMesh switched off on the instance; its children still render) and adds the factory's
// replacement as a child (identity transform, so it follows the original's transform and visibility). The
// replacement should read the original's buffer attributes directly (instancedBufferAttribute(attr)), so the module's
// needsUpdate on them keeps working.
const objectPorts = new Map();
/** registerObjectPort(key, factory(object) → Object3D, label) */
export function registerObjectPort(key, factory, label = key) { objectPorts.set(key, { factory, label }); }
export function findObjectPort(o) {
  const k = o && o.userData && o.userData.nodeObject;
  return (k && objectPorts.get(k)) || null;
}

// ---- 'observe' refresh: the source material's uniform snapshot (node-backend.js installRefreshPolicy) ------------------
// watchVersion(material, renderId, skip) → a number that moves when a value of material.uniforms / userData.uniforms
// changed (re-snapshot once per material per renderId; names in `skip` left out). Compared: numbers / booleans / strings
// by value, objects with equals() (vectors, colours, matrices) against a copy, textures by identity, version and
// dispose count (a late image or a KTX2 swap re-binds, also where a factory baked the texture into the graph; a render
// target's texture disposes through its target and is not counted), arrays by element, other objects (typed arrays
// included) by identity, i.e. an in-place edit of those is not seen. A replaced holder ({ value } object, or the
// uniforms object itself) re-snapshots.
const watched = new WeakMap();   // source material → { renderId, version, a, b, na, nb, entries }
const texDisposed = new WeakMap();   // texture → dispose count
const disposeCount = (t) => {
  let n = texDisposed.get(t);
  if (n === undefined) {
    texDisposed.set(t, n = 0);
    t.addEventListener('dispose', () => texDisposed.set(t, texDisposed.get(t) + 1));
  }
  return n;
};
function snapValue(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v.isTexture) return { t: v, ver: v.version, disp: disposeCount(v) };
  if (Array.isArray(v)) return v.map(snapValue);
  if (typeof v.equals === 'function' && typeof v.clone === 'function') return v.clone();
  return v;
}
function sameValue(s, v) {
  if (v === null || typeof v !== 'object') return s === v;
  if (v.isTexture) return s !== null && typeof s === 'object' && s.t === v && s.ver === v.version && s.disp === disposeCount(v);
  if (Array.isArray(v)) {
    if (!Array.isArray(s) || s.length !== v.length) return false;
    for (let i = 0; i < v.length; i++) if (!sameValue(s[i], v[i])) return false;
    return true;
  }
  if (typeof v.equals === 'function' && typeof v.clone === 'function') return s !== null && typeof s === 'object' && s.constructor === v.constructor && v.equals(s);
  return s === v;
}
const holderA = (m) => m.uniforms || null;
const holderB = (m) => (m.userData && m.userData.uniforms) || null;
const countKeys = (h) => { let n = 0; if (h) for (const k in h) n++; return n; };
function flatten(m, w, skip) {
  w.a = holderA(m); w.b = holderB(m);
  w.na = countKeys(w.a); w.nb = countKeys(w.b);
  w.entries = [];
  for (const h of [w.a, w.b]) {
    if (!h) continue;
    for (const k in h) {
      const u = h[k];
      if (skip.has(k) || !u || typeof u !== 'object' || !('value' in u)) continue;
      w.entries.push({ h, k, u, s: snapValue(u.value) });
    }
  }
}
export function watchVersion(m, renderId, skip) {
  let w = watched.get(m);
  if (!w) { w = { renderId, version: 0 }; flatten(m, w, skip); watched.set(m, w); return 0; }
  if (w.renderId === renderId) return w.version;
  w.renderId = renderId;
  const a = holderA(m), b = holderB(m);
  if (a !== w.a || b !== w.b || countKeys(a) !== w.na || countKeys(b) !== w.nb) {
    flatten(m, w, skip);
    return ++w.version;
  }
  let changed = false;
  for (const e of w.entries) {
    if (e.h[e.k] !== e.u) { flatten(m, w, skip); return ++w.version; }   // (a { value } holder replaced)
    const v = e.u.value;
    if (!sameValue(e.s, v)) { e.s = snapValue(v); changed = true; }
  }
  if (changed) w.version++;
  return w.version;
}
