// Renderer backend adapter (phase 4b of the three.js migration, docs/perf/webgpu-port.md). One object that hides what
// differs between the default WebGLRenderer and three's WebGPURenderer (the "node path": TSL materials, WebGPU with
// three's WebGL2 backend as fallback), for main.js, the GPU guard, the texture policy and the performance probe.
//
// Pages: index.html / ada.html load three.module.js and always draw with WebGLRenderer, exactly as before (this module
// only wraps it). gpu.html / ada-gpu.html load three.webgpu.js (import map "three" → src/core/three-node.js) through
// src/core/node-entry.js, which registers the node backend here before the app starts:
//   gpu.html                    WebGPURenderer on WebGPU; three falls back to its WebGL2 backend without navigator.gpu
//                               or an adapter (?renderer=webgpu is the same)
//   gpu.html?renderer=webgl2n   WebGPURenderer forced onto its WebGL2 backend (the node path on WebGL2)
// The two three builds never load together (separate import maps). This module imports no three and no TSL itself, so
// the default page's bundle (tools/build/bundle.mjs) never pulls three.webgpu.js in.
//
// Backend = {
//   kind       'webgl' (WebGLRenderer) | 'webgpu' | 'webgl2n' (WebGPURenderer, as requested)
//   api        'webgl' | 'webgpu'   the GPU API actually in use (a webgpu request may end on WebGL2)
//   isNode     WebGPURenderer (TSL materials)
//   depth      'log' | 'reversed' | 'standard'   the depth buffer mode
//   renderer
//   programCount()      linked programs (WebGL) | shader modules (node: info.memory.programs counts vertex and fragment
//                       stages separately, not comparable with WebGL; only its changes are used: pre-warm, `pc`)
//   drawCalls()         draw calls of the last render (WebGL info.render.calls = node info.render.drawCalls)
//   textureReady(tex)   uploaded at its current version
//   gl()                the WebGL2 context, null on WebGPU (meter, renderer string, dev fields)
//   maxTextureSize()
//   onLost(fn)          context / device lost → fn({ api, reason, message }) (node only; the WebGL path keeps gpu-guard's events)
//   createGpuTimer(glTimer)  card-time.js's GPU timer ({ kind, begin, end, poll, busy, reset }) or null; glTimer =
//                       card-time.js's createGlTimer(gl) (EXT_disjoint_timer_query_webgl2), used wherever the API is WebGL2
//   devFields()         { rb, dz } for the `dev` beacon (CONTRACTS-SF.md §11)
// }
import { detectDevice } from './gpu-device.js';
import { switchedOff } from './switches.js';

/** Renderer asked for by the page and the query: 'webgl' on the default pages, 'webgpu' | 'webgl2n' on the node pages. */
export function rendererRequest(params, THREE) {
  if (!THREE || typeof THREE.WebGPURenderer !== 'function') {
    const r = params && params.get('renderer');
    if (r && r !== 'webgl') console.info(`[renderer] ?renderer=${r} needs the node page (gpu.html / ada-gpu.html); drawing with WebGLRenderer`);
    return 'webgl';
  }
  return params && params.get('renderer') === 'webgl2n' ? 'webgl2n' : 'webgpu';
}

let nodeFactory = null;
/** node-entry.js: the node backend's constructor (only node pages have it). */
export function setNodeBackendFactory(f) { nodeFactory = f; }

/** WebGPURenderer backend (async: device / context creation). opts: { request, antialias, powerPreference, timestamps }. */
export async function createNodeBackend(opts) {
  if (!nodeFactory) throw new Error('node backend not registered (open the node page: gpu.html / ada-gpu.html)');
  return nodeFactory(opts);
}

/**
 * three r187 asks the context for five pixel-store values (copyTextureToTexture, partial texture uploads) when it has no record
 * of them, and state.reset() empties that record right after writing 0 to all five. Chrome answers such a question only once the
 * graphics process has worked through every command before it: with a busy card that is whole frames. The block encoder resets the
 * state after every terrain tile, so flying over a city stood still again and again: 60 ms on an M4, up to 133 ms
 * on a Radeon. After a reset the five zeros are put on record (they are the values in force; nothing waits).
 */
export function keepUnpackRecord(renderer) {
  const state = renderer.state, gl = renderer.getContext && renderer.getContext();
  if (!state || !state.reset || !state.pixelStorei || !gl) return;
  const names = [gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_IMAGES], reset = state.reset;
  const record = () => { for (const n of names) state.pixelStorei(n, 0); };
  state.reset = function () { reset.apply(this, arguments); record(); };   // (renderer.resetState() comes through here too)
  record();
}

/**
 * `flat` varyings (the terrain's tile and layer, a building's seed) take their value from the last corner of a triangle in OpenGL, from the
 * first in Direct3D and Metal, and the browser makes up for it in every draw: a geometry shader on Windows (ANGLE, D3D11), index buffers
 * written anew by a compute pass on Apple devices. All our flat values are the same at the three corners, so the first one will do. False:
 * the browser cannot be told (Firefox).
 */
export function firstVertexFlat(gl) {
  try {
    const ext = gl.getExtension('WEBGL_provoking_vertex');
    if (!ext) return false;
    ext.provokingVertexWEBGL(ext.FIRST_VERTEX_CONVENTION_WEBGL);
    return true;
  } catch { return false; }
}

/**
 * make() → a renderer with a live context. Safari can hand out a context that is already lost, on a quick reload before its graphics
 * process has let go of the last page's (gfx-rs/wgpu#11230, seen on iPads); three then throws while it asks for the limits and the game
 * never started. Each try makes a new canvas, and so a new context. The last failure is thrown.
 */
export async function startRenderer(make, { tries = 4, wait = 250, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let i = 1; ; i++) {
    let renderer = null, error = null;
    try { renderer = make(); if (!renderer.getContext().isContextLost()) return renderer; } catch (e) { error = e; }
    if (i >= tries) { if (renderer) return renderer; throw error; }   // (lost all the same: the guard sees it and says so)
    await sleep(wait * i);
  }
}

/** The default WebGLRenderer, wrapped (every method reads what the callers read before). */
export function wrapWebGL(renderer) {
  keepUnpackRecord(renderer);
  if (new URLSearchParams(globalThis.location?.search).get('flat') !== 'last' && !switchedOff('flat', detectDevice())) firstVertexFlat(renderer.getContext());   // (?flat=last: as before, A/B)
  const logDepth = !!(renderer.capabilities && renderer.capabilities.logarithmicDepthBuffer);
  const reversed = !!(renderer.capabilities && renderer.capabilities.reversedDepthBuffer);   // (?depth=rz)
  return {
    kind: 'webgl', api: 'webgl', isNode: false, renderer,
    depth: reversed ? 'reversed' : logDepth ? 'log' : 'standard',   // (the names of src/core/node-depth.js)
    programCount() { const p = renderer.info && renderer.info.programs; return p ? p.length : 0; },
    drawCalls() { return renderer.info.render.calls; },
    textureReady(t) { const p = renderer.properties.get(t); return !!p.__webglTexture && p.__version === t.version; },
    gl() { return renderer.getContext(); },
    maxTextureSize() { return renderer.capabilities.maxTextureSize; },
    onLost() {},
    createGpuTimer(glTimer) { return glTimer ? glTimer(renderer.getContext()) : null; },
    devFields() { return { rb: 'gl', dz: reversed ? 'r' : logDepth ? 'l' : 's' }; },
  };
}
