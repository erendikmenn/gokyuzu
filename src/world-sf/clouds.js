// Volumetric clouds (?hava=; docs/visual/hava.md): loaded only where clouds-gate.js lets them in.
import * as THREE from 'three';
import { installCloudStage, screenTriangle } from './cloud-stage.js';
import { sheetMaterial } from './cloud-sheet.js';

/** @param {{renderer, state, wanted: {kind: string, seed: number}, params: URLSearchParams, samples: number}} o  state: main.js's (world, rig) */
export function installClouds({ renderer, state, wanted, params, samples }) {
  const { scene, camera } = state, env = state.world.environment, clouds = { kind: wanted.kind, seed: wanted.seed, enabled: true };
  const material = sheetMaterial(params), u = material.uniforms;
  const mesh = new THREE.Mesh(screenTriangle(), material);
  mesh.name = 'clouds';
  const key = env.sunColor;
  u.uLight.value.set(key.r, key.g, key.b).multiplyScalar(0.25).addScalar(env.night ? 0.02 : 0.12);

  /** Up to here (m along the view) things belong to the own aircraft: clouds are neither ended by them nor drawn over them. */
  function own() {
    const rig = state.rig && state.rig.object;
    if (!rig) return 1;
    return Math.min(400, camera.position.distanceTo(rig.position) + ((state.rig.bounds && state.rig.bounds.length) || 20) * 0.7);
  }
  clouds.stage = installCloudStage({
    renderer, scene, camera, samples, mesh,
    enabled: () => clouds.enabled && !state.halted,
    needsDepth: () => (params.get('levha') || '').split(',')[3] === '1',
    below: () => camera.position.y < u.uSheet.value.x,
    prepare(cam, stage) {
      u.tDepth.value = stage.depth; u.uDepth.value = !!stage.depth;
      u.uFar.value = cam.far;
      u.uOwn.value = own();
      u.uInvProj.value.copy(cam.projectionMatrixInverse);
      u.uCamRot.value.setFromMatrix4(cam.matrixWorld);
    },
  });
  clouds.mesh = mesh;
  return clouds;
}
