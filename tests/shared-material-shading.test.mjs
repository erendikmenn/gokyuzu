// Meshes that share a material share its program. three links the program of a mesh without normals with flat shading (normals from the screen's
// derivatives), and when the next mesh with that material has normals it does not look again: what is thinner than a pixel, or round, then has the
// wrong light. (The merged copies a landmark batch had taken over had let go of their normals: the cables of the Bosphorus bridge in one grey.)
// Here the real layer runs on a stub renderer that asks three's own code which program a mesh gets, and keeps the last one per material, as three does.
//   node tests/shared-material-shading.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { createLandmarks } from '../src/world-sf/landmarks.js';
import { mergeStatic } from '../src/aircraft/merge-static.js';
import { depthStandIns } from '../src/core/shadow-programs.js';

const NONE = Object.fromEntries(['sun', 'directional', 'point', 'spot', 'spotLightMap', 'rectArea', 'hemi', 'sunShadowMap', 'directionalShadowMap', 'pointShadowMap', 'spotShadowMap'].map((k) => [k, []]));
const lights = { ...NONE, numSpotLightShadowsWithMaps: 0, numLightProbes: 0 }, scene = new THREE.Scene();
const three = WebGLPrograms({ getRenderTarget: () => null, state: { buffers: { depth: { getReversed: () => false } } }, outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping, shadowMap: { enabled: false, type: 0 } },
  { get: () => null }, { has: () => false }, { precision: 'highp', getMaxPrecision: (p) => p, logarithmicDepthBuffer: false }, {}, { numPlanes: 0, numIntersection: 0 });

function programs() {
  const kept = new Map(), all = new Map();   // material → is its present program flat; → the keys of all it was given
  const link = (o) => { for (const m of [].concat(o.material)) { const p = three.getParameters(m, lights, [], scene, o, []); kept.set(m, p.flatShading); if (!all.has(m)) all.set(m, new Set()); all.get(m).add(three.getProgramCacheKey(p)); } };
  return {
    all,
    /** renderer.compile: every mesh below, hidden ones too. */
    compile(root) { root.traverse((o) => { if (o.isMesh && o.material) link(o); }); },
    /** What a frame would draw with flat shading though it has normals. */
    flat(root) {
      const bad = [];
      root.traverseVisible((o) => {
        if (!o.isMesh || !o.layers.mask || !o.geometry.attributes.normal?.count) return;
        for (const m of [].concat(o.material)) { if (!kept.has(m)) link(o); if (kept.get(m) && !m.flatShading) bad.push(`${o.name || o.type}: ${m.name}`); }
      });
      return bad;
    },
  };
}

const wall = (x, set) => { const o = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10).translate(x, 5, 0), new THREE.MeshStandardMaterial({ name: 'wall', ...set })); o.name = `wall ${x}`; return o; };
{
  // near (its plain walls are one mesh with the shared lm_far), middle and far (drawn by batches)
  const model = (url) => { const g = new THREE.Group(), t = new THREE.Texture({ width: 4, height: 4 }); g.name = url; g.add(wall(0), wall(40)); if (url === 'l0') g.add(wall(80, { map: t })); return g; };
  const AT = { x: 5000, z: -3000 }, cam = new THREE.PerspectiveCamera(), P = programs();
  const def = { id: 'x', name: 'X', heading: 0.3, origin: AT, base: 'terrain', footprint: [[0, 0]], bounds: { min: [-10, 0, -10], max: [90, 12, 10] }, collision: [], lights: [], lods: [{ url: 'l0', dist: 1500 }, { url: 'l1', dist: 3000 }, { url: 'l2', dist: 99999 }] };
  const lm = await createLandmarks({
    scene, focus: { x: 0, z: 0 }, quality: { id: 'high', shadows: true, landmarkLodScale: 1 },
    renderer: { isWebGLRenderer: true, shadowMap: { enabled: true, render() {} }, domElement: { height: 900 }, capabilities: {}, extensions: { has: () => true } },
    terrain: { getHeight: () => 10, isWater: () => false, levelAt: () => 1 },
    loader: { loadJSON: async () => structuredClone({ landmarks: [def] }), loadGLTF: async (url) => ({ scene: model(url) }) },
    precompile: async (o) => { P.compile(o); return o; },
  });
  P.compile(lm.object);   // (the pre-warm behind the loading screen: the batch opened in advance is still empty)
  const fly = async (d) => { cam.position.set(AT.x, 60, AT.z + d); cam.updateMatrixWorld(true); for (let k = 0; k < 6; k++) { lm.update(0.05, cam); await new Promise((r) => setTimeout(r, 2)); } return lm.items[0].shown; };
  const seen = [];
  for (const d of [100, 2200, 7000, 2200, 100]) { seen.push(await fly(d)); assert.deepEqual(P.flat(lm.object), [], `LOD${seen.at(-1)}: nothing with normals is drawn flat`); }
  assert.deepEqual(seen, [0, 1, 2, 1, 0], 'every LOD was shown, the near one again after the others');
  const names = [...P.all].map(([m, k]) => [m.name, k.size]);
  for (const n of ['lm_far', 'lm_mid']) assert.ok(names.some(([name]) => name === n), `${n} was there`);
  assert.deepEqual(names.filter(([, k]) => k > 1), [], 'one program per material: what is linked in advance is what draws');
  // does this test see it? One mesh without normals, linked last
  const own = []; lm.items[0].lods[0].traverse((o) => { if (o.userData.lmFar) own.push(o); }); assert.equal(own.length, 1, 'the near model has a mesh of its own with the shared material');
  const bare = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', own[0].geometry.attributes.position), own[0].material); P.compile(bare);
  assert.equal(P.flat(lm.object).length, 1, 'a mesh without normals on that material is noticed');
}
{
  // the A320's merged parts leave their nodes in the model, empty, with the same material
  const root = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ name: 'paint' }), P = programs();
  for (const n of ['wing_L', 'wing_R']) { const o = wall(0); o.name = n; o.material = paint; root.add(o); }
  const { merged, originals } = mergeStatic(root, ['wing_L', 'wing_R']); assert.deepEqual([merged.length, originals.length], [1, 2]);
  P.compile(root); assert.deepEqual(P.flat(root), [], 'merged aircraft parts keep their smooth shading');
  assert.equal(P.all.get(paint).size, 1, 'the emptied parts ask for no program of their own');
  for (const o of root.children) o.castShadow = true;
  assert.equal(depthStandIns(root).length, 1, '... in the shadow pass neither');
  assert.ok(originals.every((o) => o.geometry.attributes.position.count === 0) && new THREE.Box3().setFromObject(originals[0]).isEmpty(), 'they hold no vertices');
}
console.log('PASS shared materials: no mesh with normals gets the flat program of one without');
