// The first real draw of a thing, before anybody sees it. A program that is linked and a picture that is sent are not all of it: at the first
// draw three sends the vertices up, and the driver makes what belongs to this program with these vertices on this kind of picture. For the full
// aircraft all of that came in one frame, the first one that showed it: the change of camera that brought it into sight stood still for it.
// Here the things are drawn into a picture of 4 x 4 pixels of the frame's own kind (format, antialiasing, depth), a few a frame, with the scene's
// own lights: the same programs, nothing on the screen. WebGLRenderer with the frame's own target (float-depth-target.js) only.
import * as THREE from 'three';

const LAYER = 30, MOST = 8, BYTES = 2 << 20, MS = 3;
/** What the view draws of `root`, hidden parts too: not what is there for its shadow alone, nor the parts that only a common draw shows (rig-draw-batch.js:
 *  a program and vertices of their own that nobody needs). */
export function drawnParts(root, camera) {
  const out = [], joined = new Set();
  root.traverse((o) => { if (o.isBatchedMesh && o.settled) for (const p of o.settled()) joined.add(p); });
  root.traverse((o) => {
    if (joined.has(o)) return;
    if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.geometry && o.material && !o.userData.shadowProxy && (o.layers.mask & camera.layers.mask) !== 0) out.push(o);
  });
  return out;
}
/** Shows every instance of a batch: a hidden aircraft's are all left out, and a draw of nothing is not a first draw. → what hides them again */
function allShown(batch) {
  const out = [];
  batch._instanceInfo?.forEach((x, i) => { if (x.active && !x.visible) { out.push(i); batch.setVisibleAt(i, true); } });
  return () => { for (const i of out) batch.setVisibleAt(i, false); };
}
const weight = (g) => { let n = g.index ? g.index.array.byteLength : 0; const seen = new Set(); for (const a of Object.values(g.attributes)) { const x = (a.isInterleavedBufferAttribute ? a.data : a).array; if (x && !seen.has(x.buffer)) { seen.add(x.buffer); n += x.byteLength; } } return n; };

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {object} o
 * @param {THREE.Scene} o.scene     what everything is drawn in (its lights, fog and environment decide the programs)
 * @param {THREE.Camera} o.camera   the frame's camera
 * @param {() => THREE.WebGLRenderTarget | null} o.like   the target the frame is drawn into; none: nothing is done
 * @param {() => Promise} o.frame   the next frame, after the game has drawn it
 * @param {() => Promise} [o.done]  the first frame after the card is through with everything sent so far
 * @param {() => number} [o.now]
 */
