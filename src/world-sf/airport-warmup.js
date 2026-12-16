// An airport can already be in the scene but outside its drawing distance.
// On D3D11 the first frame of the pavement, paint and lights can then link
// eight programs and upload the whole set of ground maps in one render.
export function createAirportWarmup(ctx) {
  const { renderer, precompile } = ctx;
  if (!renderer?.isWebGLRenderer || !precompile || !renderer.extensions.has('KHR_parallel_shader_compile')) return null;

  const meshes = [], maps = new Set();
  let busy = false;
  function enqueue(apt) {
    for (const mesh of apt.ground.children) {
      meshes.push(mesh);
      // Keep the normal first-use texture policy on memory-limited devices.
      // Use only references already resolved by buildGround. Looking up the
      // texture library here would fetch surfaces the airport does not use.
      if (!(ctx.quality?.gpuBudgetMB >= 1700)) continue;
      const m = mesh.material;
      if (m.map) maps.add(m.map);
      if (m.normalMap) maps.add(m.normalMap);
      for (const u of Object.values(m.userData.uniforms || {})) if (u.value?.isTexture) maps.add(u.value);
    }
    if (apt.lights) meshes.push(apt.lights);
    // The far approach structures share an instanced material variant.
    const post = apt.structs.children.find(o => o.isInstancedMesh && !o.userData.lodDist);
    if (post) meshes.push(post);
    if (ctx.nightK > 0 && apt.pools) meshes.push(apt.pools);
  }

  function idle() { busy = false; }
  function step() {
    if (busy || (!meshes.length && !maps.size)) return;
    if (renderer.getContext().isContextLost()) return;
    if (meshes.length) {
      busy = true;
      // ctx.precompile returns a promise even when the driver cannot link.
      precompile(meshes.shift()).then(idle, idle);
      return;
    }
    const t = maps.values().next().value;
    maps.delete(t);
    // A pending decode or a released CPU image is left to normal rendering.
    if (!t.version || !t.image?.width || (t.isCompressedTexture && !t.mipmaps.length)) return;
    try { renderer.initTexture(t); } catch { /* the first draw can retry */ }
  }
  return { enqueue, step };
}
