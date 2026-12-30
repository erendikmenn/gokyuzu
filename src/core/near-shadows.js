// The sun's shadow, reckoned from the camera. three hands every pixel its place in the world and takes it through the shadow's matrix there. A
// float has steps of 3 cm at 335 km from the middle of the map (Ankara), in the place as in the matrix: on an aircraft of 40 m the edge of a
// shadow frayed and trembled as it flew, and any other way to draw the same part (rig-draw-batch.js) frayed it elsewhere. The view matrices are
// multiplied in doubles, so the place seen from the camera is exact; the shadow's matrix gets the camera's place on the processor
// (environment-shadows.js). Nothing more is sent, and near the middle of a map the picture is the same.
// ?nearshadows=0: three's own way. Node path: its own shadows (src/world-sf/node/shadows.js).
import * as THREE from 'three';

const FROM = 'vSunShadowWorldPosition = vec4( worldPosition.xyz, - mvPosition.z );';
const TO = 'vSunShadowWorldPosition = vec4( ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz, - mvPosition.z );';   // (v * M: the turn of the view taken back)

/** The chunk with the place seen from the camera (three's own text if its shape is not the expected one). */
export const placeFromCamera = (chunk) => chunk.replace(FROM, TO);
const own = THREE.ShaderChunk.shadowmap_vertex || '';
export const nearShadows = own.includes(FROM) && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('nearshadows') === '0');
if (nearShadows) THREE.ShaderChunk.shadowmap_vertex = placeFromCamera(own);

const kept = new WeakMap(), _to = new THREE.Matrix4();
/** A cascade's matrix for places seen from `camera`; one per camera and cascade (a picture inside a picture has its own camera). */
export function fromCamera(matrix, camera, i = 0) {
  if (!kept.has(camera)) kept.set(camera, []);
  const e = camera.matrixWorld.elements, out = kept.get(camera)[i] ??= new THREE.Matrix4();
  return out.multiplyMatrices(matrix, _to.makeTranslation(e[12], e[13], e[14]));
}
