// An airport can already be in the scene but outside its drawing distance.
// On D3D11 the first frame of the pavement, paint and lights can then link
// eight programs and upload the whole set of ground maps in one render.
export function createAirportWarmup(ctx) {
  const { renderer, precompile } = ctx;
  if (!renderer?.isWebGLRenderer || !precompile || !renderer.extensions.has('KHR_parallel_shader_compile')) return null;

  const meshes = [], maps = new Set(), known = new WeakMap();   // material → is a mesh of its kind already on the list (plain, instanced)
  let busy = false;
  // Ground textures are shared for the lifetime of the map. A cached 1024
  // preview can be replaced by a 2048 image after the first upload. Queue
  // that version too, even if the field is still outside the frustum.
  function decoded(event) { maps.add(event.target); }
  function watch(t) {
    if (!t?.isTexture) return;
    // Three's dispatcher de-duplicates the same listener on a shared map.
    t.addEventListener('groundready', decoded);
    if (t.version) maps.add(t);
  }
  function enqueue(apt) {
    for (const mesh of apt.ground.children) {
      meshes.push(mesh);
      // Keep the normal first-use texture policy on memory-limited devices.
      // Use only references already resolved by buildGround. Looking up the
      // texture library here would fetch surfaces the airport does not use.
      if (!(ctx.quality?.gpuBudgetMB >= 1700)) continue;
      const m = mesh.material;
      watch(m.map);
      watch(m.normalMap);
      for (const u of Object.values(m.userData.uniforms || {})) watch(u.value);
    }
    if (apt.lights) meshes.push(apt.lights);
    // The far approach structures share an instanced material variant.
    const post = apt.structs.children.find(o => o.isInstancedMesh && !o.userData.lodDist);
    if (post) meshes.push(post);
    if (ctx.nightK > 0 && apt.pools) meshes.push(apt.pools);
  }

  /** Fence, signs, light fittings: drawn from a few hundred metres to a few kilometres only, so the first one to come near linked its
   *  program in the middle of a flight (the fence: a frame of 170 ms on Direct3D). Every field's, also the one the flight began at. */
  function small(apt) {
    for (const f of apt.fixtures || []) f.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      const kinds = known.get(o.material) || known.set(o.material, {}).get(o.material), k = o.isInstancedMesh ? 'many' : 'one';
      if (!kinds[k]) { kinds[k] = true; meshes.push(o); }
    });
  }

  function idle() { busy = false; }
  function step() {
    if (busy || (!meshes.length && !maps.size)) return;
    if (renderer.getContext().isContextLost()) return;
    if (meshes.length) {
      busy = true;
      const mesh = meshes.shift();
      // Three links asynchronously, but first use still queries the driver
      // for the link log, uniforms and attributes. On WebKit those queries
      // for a whole field took 178 ms. Prime only the completed program and
      // leave the regular draw path intact if the renderer cache changes.
      precompile(mesh).then(() => {
        if (renderer.getContext().isContextLost()) return;
        const p = renderer.properties?.get(mesh.material)?.currentProgram;
        if (p?.isReady?.() !== false) p?.getUniforms?.();   // (the wait has an end: one that is not linked yet is not asked, the page would stand still for it)
      }).then(idle, idle);
      return;
    }
    const t = maps.values().next().value;
    maps.delete(t);
    // A pending decode or a released CPU image is left to normal rendering.
    if (!t.version || !t.image?.width || (t.isCompressedTexture && !t.mipmaps.length)) return;
    try { renderer.initTexture(t); } catch { /* the first draw can retry */ }
  }
  return { enqueue, small, step };
}
