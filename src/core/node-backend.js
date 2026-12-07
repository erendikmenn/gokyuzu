// The node path's backend (src/core/renderer-backend.js has the interface; docs/perf/webgpu-port.md): three's
// WebGPURenderer on WebGPU, or on its WebGL2 backend (forced with ?renderer=webgl2n, or three's own fallback when the
// browser has no WebGPU adapter). Node-only (imports three.webgpu.js and TSL); loaded by src/core/node-entry.js.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { vec3, float, fog } from 'three/tsl';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { findPort, materialKey, nodeEnv } from './node-ports.js';

// r187: a light class needs its node implementation registered before WebGPURenderer can light with it
SunLight.registerNode(SunLightNode);

const told = new Set();
function tellOnce(key, text) { if (told.has(key)) return; told.add(key); console.info(`[node] ${text}`); }
const BASE_OBC = THREE.Material.prototype.onBeforeCompile;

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
        if (nm) { stats.ported++; return nm; }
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
 * createNodeBackend({ request: 'webgpu' | 'webgl2n', antialias, powerPreference, timestamps }) → Backend.
 * timestamps: track GPU timestamp queries (perf telemetry / tools); off otherwise (every pass would write two queries).
 */
export async function createNodeBackend({ request = 'webgpu', antialias = true, powerPreference = 'high-performance', timestamps = false } = {}) {
  const forceWebGL = request === 'webgl2n';
  // Depth: both flags. The WebGPU backend keeps reversed-Z (log depth is then switched off by three); the WebGL2 backend
  // keeps reversed-Z only with EXT_clip_control, and three falls back to the logarithmic buffer without it (r187
  // Renderer.init: the backend clears reversedDepthBuffer first, the renderer drops log depth only if reversed survived).
  const renderer = new THREE.WebGPURenderer({ antialias, powerPreference, forceWebGL, reversedDepthBuffer: true, logarithmicDepthBuffer: true, trackTimestamp: !!timestamps });
  await renderer.init();
  const be = renderer.backend;
  const api = be.isWebGPUBackend ? 'webgpu' : 'webgl';
  // WebGL2 backend: three's own timer queries would collide with perf-telemetry's EXT_disjoint_timer_query timer (one
  // TIME_ELAPSED query at a time): off; the GL timer is used there
  if (api === 'webgl') be.trackTimestamp = false;
  const depth = renderer.reversedDepthBuffer ? 'reversed' : renderer.logarithmicDepthBuffer ? 'log' : 'standard';
  const gl = api === 'webgl' ? be.gl : null;
  const maxTex = api === 'webgpu' ? (be.device && be.device.limits.maxTextureDimension2D) || 8192 : gl.getParameter(gl.MAX_TEXTURE_SIZE);
  Object.assign(nodeEnv, { depth, api });   // (facts for the ports)
  const stats = { ported: 0, fallback: 0 };
  hookLibrary(renderer, stats);

  // WebGL-API stand-ins read by modules that are not ported yet (texture anisotropy / size caps, the BatchedMesh switch).
  // Seams to remove as the callers move to the backend (docs/perf/webgpu-port.md "Seams").
  if (!renderer.capabilities) renderer.capabilities = { getMaxAnisotropy: () => renderer.getMaxAnisotropy(), maxTextureSize: maxTex, logarithmicDepthBuffer: depth === 'log' };
  if (!renderer.extensions) renderer.extensions = { has: (n) => n === 'WEBGL_multi_draw' };   // BatchedMesh draws natively here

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
     * not a range fog: until the fog node is ported the node path draws without fog (fog(output, 0) = output). */
    prepareScene(scene) { scene.fogNode = fog(vec3(0), float(0)); },
  };
}
