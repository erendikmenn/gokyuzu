// One draw for all far landmarks. Each far LOD is one mesh already (landmarks.js collapseLod), but a city with a hundred
// landmarks still drew one call per building (İstanbul from above the old town: 44 of 250). Where WebGL has
// WEBGL_multi_draw the coarsest LODs go into one THREE.BatchedMesh per face side, culled one by one. A full one is not made
// larger (that sent all of it to the card again: 16 MB, a frame of 62 ms over San Francisco): the next buildings open another. The mesh
// itself stays in its LOD holder, never drawn, as the source for the terrain re-snap (refresh).
// ?lmbatch=0: every far mesh is drawn on its own again (A/B).
import * as THREE from 'three';

const NAMES = ['position', 'normal', 'color', 'aLmPbr', 'aLmEmit'];
/** The middle models' draw too: aLmPbr has their pictures' layers in z and w, uv where on them. */
export const MID_NAMES = [...NAMES, 'uv'];

export function farBatchSupported(renderer, search = typeof location === 'undefined' ? '' : location.search) {
  return new URLSearchParams(search).get('lmbatch') !== '0' && !!renderer && !renderer.isWebGPURenderer
    && !!renderer.extensions && renderer.extensions.has('WEBGL_multi_draw');
}

/** @param {THREE.Object3D} parent @param {(side: number) => THREE.Material} material its own instance for the batches
 *  (keyOf: what goes into one draw, the face side; prepare: a new batch, before it is first drawn; vertices: the room of a batch, or a function of its key) */
export function createFarBatch(parent, material, { vertices = 1 << 15, instances = 64, names = NAMES, name = 'lm_far_batch', keyOf = (mesh) => mesh.material.side, prepare = null } = {}) {
  const sides = new Map();      // face side (key) -> its batches, all with one material
  // (not in userData: Object3D.clone() turns that into JSON, the whole BatchedMesh with it)
  const held = new WeakMap();   // far mesh -> { b, geo, id, ball: bounding sphere in the world, on: shown, seen: in the view }
  const drawn = new Map();      // batch -> its handles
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
  function batchFor(side, nV, nI) {
    let parts = sides.get(side);
    if (!parts) sides.set(side, (parts = []));
    let b = parts.find((p) => p.unusedVertexCount >= nV && p.unusedIndexCount >= nI);
    if (!b) {
      const room = typeof vertices === 'function' ? vertices(side) : vertices;
      b = new THREE.BatchedMesh(instances, Math.max(room, nV), Math.max(room * 2, nI), parts.length ? parts[0].material : material(side));
      b.name = name;
      b.intersectsFrustum = (frustum) => cull(b, frustum);   // (looking out over the sea: no draw at all)
      // three's own culling per object uploads the draw list as a texture in every render, in the middle of the pass, also
      // when nothing has changed. cull() does the same test and touches the list only when a building enters or leaves the view.
      b.perObjectFrustumCulled = false;
      b.sortObjects = false;
      prepare?.(b, side);
      parts.push(b);
      drawn.set(b, []);
      b.visible = false;   // (until it shows something)
      parent.add(b);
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
    /** Take over the drawing of a far mesh (hidden until show()). */
    add(mesh) {
      const g = view(mesh.geometry);
      const b = batchFor(keyOf(mesh), g.attributes.position.count, g.index.count);
      const geo = b.addGeometry(g), id = b.addInstance(geo);
      b.setVisibleAt(id, false);
      mesh.visible = false;
      const h = { b, geo, id, ball: new THREE.Sphere(), on: false, seen: true, version: g.attributes.position.version };
      held.set(mesh, h); drawn.get(b).push(h);
      this.refresh(mesh);
      return b;
    },
    /** The landmark was placed again: its matrix, and with terrain anchors its heights. */
    refresh(mesh) {
      const h = held.get(mesh);
      if (!h) return;
      const { position, _anchor } = mesh.geometry.attributes;
      if (_anchor && position.version !== h.version) { h.version = position.version; h.b.setGeometryAt(h.geo, view(mesh.geometry)); }   // (only if a building moved)
      h.b.setMatrixAt(h.id, mesh.matrixWorld);
      h.b.getBoundingSphereAt(h.geo, h.ball).applyMatrix4(mesh.matrixWorld);
      h.ball.radius += 20;   // m: a terrain re-snap moves vertices, the sphere stays
    },
    show(mesh, on) {
      const h = held.get(mesh);
      if (!h || h.on === on) return;
      h.on = on; h.seen = true;   // (the next render looks whether it is in the view)
      h.b.setVisibleAt(h.id, on);
      h.b.visible = on || drawn.get(h.b).some((o) => o.on);
    },
  };
}
