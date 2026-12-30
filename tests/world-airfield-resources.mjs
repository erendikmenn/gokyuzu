// Mirror the owner's release traversal, including both material slots
// pointing at the same SF sign atlas and instance-owned matrix buffers.
export function resources(root) {
  const set=new Set();
  root.traverse(m=>{
    if (m.isInstancedMesh) set.add(m);
    if (m.geometry) set.add(m.geometry);
    if (m.material) {
      set.add(m.material);
      for (const v of Object.values(m.material)) if (v?.isTexture) set.add(v);
    }
  });
  return set;
}

export function release(site,root) {
  site.dispose();
  for (const item of resources(root)) item.dispose();
  root.removeFromParent();
}

// CPU-side upload payloads. Include mip levels, indices, attributes and
// instances. Do not count framebuffer, driver or JS object overhead.
export function budget(root) {
  let draws=0, triangles=0, lights=0, buffers=0, textures=0;
  root.traverseVisible(m=>{
    if (!m.isMesh) return;
    const g=m.geometry, n=m.isInstancedMesh ? m.count : g.instanceCount||1;
    draws++;
    triangles+=n*(g.index||g.attributes.position).count/3;
    if (g.attributes.iPos || g.attributes.fixture) lights+=n;
  });
  const arrays=new Set();
  for (const item of resources(root)) {
    if (item.isTexture) {
      const image=item.image;
      const bpp=image.data ? image.data.byteLength/(image.width*image.height) : 4;
      let w=image.width,h=image.height;
      for (;;) {
        textures+=bpp*w*h;
        if (!item.generateMipmaps || (w===1 && h===1)) break;
        w=Math.max(1,w>>1);
        h=Math.max(1,h>>1);
      }
    }
    if (item.isBufferGeometry) {
      for (const a of [...Object.values(item.attributes),item.index]) if (a) arrays.add(a.array);
    }
    if (item.isInstancedMesh) {
      arrays.add(item.instanceMatrix.array);
      if (item.instanceColor) arrays.add(item.instanceColor.array);
    }
  }
  for (const a of arrays) buffers+=a.byteLength;
  return {draws,triangles,lights,buffers,textures};
}
