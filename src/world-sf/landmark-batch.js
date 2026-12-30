// One draw for all far landmarks. Each far LOD is one mesh already (landmarks.js collapseLod), but a city with a hundred
// landmarks still drew one call per building (İstanbul from above the old town: 44 of 250). Where WebGL has
// WEBGL_multi_draw the coarsest LODs go into one THREE.BatchedMesh per face side, culled one by one. A full one is not made
// larger (that sent all of it to the card again: 16 MB, a frame of 62 ms over San Francisco): the next buildings open another. The mesh
// itself stays in its LOD holder, never drawn; of its vertices only the heights that follow the terrain stay with it (refresh), the rest is the batch's.
// ?lmbatch=0: every far mesh is drawn on its own again (A/B).
import * as THREE from 'three';

const NAMES = ['position', 'normal', 'color', 'aLmPbr', 'aLmEmit'];
/** The middle models' draw too: aLmPbr has their pictures' layers in z and w, uv where on them. */
export const MID_NAMES = [...NAMES, 'uv'];
const REACH = 6e4, STEP = 1024;   // m: how far from its batch's place a building may stand (a float there has steps of 4 mm); places on whole kilometres
const _at = new THREE.Vector3(), _m = new THREE.Matrix4();

export function farBatchSupported(renderer, search = typeof location === 'undefined' ? '' : location.search) {
  return new URLSearchParams(search).get('lmbatch') !== '0' && !!renderer && !renderer.isWebGPURenderer
    && !!renderer.extensions && renderer.extensions.has('WEBGL_multi_draw');
}

/** @param {THREE.Object3D} parent @param {(side: number) => THREE.Material} material its own instance for the batches
 *  (keyOf: what goes into one draw, the face side; prepare: a new batch, before it is first drawn; vertices: the room of a batch, or a function of its key;
 *  near: far from the middle of the map a batch stands among its buildings. At Ankara, 335 km out, places in the world have steps of 3 cm) */
