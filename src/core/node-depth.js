// Depth bias for coplanar layers on the node path (docs/perf/webgpu-port.md "Depth"). Node-only (TSL).
//
// The WebGL path pulls the fragments of airport pavement / paint layers toward the camera by rewriting gl_FragDepth in
// three's logarithmic-depth chunk (world-sf/airports_ground.js depthBias): the view distance d becomes
// d·(1 − 6e-5·layer) − 0.04·layer m. Here the same view-space pull is written as material.depthNode in whichever depth
// mode the backend runs (src/core/renderer-backend.js backend.depth), so the layers stack in the same order and by the
// same metres on every backend:
//   reversed   WebGPU, and WebGL2 with EXT_clip_control: reversed-Z perspective depth (float buffer: precision is not the
//              limit any more; the bias only has to separate the layers)
//   log        WebGL2 without EXT_clip_control: three's logarithmic depth (as on the WebGL path)
//   standard   neither (not used by the backend today; kept for completeness)
// polygonOffset stays on the source material as on the WebGL path (pipeline state; slope units differ between Metal and
// GL, which is why the pull itself is not a polygon offset).
import { positionView, cameraNear, cameraFar, min, viewZToPerspectiveDepth, viewZToReversedPerspectiveDepth, viewZToLogarithmicDepth } from 'three/tsl';

/** Relative and absolute pull of layer n (1 = lowest … 6), the WebGL path's constants. */
export const biasOf = (layer) => ({ scale: 1 - 6e-5 * layer, metres: 0.04 * layer });

/** depthNode for `layer` in depth `mode` ('reversed' | 'log' | 'standard'). */
export function biasedDepthNode(mode, layer) {
  const { scale, metres } = biasOf(layer);
  // view z is negative in front of the camera: d' = d·scale − metres ⇔ z' = z·scale + metres, kept in front of the near plane
  const z = min(positionView.z.mul(scale).add(metres), cameraNear.negate());
  if (mode === 'reversed') return viewZToReversedPerspectiveDepth(z, cameraNear, cameraFar);
  if (mode === 'log') return viewZToLogarithmicDepth(z, cameraNear, cameraFar);
  return viewZToPerspectiveDepth(z, cameraNear, cameraFar);
}
