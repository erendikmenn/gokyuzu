// One draw for all far landmarks. Each far LOD is one mesh already (landmarks.js collapseLod), but a city with a hundred
// landmarks still drew one call per building (İstanbul from above the old town: 44 of 250). Where WebGL has
// WEBGL_multi_draw the coarsest LODs go into one THREE.BatchedMesh per face side. The mesh
// itself stays in its LOD holder, never drawn, as the source for the terrain re-snap (refresh).
// ?lmbatch=0: every far mesh is drawn on its own again (A/B).
import * as THREE from 'three';

const NAMES = ['position', 'normal', 'color', 'aLmPbr', 'aLmEmit'];

export function farBatchSupported(renderer, search = typeof location === 'undefined' ? '' : location.search) {
  return new URLSearchParams(search).get('lmbatch') !== '0' && !!renderer && !renderer.isWebGPURenderer
    && !!renderer.extensions && renderer.extensions.has('WEBGL_multi_draw');
}

/** @param {THREE.Object3D} parent @param {(side: number) => THREE.Material} material its own instance for the batches */
export function createFarBatch(parent, material, { vertices = 1 << 15, instances = 64 } = {}) {
  const sides = new Map();
  // (not in userData: Object3D.clone() turns that into JSON, the whole BatchedMesh with it)
  const held = new WeakMap();   // far mesh -> { b, geo, id }
  const view = (geo) => {   // the drawn attributes only (no _anchor), shared arrays
    const g = new THREE.BufferGeometry();
    for (const n of NAMES) g.setAttribute(n, geo.attributes[n]);
    g.setIndex(geo.index);
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    return g;
  };
  function batchFor(side, nV, nI) {
    let b = sides.get(side);
    if (!b) {
      b = new THREE.BatchedMesh(instances, Math.max(vertices, nV), Math.max(vertices * 2, nI), material(side));
      b.name = 'lm_far_batch';
      b.frustumCulled = false;
      // Not culled one by one either: three would upload the draw list as a texture in every render, in the middle of the
      // pass, which costs a tiled GPU more than the few far triangles behind the camera (all of İstanbul: 63 000).
      b.perObjectFrustumCulled = false;
      b.sortObjects = false;
      sides.set(side, b);
      parent.add(b);
    }
    if (b.unusedVertexCount < nV || b.unusedIndexCount < nI) {
      const V = b.geometry.attributes.position.count, I = b.geometry.index.count;
      b.setGeometrySize(Math.max(V * 2, V + nV), Math.max(I * 2, I + nI));
    }
    if (b.instanceCount >= b.maxInstanceCount) b.setInstanceCount(b.maxInstanceCount * 2);
    return b;
  }
  return {
    sides,
    handle: (mesh) => held.get(mesh),
    /** Take over the drawing of a far mesh (hidden until show()). */
    add(mesh) {
      const g = view(mesh.geometry);
      const b = batchFor(mesh.material.side, g.attributes.position.count, g.index.count);
      const geo = b.addGeometry(g), id = b.addInstance(geo);
      b.setVisibleAt(id, false);
      mesh.visible = false;
      held.set(mesh, { b, geo, id });
      this.refresh(mesh);
      return b;
    },
    /** The landmark was placed again: its matrix, and with terrain anchors its heights. */
    refresh(mesh) {
      const h = held.get(mesh);
      if (!h) return;
      if (mesh.geometry.attributes._anchor) h.b.setGeometryAt(h.geo, view(mesh.geometry));
      h.b.setMatrixAt(h.id, mesh.matrixWorld);
    },
    show(mesh, on) {
      const h = held.get(mesh);
      if (h && h.b.getVisibleAt(h.id) !== on) h.b.setVisibleAt(h.id, on);
    },
  };
}
