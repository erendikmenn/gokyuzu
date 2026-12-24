// The first real draw of a thing, before anybody sees it. A program that is linked and a picture that is sent are not all of it: at the first
// draw three sends the vertices up, and the driver makes what belongs to this program with these vertices on this kind of picture. For the full
// aircraft all of that came in one frame, the first one that showed it: the change of camera that brought it into sight stood still for it.
// Here the things are drawn into a picture of 4 x 4 pixels of the frame's own kind (format, antialiasing, depth), a few a frame, with the scene's
// own lights: the same programs, nothing on the screen. Where the frame is drawn into the canvas itself (log depth: phones, Macs with an Intel card)
// nothing else is of the canvas's kind: there they are drawn into 4 x 4 of its pixels right before the game's frame, which begins by clearing it.
// WebGLRenderer only.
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
/** Metal makes a pipeline at the first draw of a program with these vertices laid out like this and this blending (the key in ANGLE's mtl_state_cache.h):
 *  the same program with another layout is another one, as long to make as the first. What the program does not read is no part of it. */
const pipeline = (o, m, program) => {
  const a = program.getAttributes?.() ?? o.geometry.attributes, at = Object.keys(a).sort().map((k) => {
    const x = o.geometry.attributes[k]; if (!x) return `${k}-`;
    const d = x.isInterleavedBufferAttribute ? x.data : x; return `${k}${x.itemSize}${x.normalized ? 'n' : ''}${d.array?.constructor.name}${d === x ? '' : `${d.stride}+${x.offset}`}`;
  });
  const plain = m.blending === THREE.NoBlending || (m.blending === THREE.NormalBlending && !m.transparent);
  return [o.type, ...at, plain ? '' : [m.blending, m.premultipliedAlpha, m.blendSrc, m.blendDst, m.blendEquation, m.blendSrcAlpha, m.blendDstAlpha, m.blendEquationAlpha], m.colorWrite, m.alphaToCoverage].join();
};
const weight = (g) => { let n = g.index ? g.index.array.byteLength : 0; const seen = new Set(); for (const a of Object.values(g.attributes)) { const x = (a.isInterleavedBufferAttribute ? a.data : a).array; if (x && !seen.has(x.buffer)) { seen.add(x.buffer); n += x.byteLength; } } return n; };

/**
 * Where the unseen first draws go: into a picture of the frame's own kind ('target'), into a corner of the canvas right before the frame ('canvas'), or
 * nowhere (null). Into the canvas on phones and tablets and in Chrome on a Mac (an Intel card; an M chip with ?depth=log): Firefox, Linux, ChromeOS and
 * what draws without a card stay as they were, nobody has measured it there. (Safari on a Mac calls every card "Apple GPU", an Intel one too: it has a
 * target, gpu-device.js appleDesktop.) `asked`: ?first=0 nowhere, =rz only into a target, =1 also where it was not measured.
 */