export function createFarBatch(parent, material, { vertices = 1 << 15, instances = 64, names = NAMES, name = 'lm_far_batch', keyOf = (mesh) => mesh.material.side, prepare = null, near = false } = {}) {
  const sides = new Map();      // face side (key) -> its batches, all with one material
  // (not in userData: Object3D.clone() turns that into JSON, the whole BatchedMesh with it)
  const held = new WeakMap();   // far mesh -> { b, geo, id, ball: bounding sphere in the world, on: shown, seen: in the view }
  const drawn = new Map();      // batch -> its handles
  const sent = new WeakSet(), asked = new Map();   // batches whose buffers are on the card; those that wait for it -> whom to tell
  function cull(b, frustum) {
    let any = false;
    for (const h of drawn.get(b)) {
      if (!h.on) continue;
      const seen = frustum.intersectsSphere(h.ball);
      if (seen !== h.seen) { h.seen = seen; b.setVisibleAt(h.id, seen); }
      any ||= seen;
    }
    return any;
  }
  const view = (geo) => {   // the drawn attributes only (no _anchor), shared arrays
    const g = new THREE.BufferGeometry();
    for (const n of names) g.setAttribute(n, geo.attributes[n]);
    g.setIndex(geo.index);
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    return g;
  };
  /** The batch has its own copy now: the mesh keeps what the terrain re-snap needs, or nothing. */
  function drop({ geometry: g }) {
    for (const n of Object.keys(g.attributes)) if (!(g.attributes._anchor && (n === 'position' || n === '_anchor'))) g.deleteAttribute(n);
    if (!g.attributes.position) g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    // (empty, but there: three links the program for a mesh without normals with flat shading, and every mesh that shares the material gets that one)
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setIndex(null);
  }
  function batchFor(side, nV, nI, at = _at.set(0, 0, 0)) {
    let parts = sides.get(side);
    if (!parts) sides.set(side, (parts = []));
    let b = parts.find((p) => p.unusedVertexCount >= nV && p.unusedIndexCount >= nI && (!near || Math.hypot(at.x - p.position.x, at.z - p.position.z) < REACH));
    if (!b) {
      const out = near && Math.hypot(at.x, at.z) >= REACH, room = (typeof vertices === 'function' ? vertices(side) : vertices) >> (out ? 2 : 0);   // (a town with three landmarks)
      b = new THREE.BatchedMesh(instances, Math.max(room, nV), Math.max(room * 2, nI), parts.length ? parts[0].material : material(side));
      b.name = name;
      for (const n of ['position', 'normal']) b.geometry.setAttribute(n, new THREE.BufferAttribute(new Float32Array(0), 3));   // (its arrays come with the first building; linked before that without normals, its program would be the one for flat shading: another than it draws with)
      b.intersectsFrustum = (frustum) => cull(b, frustum) || asked.has(b);   // (looking out over the sea: no draw at all)
      b.onAfterRender = () => { sent.add(b); const f = asked.get(b); if (f) { asked.delete(b); b.visible = drawn.get(b).some((h) => h.on); f(); } };
      // three's own culling per object uploads the draw list as a texture in every render, in the middle of the pass, also
      // when nothing has changed. cull() does the same test and touches the list only when a building enters or leaves the view.
      b.perObjectFrustumCulled = false;
      b.sortObjects = false;
      prepare?.(b, side);
      parts.push(b);
      drawn.set(b, []);
      b.visible = false;   // (until it shows something)
      parent.add(b);
      if (out) { b.position.set(Math.round(at.x / STEP) * STEP, 0, Math.round(at.z / STEP) * STEP); b.updateWorldMatrix(false, false); }   // (it stands still: nothing else does it)
    }
    if (b.instanceCount >= b.maxInstanceCount) b.setInstanceCount(b.maxInstanceCount * 2);
    return b;
  }
  return {
    sides,
    batches: () => drawn.keys(),
    /** The (hidden, empty) batch of a key, so that its program is linked with the first ones. */
    open: (key) => batchFor(key, 0, 0),
    handle: (mesh) => held.get(mesh),
    /**
     * The buffers of a new batch (all its room at once: 2 to 3 MB) go to the card in the next frame, which draws nothing of it: three sends them when it
     * lists a visible object. At once if they are there; after `most` ms at the latest (a page nobody looks at draws no frames).
     */
    send(b, most = 400) {
      if (sent.has(b) || !b.geometry.attributes.position.count) return Promise.resolve();
      if (asked.has(b)) return asked.get(b).there;   // (a second building waits for the same frame)
      const there = new Promise((done) => { const t = setTimeout(() => { if (asked.delete(b)) b.visible = drawn.get(b).some((h) => h.on); done(); }, most); asked.set(b, () => { clearTimeout(t); done(); }); b.visible = true; });
      asked.get(b).there = there; return there;
    },
    /** Take over the drawing of a far mesh (hidden until show()). keep: its vertices stay with it too (another landmark is a copy of it). */
    add(mesh, keep = false) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const g = view(mesh.geometry);
      const b = batchFor(keyOf(mesh), g.attributes.position.count, g.index.count, _at.setFromMatrixPosition(mesh.matrixWorld));
      const geo = b.addGeometry(g), id = b.addInstance(geo);
      b.setVisibleAt(id, false);
      mesh.visible = false;
      const h = { b, geo, id, ball: new THREE.Sphere(), on: false, seen: true, version: g.attributes.position.version };
      held.set(mesh, h); drawn.get(b).push(h);
      if (!keep) drop(mesh);
      this.refresh(mesh);
      return b;
    },
    /** The landmark was placed again: its matrix, and with terrain anchors its heights. */
    refresh(mesh) {
      const h = held.get(mesh);
      if (!h) return;
      const { position, _anchor } = mesh.geometry.attributes;
      if (_anchor && position.version !== h.version) {   // (only if a building moved)
        h.version = position.version;
        const to = h.b.geometry.attributes.position, at = h.b.getGeometryRangeAt(h.geo).vertexStart * 3;
        to.array.set(position.array, at); to.addUpdateRange(at, position.array.length); to.needsUpdate = true;
      }
      const e = _m.copy(mesh.matrixWorld).elements, o = h.b.position;
      e[12] -= o.x; e[13] -= o.y; e[14] -= o.z;
      h.b.setMatrixAt(h.id, _m);
      h.ball.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
      h.ball.radius += 20;   // m: a terrain re-snap moves vertices, the sphere stays
    },
    show(mesh, on) {
      const h = held.get(mesh);
      if (!h || h.on === on) return;
      h.on = on; h.seen = true;   // (the next render looks whether it is in the view)
      h.b.setVisibleAt(h.id, on);
      h.b.visible = on || asked.has(h.b) || drawn.get(h.b).some((o) => o.on);
    },
  };
}
