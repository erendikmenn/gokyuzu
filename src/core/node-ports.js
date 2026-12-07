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
export const nodeEnv = { depth: 'reversed', api: 'webgpu' };

/**
 * registerPort(test, factory, label): test = exact key string, RegExp on the key, or fn(material, key) → bool;
 * factory(material, key, convert) → NodeMaterial (built by three, then dropped: pipeline state stays the source
 * material's). convert(material) = three's own conversion (a built-in material's node twin with every property copied):
 * the starting point for a patched built-in.
 */
export function registerPort(test, factory, label = String(test)) { ports.push({ test, factory, label }); }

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