export function createFirstDraw(renderer, { scene, camera, like, frame, done = frame, now = () => performance.now() }) {
  let tail = Promise.resolve(), busy = 0;
  const eye = camera.clone(false), stats = { parts: 0, frames: 0, ms: 0, most: 0 };
  eye.layers.set(LAYER);
  // geometry → the materials it was drawn with (with another one it is another first draw)
  const known = new WeakMap(), fresh = (o) => [].concat(o.material).some((m) => m && !known.get(o.geometry)?.has(m));
  const note = (o) => { let s = known.get(o.geometry); if (!s) known.set(o.geometry, s = new WeakSet()); for (const m of [].concat(o.material)) if (m) s.add(m); };
  // (what the driver makes at the first use of a program is by far the most of it, 5 to 60 ms: one such program a picture, and the next picture when the
  // card is through with it. They would pile up there and be felt all at once)
  const used = new WeakSet(), programs = (o) => [].concat(o.material).map((m) => m && renderer.properties.get(m).currentProgram).filter((p) => p && !used.has(p));
  const linked = (o) => [].concat(o.material).every((m) => { const p = m && renderer.properties.get(m).currentProgram; return !m || m.visible === false || !!(p && p.isReady()); });

  function small() {
    const t = like(); if (!t) return null;
    const s = new THREE.WebGLRenderTarget(4, 4, { samples: t.samples, depthTexture: t.depthTexture ? new THREE.DepthTexture(4, 4, t.depthTexture.type) : null, type: t.texture.type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    s.texture.colorSpace = t.texture.colorSpace; s.texture.internalFormat = t.texture.internalFormat;
    s.isXRRenderTarget = t.isXRRenderTarget; s.resolveDepthBuffer = t.resolveDepthBuffer;
    renderer.properties.get(s).__useRenderToTexture = false;
    return s;
  }
  /** One small picture with these parts and the scene's lights in it. Everything it turns over is back when this returns. */
  function draw(parts, lights, into) {
    const undo = [], set = (o, k, v) => { const was = o[k]; if (was !== v) { undo.push(() => { o[k] = was; }); o[k] = v; } }, target = renderer.getRenderTarget();
    try {
      for (const o of lights) { const { mask } = o.layers; undo.push(() => { o.layers.mask = mask; }); o.layers.enable(LAYER); }
      for (const o of parts) {
        const { mask } = o.layers; undo.push(() => { o.layers.mask = mask; }); o.layers.enable(LAYER);
        set(o, 'frustumCulled', false); if (o.isBatchedMesh) { set(o, 'perObjectFrustumCulled', false); undo.push(allShown(o)); }
        if (o.onBeforeRender.watches) set(o, 'onBeforeRender', THREE.Object3D.prototype.onBeforeRender);   // (a display's own: nobody is looking at it, avionics/index.js)
        for (let p = o; p; p = p.parent) set(p, 'visible', true);
      }
      set(renderer.shadowMap, 'autoUpdate', false); set(renderer.shadowMap, 'needsUpdate', false);
      set(scene, 'matrixWorldAutoUpdate', false); set(scene, 'background', null); set(renderer.info, 'autoReset', false);
      eye.copy(camera, false); eye.layers.set(LAYER);
      renderer.setRenderTarget(into);
      renderer.render(scene, eye);
    } finally { renderer.setRenderTarget(target); for (const f of undo.reverse()) f(); }
  }
  async function run(list, still) {
    const parts = list().filter(fresh);
    if (!parts.length) return;
    const into = small(); if (!into) return;
    let most = 2, usual = 0, last = 0, first = false;   // (first: the last picture used a program for the first time)
    busy++;
    try {
      for (let i = 0; i < parts.length;) {
        await (first ? done() : frame());
        if (!still() || renderer.getContext().isContextLost()) return;
        const t = now(), dt = last && !first ? t - last : 0; last = t; first = false;   // (0: not one whole frame)
        if (usual && dt > usual * 1.8) { most = Math.max(1, most >> 1); usual *= 1.05; continue; }   // (the last one was felt, or something else was: this frame is left alone)
        if (dt) usual = usual ? usual + (Math.min(dt, 50) - usual) * 0.1 : dt;
        const some = []; let bytes = 0;
        while (i < parts.length && some.length < most && (!some.length || bytes < BYTES)) {
          const o = parts[i]; if (!fresh(o) || !linked(o)) { i++; continue; }
          const made = programs(o); if (made.length && some.length) break;   // (one that is new is alone, and what follows may share it)
          i++; some.push(o); note(o); bytes += weight(o.geometry);
          if (made.length) { for (const p of made) used.add(p); first = true; break; }
        }
        if (!some.length) continue;
        const lights = []; scene.traverseVisible((o) => { if (o.isLight) lights.push(o); });
        draw(some, lights, into);
        const ms = now() - t; stats.parts += some.length; stats.frames++; stats.ms += ms; stats.most = Math.max(stats.most, ms);
        most = ms > MS ? Math.max(1, most >> 1) : Math.min(MOST, most + 1);
      }
    } finally { busy--; into.depthTexture?.dispose(); into.dispose(); }
  }
  return {
    stats,
    /** Is it at it? (such a frame says nothing about how fast the scene is drawn) */
    get busy() { return busy > 0; },
    /** Draws every part of `root` that was not drawn here before, a few a frame; objects are served in order. Never fails: what is left is drawn when it shows. */
    draw(root, still = () => true) { return (tail = tail.then(() => (renderer.isWebGLRenderer && like() ? run(() => drawnParts(root, camera), still) : null)).catch((e) => console.warn('[first-draw]', e))); },
  };
}
