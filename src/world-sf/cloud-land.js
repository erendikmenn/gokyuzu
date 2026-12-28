// How far away the ground is, for clouds that a mountain stands in (clouds.js): the terrain alone, drawn small and without colour before the
// frame. The clouds are worked out for one ray in 2 x 2 or 3 x 3 pixels, so they need no finer picture of it; the edges in the frame itself
// come from the frame's own depth test. (Reading the frame's depth instead means storing and loading a multisampled frame in its middle:
// 4 ms on an M4 at 1080p, and 100 MB.)
import * as THREE from 'three';

/** A material that puts the vertices where the terrain's own material `of` puts them and writes nothing but the depth. */
export function depthOnly(of) {
  const m = new THREE.MeshStandardMaterial({ fog: false });
  m.name = 'cloud-land'; m.defines = { ...m.defines, ...of.defines };
  m.onBeforeCompile = (sh, renderer) => {
    of.onBeforeCompile(sh, renderer);
    sh.fragmentShader = /* glsl */`#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(1.0);
}`;
  };
  m.customProgramCacheKey = () => 'cloud-land/' + of.customProgramCacheKey();
  return m;
}

/** @param {{stage: object, terrain: THREE.Object3D, divide?: number}} o  terrain: its tiles are the meshes under it with the material sf-terrain */
export function createLandDepth({ stage, terrain, divide = 2 }) {
  const scene = new THREE.Scene(), twins = new Map(); scene.matrixWorldAutoUpdate = false;
  let target = null, turn = 0;
  function twin(mesh) {   // (the tiles' buffers are shared, only the material is another)
    let t = twins.get(mesh);
    if (!t || t.of !== mesh.material) {
      if (t) { scene.remove(t.mesh); t.mesh.material.dispose(); }
      const m = depthOnly(mesh.material); t = { of: mesh.material, mesh: mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, m, 0) : new THREE.Mesh(mesh.geometry, m), turn: 0 };
      if (mesh.isInstancedMesh) t.mesh.instanceMatrix = mesh.instanceMatrix; else t.mesh.onBeforeRender = mesh.onBeforeRender;
      t.mesh.frustumCulled = mesh.frustumCulled && !mesh.isInstancedMesh; t.mesh.matrixAutoUpdate = false; twins.set(mesh, t); scene.add(t.mesh);
    }
    t.turn = turn; t.mesh.geometry = mesh.geometry; t.mesh.matrixWorld.copy(mesh.matrixWorld); if (mesh.isInstancedMesh) t.mesh.count = mesh.count;
  }
  // A World flight can show both the worldwide grid and a regional
  // quadtree during the handover. Only descend into their surface roots.
  // The other siblings may contain an entire city's buildings and trees.
  function surfaces(root) {
    for (const o of root.children) {
      if (!o.visible) continue;
      if (o.isMesh) {
        if (o.material?.name !== 'sf-terrain') continue;
        o.updateWorldMatrix(true, false);
        twin(o);
      } else if (o.name === 'global-surface' || o.name === 'sf-terrain' || o.name.startsWith('native-region-')) {
        surfaces(o);
      }
    }
  }
  return {
    /** The depth of the ground as the camera sees it, in the canvas's logarithmic depth. */
    render(camera) {
      const w = Math.max(1, Math.ceil(stage.width / divide)), h = Math.max(1, Math.ceil(stage.height / divide));
      if (!target) { target = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }); target.texture.name = 'cloud-land'; }
      else if (target.width !== w || target.height !== h) target.setSize(w, h);
      turn++;
      if (terrain.visible) surfaces(terrain);
      for (const [k, t] of twins) if (t.turn !== turn) { scene.remove(t.mesh); t.mesh.material.dispose(); twins.delete(k); }
      stage.renderer.setRenderTarget(target); stage.renderer.clear(true, true, false); stage.draw(scene, camera);
      return target.depthTexture;
    },
    /** Gives the memory back; render() starts again. */
    release() { if (target) { target.depthTexture.dispose(); target.dispose(); target = null; } for (const t of twins.values()) { scene.remove(t.mesh); t.mesh.material.dispose(); } twins.clear(); },
    get size() { return target ? [target.width, target.height] : null; },
  };
}
