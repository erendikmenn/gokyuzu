// The sun's shadow seen from the camera (src/core/near-shadows.js): the shader line that gives way, the matrices of the sun, and the arithmetic of
// both ways in 32 bits at Ankara, 335 km from the middle of the map. A three.js upgrade that changes the chunk shows up here.
import assert from 'node:assert/strict';
import * as THREE from 'three';
globalThis.location = { search: '' };
const original = THREE.ShaderChunk.shadowmap_vertex;
const { nearShadows, fromCamera, placeFromCamera } = await import('../src/core/near-shadows.js');
const chunk = THREE.ShaderChunk.shadowmap_vertex;
assert.ok(nearShadows && chunk !== original && chunk.includes('vSunShadowWorldPosition = vec4( ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz, - mvPosition.z );'), 'the place seen from the camera');
assert.equal(chunk.split('worldPosition').length, original.split('worldPosition').length - 1, 'lamps keep their way'); assert.equal(placeFromCamera('void main() {}'), 'void main() {}');
for (const k of ['meshphysical_vert', 'meshlambert_vert', 'meshphong_vert', 'meshtoon_vert', 'shadow_vert']) { const s = THREE.ShaderChunk[k]; assert.ok(s.indexOf('#include <project_vertex>') >= 0 && s.indexOf('#include <project_vertex>') < s.indexOf('#include <shadowmap_vertex>'), `${k}: mvPosition is there`); }

const f = Math.fround, gpu = (M) => Float32Array.from(M.elements);
const mul = (E, [x, y, z, w]) => [0, 1, 2, 3].map((r) => f(f(f(E[r] * x) + f(E[r + 4] * y)) + f(f(E[r + 8] * z) + f(E[r + 12] * w))));
const back = (E, [x, y, z]) => [0, 1, 2].map((c) => f(f(f(E[c * 4] * x) + f(E[c * 4 + 1] * y)) + f(E[c * 4 + 2] * z)));   // v * mat3(E)
function worst(at) {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 1e5); cam.position.copy(at).add(new THREE.Vector3(18, 6, 25)); cam.lookAt(at); cam.updateMatrixWorld(true);
  const sun = new THREE.OrthographicCamera(-60, 60, 60, -60, 1, 900); sun.position.copy(at).add(new THREE.Vector3(200, 300, 100)); sun.lookAt(at); sun.updateMatrixWorld(true);
  const S = new THREE.Matrix4().makeTranslation(0.5, 0.5, 0.5).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5)).multiply(sun.projectionMatrix).multiply(sun.matrixWorldInverse);
  const part = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.3, 1.1, -0.2)).setPosition(at), V = gpu(cam.matrixWorldInverse), MV = gpu(new THREE.Matrix4().multiplyMatrices(cam.matrixWorldInverse, part)), M = gpu(part), far = gpu(S), near = gpu(fromCamera(S, cam));
  const out = [0, 0], truth = new THREE.Matrix4().multiplyMatrices(S, part);
  for (let i = 0; i < 400; i++) {
    const p = [Math.sin(i) * 17, Math.sin(i * 1.7) * 3, Math.cos(i * 2.3) * 19].map(f), t = new THREE.Vector3(...p).applyMatrix4(truth), [a, b] = [mul(far, [...mul(M, [...p, 1]).slice(0, 3), 1]), mul(near, [...back(V, mul(MV, [...p, 1])), 1])];
    [a, b].forEach((v, k) => { out[k] = Math.max(out[k], Math.hypot(v[0] - t.x, v[1] - t.y) * 120); });   // (metres across the shadow map of 120 m)
  }
  return out;
}
const ankara = worst(new THREE.Vector3(334571, 1200, 109823)), bridge = worst(new THREE.Vector3(975, 300, 2817));
assert.ok(ankara[0] > 0.02, `three's way is ${ankara[0].toFixed(3)} m off there`); assert.ok(ankara[1] < 2e-4, `seen from the camera ${ankara[1]} m`); assert.ok(bridge[0] < 2e-3 && bridge[1] < 2e-4, 'and near the middle there is nothing to see');

// the sun of the game hands out such matrices, each camera has its own
const { createShadowEconomy } = await import('../src/world-sf/environment-shadows.js');
const M = [new THREE.Matrix4().makeScale(2, 2, 2), new THREE.Matrix4().makeRotationX(1)];
const sun = { castShadow: true, shadow: { mapSize: new THREE.Vector2(64, 64), map: null, _matrices: M, _cascadeData: [0, 0], _frameExtents: new THREE.Vector2(2, 1), updateMatrices() {}, getViewportCount: () => 2, getMatrix(i) { return this._matrices[i]; } } };
const renderer = { properties: { get: () => ({}) }, shadowMap: { enabled: true, autoUpdate: false, render() {} } };
createShadowEconomy(renderer, sun);
assert.equal(sun.shadow.getMatrix(0), M[0], 'before any picture');
const view = (x) => { const c = new THREE.PerspectiveCamera(); c.position.set(x, 2, 3); c.updateMatrixWorld(true); return c; }, one = view(1000), two = view(-5);
const place = new THREE.Vector3(1004, 1, 7), seen = (c) => place.clone().sub(c.position);
renderer.shadowMap.render([], null, one); const A = [sun.shadow.getMatrix(0), sun.shadow.getMatrix(1)];
renderer.shadowMap.render([], null, two); const B = [sun.shadow.getMatrix(0), sun.shadow.getMatrix(1)];   // (a picture inside the first one)
for (let i = 0; i < 2; i++) for (const [m, c] of [[A[i], one], [B[i], two]]) assert.ok(seen(c).applyMatrix4(m).distanceTo(place.clone().applyMatrix4(M[i])) < 1e-9, 'the same spot of the map');
assert.ok(A[0] !== B[0] && A[0] !== M[0] && M[0].elements[12] === 0, 'and the shadow pass keeps its own');
one.position.x = 1300; one.updateMatrixWorld(true); renderer.shadowMap.render([], null, one); assert.equal(sun.shadow.getMatrix(0), A[0]); assert.ok(seen(one).applyMatrix4(A[0]).distanceTo(place.clone().applyMatrix4(M[0])) < 1e-9, 'it follows the camera while the map stands still');
console.log('near-shadows: tamam', ankara.map((v) => `${(v * 1000).toFixed(2)} mm`).join(' → '));
