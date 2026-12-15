// A rigid mesh still inherits the moving aircraft's world transform. Only its
// own local translation / rotation / scale need no per-frame recomposition.
// The animation and shadow paths use the same inventory of moving pivots.
export function cacheRigidParts(root, moving) {
  root.traverse(o => {
    if (o === root || !o.isMesh || o.isSkinnedMesh || !o.matrixAutoUpdate ||
        o.userData.placeholder || moving.has(o)) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
}