export function firstDrawPlace({ node = false, target = false, asked = null, off = false, device }) {
  if (node || off || asked === '0') return null;
  if (target) return 'target';
  if (asked === 'rz') return null;
  const meant = device.kind === 'desktop' ? device.os === 'mac' && device.engine === 'blink' && device.tier !== 'software' : device.engine !== 'gecko';
  return meant || asked === '1' ? 'canvas' : null;
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {object} o
 * @param {THREE.Scene} o.scene     what everything is drawn in (its lights, fog and environment decide the programs)
 * @param {THREE.Camera} o.camera   the frame's camera
 * @param {() => THREE.WebGLRenderTarget | null} o.like   the target the frame is drawn into; none: nothing is done
 * @param {boolean} [o.canvas]     the frame is drawn into the canvas, and the game calls `beforeFrame` right before it draws one
 * @param {() => Promise} o.frame   the next frame, after the game has drawn it
 * @param {() => Promise} [o.done]  the first frame after the card is through with everything sent so far
 * @param {() => number} [o.now]
 */
export function createFirstDraw(renderer, { scene, camera, like, canvas = false, frame, done = frame, now = () => performance.now() }) {
  let tail = Promise.resolve(), busy = 0, waiting = null;
  const eye = camera.clone(false), stats = { parts: 0, kinds: 0, frames: 0, ms: 0, most: 0, log: [] };   // (log: every picture, for tools/perf/first-cockpit.mjs)
  eye.layers.set(LAYER);
  // geometry → the materials it was drawn with (with another one it is another first draw)
  const known = new WeakMap(), fresh = (o) => [].concat(o.material).some((m) => m && !known.get(o.geometry)?.has(m));
  const note = (o) => { let s = known.get(o.geometry); if (!s) known.set(o.geometry, s = new WeakSet()); for (const m of [].concat(o.material)) if (m) s.add(m); };
  // (what the driver makes at the first use of a program is by far the most of it, 5 to 60 ms: one such program a picture, and the next picture when the
  // card is through with it. They would pile up there and be felt all at once)
  // (into the canvas, that is on Metal and on phones, a program with another layout or blending counts as another one. Direct3D: by the program alone, as measured)
  const used = new WeakMap(), kinds = (o) => { const out = []; for (const m of [].concat(o.material)) { const p = m && renderer.properties.get(m).currentProgram, k = p && (canvas ? pipeline(o, m, p) : ''); if (p && !used.get(p)?.has(k)) out.push([p, k]); } return out; };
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
    const undo = [], set = (o, k, v) => { const was = o[k]; if (was !== v) { undo.push(() => { o[k] = was; }); o[k] = v; } }, target = renderer.getRenderTarget(), box = into ? null : renderer.getViewport(new THREE.Vector4());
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
      if (box) renderer.setViewport(0, 0, 4 / renderer.getPixelRatio(), 4 / renderer.getPixelRatio());
      renderer.render(scene, eye);
    } finally { if (box) renderer.setViewport(box); renderer.setRenderTarget(target); for (const f of undo.reverse()) f(); }
  }
  async function run(list, still) {
    const parts = list().filter(fresh);
    if (!parts.length) return;
    const into = canvas ? null : small(); if (!into && !canvas) return;
    let most = 2, usual = 0, last = 0, first = false, i = 0;   // (first: the last picture used a program for the first time)
    const step = () => {
      if (!still() || renderer.getContext().isContextLost()) { i = parts.length; return; }
      const t = now(), dt = last && !first ? t - last : 0; last = t; first = false;   // (0: not one whole frame)
      if (usual && dt > usual * 1.8) { most = Math.max(1, most >> 1); usual *= 1.05; return; }   // (the last one was felt, or something else was: this frame is left alone)
      if (dt) usual = usual ? usual + (Math.min(dt, 50) - usual) * 0.1 : dt;
      const some = []; let bytes = 0;
      while (i < parts.length && some.length < most && (!some.length || bytes < BYTES)) {
        const o = parts[i]; if (!fresh(o) || !linked(o)) { i++; continue; }
        const made = kinds(o); if (made.length && some.length) break;   // (one that is new is alone, and what follows may share it)
        i++; some.push(o); note(o); bytes += weight(o.geometry);
        if (made.length) { for (const [p, k] of made) { if (!used.has(p)) used.set(p, new Set()); used.get(p).add(k); } first = true; stats.kinds++; break; }
      }
      if (!some.length) return;
      const lights = []; scene.traverseVisible((o) => { if (o.isLight) lights.push(o); });
      draw(some, lights, into);
      const ms = now() - t; stats.parts += some.length; stats.frames++; stats.ms += ms; stats.most = Math.max(stats.most, ms);
      if (stats.log.length < 400) stats.log.push({ t, ms, parts: some.length, first, wait: null, name: some[0].name || [].concat(some[0].material)[0]?.name || some[0].type });   // (wait: until the card was through with it)
      most = ms > MS ? Math.max(1, most >> 1) : Math.min(MOST, most + 1);
    };
    const through = async () => { const t = now(), e = stats.log.at(-1); await done(); if (e) e.wait = now() - t; };
    busy++;
    try {
      while (i < parts.length) {
        if (first) await through(); else if (into) await frame();
        if (into) step(); else await new Promise((ok, no) => { waiting = () => { try { ok(step()); } catch (e) { no(e); } }; });
      }
      if (first && canvas) await through();   // (else the last one is felt in the frame that shows it all. With a target: as measured)
    } finally { busy--; into?.depthTexture?.dispose(); into?.dispose(); }
  }
  return {
    stats,
    /** Is it at it? (such a frame says nothing about how fast the scene is drawn) */
    get busy() { return busy > 0; },
    /** Is the next step up to the game's own frame? (in the canvas: where it draws seldom or not at all, a mission card or the map, it has to draw for this) */
    get waits() { return waiting !== null; },
    /** The game is about to draw a frame into the canvas. */
    beforeFrame() { const f = waiting; waiting = null; f?.(); },
    /** Draws every part of `root` that was not drawn here before, a few a frame; objects are served in order. Never fails: what is left is drawn when it shows. */
    draw(root, still = () => true) { return (tail = tail.then(() => (renderer.isWebGLRenderer && (canvas || like()) ? run(() => drawnParts(root, camera), still) : null)).catch((e) => console.warn('[first-draw]', e))); },
  };
}
