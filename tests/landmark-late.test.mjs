// A landmark's LODs when things change around them (src/world-sf/landmarks.js, the real layer on a stub renderer): shadows
// turned on in flight, finer terrain or a new preset while an LOD still waits for its programs and textures.
//   node tests/landmark-late.test.mjs
import * as THREE from 'three';
import { createLandmarks } from '../src/world-sf/landmarks.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `: ${info}` : ''}`); };
const texture = () => { const t = new THREE.Texture({ width: 4, height: 4 }); t.needsUpdate = true; return t; };
/** Three sheds of 10 m, modelled on ground 2 with their feet at 0. */
function model(anchored, plain) {   // plain: without textures, as the far LODs are
  const root = new THREE.Group(); root.name = 'lod';
  for (const x of [0, 40, 80]) {
    const g = new THREE.BoxGeometry(10, 10, 10).translate(x, 5, 0), n = g.attributes.position.count;
    if (anchored) g.setAttribute('_anchor', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [x, 2, 0][i % 3]), 3));
    root.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial(plain ? { name: 'wall' } : { map: texture(), name: 'wall' })));
  }
  return root;
}
const AT = { x: 5000, z: -3000 }, NEAR = [AT.x, 60, AT.z + 100], FAR = [AT.x, 60, AT.z + 7000], MID = [AT.x, 60, AT.z + 4500];
const tick = () => new Promise((r) => setTimeout(r, 2));
async function world({ shadows, anchored = false, instances = null, far = false, twin = false, playable = false }) {   // far: a third LOD, drawn by the far batch, that waits from the start
  const made = {};   // (twin: a second landmark on the same model, which the loader keeps)
  let level = 1, ground = () => 10, hold = far; const gate = [], cam = new THREE.PerspectiveCamera(), scene = new THREE.Scene();
  const def = { id: 'x', name: 'X', heading: 0.3, origin: AT, base: 'terrain', anchored, instances, footprint: [[0, 0]], bounds: { min: [-10, 0, -10], max: [90, 12, 10] }, collision: [], lights: [], lods: far ? [{ url: 'l0', dist: 1500 }, { url: 'l1', dist: 3000 }, { url: 'l2', dist: 99999 }] : [{ url: 'l0', dist: 1500 }, { url: 'l1', dist: 99999 }] };
  const lm = await createLandmarks({
    scene, focus: { x: 0, z: 0 }, quality: { id: shadows ? 'high' : 'low', shadows, landmarkLodScale: 1 },
    renderer: { isWebGLRenderer: true, shadowMap: { enabled: true, render() {} }, domElement: { height: 900 }, capabilities: {}, extensions: { has: () => far } },
    terrain: { getHeight: (x, z) => ground(x, z), isWater: () => false, levelAt: () => level },
    loader: { loadJSON: async () => structuredClone({ landmarks: twin ? [def, { ...def, id: 'y', name: 'Y' }] : [def] }), loadGLTF: async (url) => (twin ? (made[url] ??= { scene: model(anchored, false) }) : { scene: model(anchored, url === 'l2') }) },
    playable,
    precompile: (o) => (hold ? new Promise((r) => gate.push(() => r(o))) : Promise.resolve(o)),
  });
  scene.add(lm.object);
  const w = {
    lm, item: lm.items[0],
    async fly(at, secs = 0.2) { cam.position.set(...at); cam.updateMatrixWorld(true); for (let t = 0; t < secs; t += 0.05) lm.update(0.05, cam); await tick(); lm.update(0.05, cam); },
    finer(f) { level++; ground = f; }, hold() { hold = true; }, async release() { hold = false; for (const f of gate.splice(0)) f(); await tick(); },
    parts() { const src = []; let proxy = null; w.item.lods[0].traverse((m) => { if (m.userData.shadowProxy) proxy = m; else if (m.isMesh) src.push(m); }); return { src, proxy }; },
  };
  return w;
}
const lowest = (m, M = m.matrixWorld) => { const v = new THREE.Vector3(), P = m.geometry.attributes.position; let y = Infinity; for (let i = 0; i < P.count; i++) y = Math.min(y, v.fromBufferAttribute(P, i).applyMatrix4(M).y); return Math.round(y * 100) / 100; };
const origin = (m) => new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
const HIGH = { id: 'high', shadows: true, landmarkLodScale: 1 }, LOW = { ...HIGH, id: 'low', shadows: false };

