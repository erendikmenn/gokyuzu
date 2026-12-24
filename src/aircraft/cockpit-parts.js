// The moving parts of a cockpit in one draw per material. Stick, throttle, pedals, gear handle, the pilot's hands, forearms
// and boots are nodes of their own, so each would be a draw call. Here they become the slots of a BatchedMesh; the nodes stay
// where they are, empty, and go on being turned by the model code. Call the returned function after the controls (and the
// arms, cockpit-arms.js) have moved: it writes only the slots whose place has changed and allocates nothing.
//
//   attachCockpit:  arms = bindArms(cabin); parts = batchParts(cabin, movingParts(cabin, ['cockpit_stick', …]));
//   each frame in the cockpit view, after the controls:  arms?.(); parts?.update();
//
// `cabin` must be the node whose `visible` the model switches (the batches hang on it), and materials must have their final
// settings before. One draw needs WEBGL_multi_draw (Chrome, Safari); elsewhere three.js draws the slots one by one, as before.
import * as THREE from 'three';

// A fast start hands one cockpit file to two rigs in turn (the stand-in, then the full model: src/app/main.js). Its parts are
// joined once: the second call finds the nodes empty and gets the slots of the first.
const joined = new WeakMap();

// What night lighting changes on a cockpit material: a twin reads these from the original.
const LIT = ['color', 'emissive', 'emissiveIntensity', 'envMapIntensity', 'opacity'];

/** The same material for a batch. One material drawn by a batch and by single meshes changes its program twice in every
 *  frame, and three.js builds the whole program key each time (737: 14 times a frame, 6 % of the JS time of drawing). */
function twinOf(source) {
  const twin = source.clone();
  twin.onBeforeCompile = source.onBeforeCompile; twin.customProgramCacheKey = source.customProgramCacheKey; twin.onBeforeRender = source.onBeforeRender;      // (clone() leaves them out)
  for (const k of LIT) if (k in source) Object.defineProperty(twin, k, { get: () => source[k], set: (v) => { source[k] = v; }, enumerable: true });
  twin.userData.twin = true;   // (whoever changes the light of every material finds the original on the other meshes)
  return twin;
}

const layout = (g) => Object.keys(g.attributes).sort().map((n) => { const a = g.attributes[n]; return n + a.itemSize + a.array.constructor.name + a.normalized; }).join();

/**
 * @param cabin  root of the cockpit GLB
 * @param nodes  the moving nodes (everything below them counts), e.g. movingParts(cabin, ['cockpit_stick', …])
 * @returns { update(), meshes, dispose() } or null when there is nothing to join
 */
export function batchParts(cabin, nodes) {
  const before = joined.get(cabin);
  if (before) { before.update(true); return before; }
  const lists = new Map(), seen = new Set();
  for (const n of nodes) n?.traverse((o) => {
    if (!o.isMesh || o.isBatchedMesh || o.isSkinnedMesh || seen.has(o) || Array.isArray(o.material) || !o.geometry.index) return;
    seen.add(o);
    const key = o.material.uuid + layout(o.geometry);
    if (!lists.has(key)) lists.set(key, []);
    lists.get(key).push(o);
  });
  const single = new Set(), twins = new Map();         // materials that meshes outside the batches go on using
  cabin.traverse((o) => { if (o.isMesh && !o.isBatchedMesh && !seen.has(o)) for (const m of [].concat(o.material)) single.add(m); });
  for (const list of lists.values()) if (list.length < 2) single.add(list[0].material);
  const materialOf = (m) => { if (!single.has(m)) return m; if (!twins.has(m)) twins.set(m, twinOf(m)); return twins.get(m); };
  const slots = [], meshes = [], unseen = new THREE.MeshBasicMaterial({ visible: false }), empty = new THREE.BufferGeometry();
  for (const list of lists.values()) {
    if (list.length < 2) continue;
    let v = 0, i = 0;
    for (const o of list) { v += o.geometry.attributes.position.count; i += o.geometry.index.count; }
    const batch = new THREE.BatchedMesh(list.length, v, i, materialOf(list[0].material));
    batch.name = 'moving_' + list[0].material.name;
    batch.sortObjects = batch.perObjectFrustumCulled = batch.frustumCulled = batch.matrixAutoUpdate = false;
    batch.castShadow = false; batch.receiveShadow = list[0].receiveShadow;
    for (const o of list) {
      const chain = [];
      for (let p = o; p && p !== cabin; p = p.parent) chain.unshift(p);
      slots.push({ batch, id: batch.addInstance(batch.addGeometry(o.geometry)), chain, at: new THREE.Matrix4() });
      o.geometry.dispose();
      o.geometry = empty; o.material = unseen; o.frustumCulled = false;
    }
    cabin.add(batch);
    meshes.push(batch);
  }
  if (!meshes.length) return null;
  const m = new THREE.Matrix4();
  function update(all = false) {
    for (const s of slots) {
      m.identity();
      for (const o of s.chain) { if (o.matrixAutoUpdate) o.updateMatrix(); m.multiply(o.matrix); }
      if (all !== true && m.equals(s.at)) continue;
      s.at.copy(m);
      s.batch.setMatrixAt(s.id, m);
    }
  }
  update(true);
  const parts = { update, meshes, dispose() { joined.delete(cabin); for (const b of meshes) { b.removeFromParent(); b.dispose(); } for (const t of twins.values()) t.dispose(); } };
  joined.set(cabin, parts);
  return parts;
}

/** The nodes of these names and everything the crew wears (material 'crew'), as batchParts() wants them. */
export function movingParts(cabin, names = []) {
  const wanted = new Set(names), out = [];
  cabin.traverse((o) => { if (wanted.has(o.name) || (o.isMesh && /^crew(\.|$)/.test(o.material.name))) out.push(o); });
  return out;
}
