// The node path's "three" (gpu.html / ada-gpu.html import maps; docs/perf/webgpu-port.md): three.webgpu.js plus inert
// stand-ins for the few WebGL-only names it does not export, so modules that are not ported yet still load. Every module
// imports `* as THREE from 'three'`; with three.webgpu.js alone, THREE.ShaderChunk (terrain-material.js at module load),
// THREE.UniformsLib / UniformsUtils (clouds, fog bank, Ada water / clouds) were undefined and threw before the game
// started. Their materials are replaced on this path anyway (src/core/node-backend.js: the ported TSL material, else a
// fallback), so the GLSL they build from these stand-ins is never compiled.
// The default page (index.html → three.module.js) never loads this file. Addons importing 'three/webgpu' / 'three/tsl'
// get the same module instances (the import map points both at the build files this module re-exports).
export * from 'three/webgpu';
import { Color } from 'three/webgpu';

/** Any chunk name reads as an empty string (only ever spliced into GLSL that the node path does not compile). */
export const ShaderChunk = new Proxy({}, { get: (t, k) => (typeof k === 'string' ? (k in t ? t[k] : '') : undefined) });
export const ShaderLib = {};
export const UniformsLib = {
  fog: { fogDensity: { value: 0.00025 }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogColor: { value: new Color(0xffffff) } },
};
function cloneUniforms(src) {
  const dst = {};
  for (const u in src) {
    dst[u] = {};
    for (const p in src[u]) {
      const v = src[u][p];
      dst[u][p] = v && (v.isColor || v.isMatrix3 || v.isMatrix4 || v.isVector2 || v.isVector3 || v.isVector4 || v.isTexture || v.isQuaternion)
        ? (v.isRenderTargetTexture ? null : v.clone()) : Array.isArray(v) ? v.slice() : v;
    }
  }
  return dst;
}
function mergeUniforms(list) {
  const out = {};
  for (const u of list) Object.assign(out, cloneUniforms(u));
  return out;
}
export const UniformsUtils = { clone: cloneUniforms, merge: mergeUniforms };
