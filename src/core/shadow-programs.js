// The shadow pass draws casters with three's own depth material, whose program differs by face side, cut-out, texture and
// kind of mesh. renderer.compileAsync links the materials of the view only, so a caster of a kind not seen before linked its
// depth program in the frame that first cast it: 25-30 ms each on a fast Mac. This links those programs ahead as well.
// (WebGLRenderer; the variants follow WebGLShadowMap getDepthMaterial and WebGLPrograms getParameters of three r187.)
import * as THREE from 'three';
import { shadowSideOf } from './shadow-proxy.js';

const DEPTH = new Map();   // variant → depth material (never disposed: that would release its programs)
let target = null;

function depthMaterial(m) {
  const cut = m.alphaToCoverage === true || m.alphaTest > 0, side = shadowSideOf(m), ch = m.map ? m.map.channel : -1;
  const key = `${side} ${cut} ${ch}`;
  let d = DEPTH.get(key);
  if (!d) {
    d = new THREE.MeshDepthMaterial({ side, alphaTest: cut ? 0.5 : 0 });
    if (m.map) { d.map = new THREE.Texture(); d.map.channel = ch; }   // (never drawn: only that there is one, and its uv set)
    DEPTH.set(key, d);
  }
  return d;
}

/** The casting meshes of `obj` with their depth materials, as something renderer.compile can walk. */
export function depthStandIns(obj) {
  const out = [], seen = new Set();
  obj.traverse((o) => {
    if (!o.isMesh || !o.castShadow || !o.geometry) return;
    for (const m of [].concat(o.material)) {
      if (!m || m.visible === false || m.alphaMap || m.wireframe || (m.displacementMap && m.displacementScale !== 0)) continue;
      const d = o.customDepthMaterial || depthMaterial(m);
      if (d === o.customDepthMaterial) { d.side = shadowSideOf(m); d.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest; d.map = m.map ?? null; }   // (as three sets them at every draw)
      const kind = `${d.uuid} ${!!o.isInstancedMesh} ${!!o.isInstancedMesh && !!o.instanceColor} ${!!o.isBatchedMesh} ${!!o.isSkinnedMesh} ${!!o.geometry.attributes.normal} ${Object.keys(o.geometry.morphAttributes).length}`;
      if (seen.has(kind)) continue;
      seen.add(kind);
      out.push(Object.create(o, { material: { value: d } }));   // (the mesh itself, seen with another material)
    }
  });
  return out;
}

// compileAsync waits for the last program of each material only. A see-through one with two sides (a canopy) has two, one for each side, and so
// has one that meshes of different kinds share: the first draw waited for the other, 113 to 155 ms with Direct3D. Only what `obj` itself is
// drawn with counts: a program of something else that is still linking (or never says that it is ready) holds nobody up. (Not for the shadow
// pass: the whole game shares its materials, so that would be waiting for everybody's.)
const linked = (p) => p.program === undefined || p.isReady();      // (or given back meanwhile)
const waited = (renderer) => (obj, camera, scene) => {
  const ready = renderer.compileAsync(obj, camera, scene), all = new Set();
  obj.traverse((o) => { for (const m of [].concat(o.material || [])) for (const p of (m && renderer.properties?.get(m).programs?.values()) || []) all.add(p); });
  const open = [...all].filter((p) => !linked(p)), rest = async () => { while (!open.every(linked)) await new Promise((go) => setTimeout(go, 10)); };
  return ready.then(async (x) => { await rest(); return x; });
};

/** Links the depth programs `obj` casts its shadows with (off the main thread where the browser can). */
export function compileShadows(renderer, obj, camera, scene, link = (o, c, s) => renderer.compileAsync(o, c, s)) {
  if (!renderer.isWebGLRenderer || !renderer.shadowMap.enabled) return Promise.resolve();
  const list = depthStandIns(obj);
  if (!list.length) return Promise.resolve();
  target ??= new THREE.WebGLRenderTarget(1, 1);   // (a program for a render target: no colour conversion)
  const casters = { traverse: (fn) => list.forEach(fn), traverseVisible() {} };
  const lit = { traverseVisible: (fn) => scene.traverseVisible(fn) };   // (the scene's lights without its fog, as in the shadow pass)
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try { return link(casters, camera, lit).then(() => {}, () => {}); } finally { renderer.setRenderTarget(prev); }
}

/** compileAsync without the shadow-only meshes (shadow-proxy.js): the view never draws one, so a program for it (its material is there for the
 *  face side) would be linked for nothing, behind the loading screen and again with everything that streams in. The same goes for the parts of
 *  an aircraft that only their common draw shows (rig-draw-batch.js). */
export function compileSeen(renderer, obj, camera, scene, link = waited(renderer)) {
  const out = [];
  obj.traverse((o) => { if (o.userData.shadowProxy && o.material) out.push([o, o.material]); else if (o.isBatchedMesh && o.settled) for (const p of o.settled()) out.push([p, p.material]); });
  for (const [o] of out) o.material = null;   // (three passes over a mesh without a material; compile itself is over when this returns)
  try { return link(obj, camera, scene); } finally { for (const [o, m] of out) o.material = m; }
}

/** Every program `obj` will be drawn with in `scene`: in the view and in the shadow pass. */
export const compileAll = (renderer, obj, camera, scene, link) => Promise.all([compileSeen(renderer, obj, camera, scene, link), compileShadows(renderer, obj, camera, scene, link)]);

/** What waits for programs waits half a minute at most: with a card that never says that one is ready the thing comes as it is. */
export function inTime(ready, ms = 30000) {
  let late;
  return Promise.race([ready, new Promise((go) => { late = setTimeout(go, ms); })]).finally(() => clearTimeout(late));
}

/** The same, only begun: the driver works on them while the page goes on with other things. Nobody is told when they are there. */
export function beginLinking(renderer, obj, camera, scene) {
  try { compileAll(renderer, obj, camera, scene, async (o, c, s) => { renderer.compile(o, c, s); }).catch(() => {}); } catch { /* (the loading screen's own pass meets the same trouble and says so) */ }
}