{
  const w = await world({ shadows: false }); await w.fly(NEAR);
  check('shadows off: no proxy', !w.parts().proxy && w.parts().src.every((m) => !m.castShadow));
  w.lm.setQuality(HIGH); await w.fly(NEAR);
  const { src, proxy } = w.parts();
  check('shadows turned on in flight: the landmark casts through its proxy', !!proxy && proxy.castShadow && src.every((m) => !m.castShadow && m.receiveShadow));
  check('the proxy stands where the landmark stands', !!proxy && origin(proxy).distanceTo(origin(src[0])) < 1e-3, proxy && origin(proxy).toArray().map(Math.round).join(' '));
  w.lm.setQuality(LOW); w.lm.setQuality(HIGH); w.lm.setQuality(LOW);
  let n = 0; w.item.lods[0].traverse((m) => { if (m.userData.shadowProxy) n++; });
  check('off and on again: still one proxy, and it casts no more', n === 1 && !w.parts().proxy.castShadow, String(n));
}
{
  const w = await world({ shadows: true, anchored: true }); await w.fly(FAR);
  w.hold(); await w.fly(NEAR);
  check('the near LOD waits', !w.item.lods[0] && !!w.item.pending[0]);
  w.finer((x) => (x > AT.x + 20 ? 16 : 10)); await w.fly(NEAR, 8);
  await w.release(); await w.fly(NEAR);
  const { src, proxy } = w.parts();
  check('finer terrain while it waited: its sheds stand on it', src.map((m) => lowest(m)).join(' ') === '8 14 14', src.map((m) => lowest(m)).join(' '));
  check('... and so does the shadow', !!proxy && lowest(proxy) === 8 && proxy.geometry.boundingSphere.center.y > 5);
}
{
  const w = await world({ shadows: true, instances: [[0, 0, 0, 0, 1], [60, 0, 0, 0, 1]] }); await w.fly(FAR);
  w.hold(); await w.fly(NEAR); w.finer(() => 25); await w.fly(NEAR, 8); await w.release(); await w.fly(NEAR);
  const im = w.item.lods[0].children[0], M = new THREE.Matrix4(); im.getMatrixAt(1, M);
  check('copies of one model: placed again too', lowest(im, M.premultiply(im.matrixWorld)) === 25, String(lowest(im, M)));
}
{
  const w = await world({ shadows: false }); await w.fly(FAR);
  w.hold(); await w.fly(NEAR); w.lm.setQuality(HIGH); await w.release(); await w.fly(NEAR);
  const { src, proxy } = w.parts();
  check('shadows turned on while it waited: it casts and receives', !!proxy && proxy.castShadow && src.every((m) => m.receiveShadow));
  const v = await world({ shadows: true }); await v.fly(FAR);
  v.hold(); await v.fly(NEAR); v.lm.setQuality(LOW); await v.release(); await v.fly(NEAR);
  const q = v.parts();
  check('turned off while it waited: neither', !(q.proxy && q.proxy.castShadow) && q.src.every((m) => !m.castShadow && !m.receiveShadow));
}
{
  const w = await world({ shadows: true, anchored: true, far: true }); await w.fly(MID);
  const waits = !w.item.lods[2] && !!w.item.pending[2];
  w.finer((x) => (x > AT.x + 20 ? 16 : 10)); await w.fly(MID, 8); await w.release(); await w.fly(MID);
  let batch = null; w.lm.object.traverse((m) => { if (m.isBatchedMesh) batch = m; });
  const P = batch?.geometry.attributes.position, M = new THREE.Matrix4(), v = new THREE.Vector3(), tops = new Set();
  if (batch) { batch.getMatrixAt(0, M); const r = batch.getGeometryRangeAt(0); for (let i = r.vertexStart; i < r.vertexStart + r.vertexCount; i++) tops.add(Math.round(v.fromBufferAttribute(P, i).applyMatrix4(M).y)); }
  check('far LOD that waited: the far batch draws it at the new heights', waits && [...tops].sort((a, b) => a - b).join(' ') === '8 14 18 24', [...tops].sort((a, b) => a - b).join(' '));
}
{
  // in flight an LOD is built over several frames (src/core/slices.js); here every look at the clock is 10 ms later: a frame at every place to stop (these sheds: one each, before the shadow copy is used)
  const real = performance.now;
  let t = 0, frames = 0; performance.now = () => (t += 10); globalThis.requestAnimationFrame = (f) => { frames++; setTimeout(f, 0); };
  try {
    const w = await world({ shadows: true, anchored: true, twin: true, playable: true }); await w.fly(FAR);
    const [x, y] = w.lm.items; frames = 0;
    for (let k = 0; k < 200 && !(x.lods[0] && y.lods[0]); k++) { await w.fly(NEAR, 0.05); if (k === 0) w.finer((px) => (px > AT.x + 20 ? 16 : 10)); }
    await w.fly(NEAR, 8);
    const look = (it) => { const src = []; let px = null; it.lods[0].traverse((m) => { if (m.userData.shadowProxy) px = px ? 'two' : m; else if (m.isMesh) src.push(m); }); return { src, px }; }, a = look(x), b = look(y);
    check('in flight: built over several frames', frames >= 2, `${frames} frames`);
    check('two landmarks on one model: each its own, whole, with one proxy', x.lods[0] !== y.lods[0] && [a, b].every(({ src, px }) => src.length === 3 && px?.castShadow && src.every((m) => !m.castShadow && m.receiveShadow)), [a, b].map(({ src, px }) => `${src.length}/${px?.name}`).join(' '));
    check('... and on the ground that came meanwhile, shadows too', [a, b].every(({ src, px }) => src.map((m) => lowest(m)).join(' ') === '8 14 14' && lowest(px) === 8), [a, b].map(({ src }) => src.map((m) => lowest(m)).join(' ')).join(' | '));
  } finally { performance.now = real; delete globalThis.requestAnimationFrame; }
}
process.exit(failed ? 1 : 0);
