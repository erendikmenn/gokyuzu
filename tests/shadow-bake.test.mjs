// Shadow proxies' vertices (src/core/shadow-proxy.js bakePositions, proxyGeometry): read from the arrays directly, the same
// numbers three's accessors give, for the layouts GLTFLoader makes (floats, normalized integers, interleaved).
//   node tests/shadow-bake.test.mjs
import * as THREE from 'three';
import { bakePositions, proxyGeometry, proxyGeometrySteps } from '../src/core/shadow-proxy.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `: ${info}` : ''}`); };
const N = 500, M = new THREE.Matrix4().compose(new THREE.Vector3(1200, -3, 40), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.1, -0.4)), new THREE.Vector3(2, 0.5, 3));
const rnd = (T, n) => T.from({ length: n }, (_, i) => (T === Float32Array ? Math.sin(i * 7.1) * 90 : Math.round(Math.sin(i * 7.1) * (T.BYTES_PER_ELEMENT === 1 ? 128 : 32768)) + (/^Uint/.test(T.name) ? (T.BYTES_PER_ELEMENT === 1 ? 128 : 32768) : 0)));
const layouts = {
  'floats': new THREE.BufferAttribute(rnd(Float32Array, N * 3), 3),
  'int16, normalized': new THREE.BufferAttribute(rnd(Int16Array, N * 3), 3, true),
  'uint16, normalized, interleaved': new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(rnd(Uint16Array, N * 4), 4), 3, 0, true),
  'int8, normalized, interleaved with an offset': new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(rnd(Int8Array, N * 8), 8), 3, 4, true),
  'int16, not normalized': new THREE.BufferAttribute(rnd(Int16Array, N * 3), 3),
};
const p = new THREE.Vector3();
for (const [name, P] of Object.entries(layouts)) {
  const out = new Float32Array((N + 2) * 3), want = new Float32Array((N + 2) * 3);
  bakePositions(out, 2, P, M);
  for (let i = 0; i < N; i++) p.fromBufferAttribute(P, i).applyMatrix4(M).toArray(want, (i + 2) * 3);
  const off = out.reduce((a, v, i) => Math.max(a, Math.abs(v - want[i])), 0);
  check(name, off < 1e-3, `largest difference ${off}`);
}
{
  const a = new THREE.BufferGeometry().setAttribute('position', layouts.floats), b = new THREE.BufferGeometry().setAttribute('position', layouts['int16, normalized']);
  b.setIndex([2, 1, 0]);
  const g = proxyGeometry([a, b], [new THREE.Matrix4(), M]), I = g.index;
  p.fromBufferAttribute(b.attributes.position, 2).applyMatrix4(M);
  const q = new THREE.Vector3().fromBufferAttribute(g.attributes.position, I.getX(N));
  check('several geometries: indices follow, each with its matrix', I.count === N + 3 && I.getX(N) === N + 2 && q.distanceTo(p) < 1e-3);
  const it = proxyGeometrySteps([a, b], [new THREE.Matrix4(), M]); let steps = 0, r; while (!(r = it.next()).done) steps++;
  const whole = (x) => Buffer.from(x.array.buffer), h = r.value;
  check('in slices: a place to stop after each, the same bytes', steps === 2 && whole(h.attributes.position).equals(whole(g.attributes.position)) && whole(h.index).equals(whole(I)) && h.boundingSphere.equals(g.boundingSphere), `${steps} steps`);
  const same = proxyGeometry([a]);
  check('without matrices: the positions as they are', same.attributes.position.array.every((v, i) => v === layouts.floats.array[i]));
}
process.exit(failed ? 1 : 0);
