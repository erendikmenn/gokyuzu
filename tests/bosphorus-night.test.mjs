// The WebGL night sink is populated before the LOD is merged. Every registered surface
// must still be drawn, including when shader prewarming has already visited its material.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createLandmarks, collapseLod, lampSpacing, prepareLandmarkStandIn, prepareMaterials} from '../src/world-sf/landmarks.js';
import {NIGHTFX} from '../src/world-sf/night.js';
import {readGlb} from '../tools/assets/lib/glb.mjs';

function checkNight(root, expected, lod) {
  prepareLandmarkStandIn(root, lod, false, true);
  const warmKeys = new Map();
  root.traverse(o => {
    if (o.isMesh && o.material.name.endsWith('_tower_bridgeled')) warmKeys.set(o.material, o.material.customProgramCacheKey());
  });
  const sink = {warn: [], lamp: [], bridge: new Map()};
  prepareMaterials(root, sink);
  for (const [m, key] of warmKeys) {
    assert.match(key, /^lm-tower-wash-/);
    assert.equal(key, m.customProgramCacheKey());
  }
  assert.deepEqual([...sink.bridge.keys()].map(m => m.name).sort(), [...expected].sort());
  collapseLod(root, sink.bridge);
  const drawn = new Set();
  root.traverseVisible(o => { if (o.isMesh) drawn.add(o.material); });
  for (const m of sink.bridge.keys()) assert.ok(drawn.has(m), m.name+' lost after merge');
  const after = {warn: [], lamp: [], bridge: new Map()};
  prepareMaterials(root, after);
  assert.deepEqual(new Set(after.bridge.keys()), new Set(sink.bridge.keys()));
  return drawn;
}

test('untextured night edge and YSS ropes keep material identity while ordinary materials merge', () => {
  const root = new THREE.Group();
  const night = ['bs_fsm_1_edge_bridgeled','bs_yss_1_main_cable','bs_yss_1_suspender_cable','bs_fsm_far_tower_bridgeled'];
  for (const name of [...night, 'sf_stone', 'ist2_paint', 'ist2_concrete']) {
    const material = new THREE.MeshStandardMaterial();
    material.name = name;
    root.add(new THREE.Mesh(new THREE.BoxGeometry(),material));
  }
  const drawn = checkNight(root, night, 1);
  assert.deepEqual([...drawn].map(m => m.name).sort(), [...night,'lm_far'].sort());
});

test('prewarmed warning and road lamps retain their independent night controls', () => {
  const root = new THREE.Group();
  const materials = ['ist_warn_emit', 'ist_lamp_emit', 'ist_paint'].map(name => {
    const m = new THREE.MeshStandardMaterial({emissive: 0xffffff, emissiveIntensity: 0.75});
    m.name = name;
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
    return m;
  });
  prepareLandmarkStandIn(root, 1, false);
  const sink = {warn: [], lamp: [], bridge: new Map()};
  prepareMaterials(root, sink);
  assert.deepEqual(sink.warn, [materials[0]]);
  assert.deepEqual(sink.lamp, [materials[1]]);
  collapseLod(root);
  assert.ok(root.children.some(o => o.material === sink.warn[0]));
  const merged = root.children.find(o => o.material.name === 'lm_far');
  const emission = merged.geometry.attributes.aLmEmit;
  const flags = Array.from({length: emission.count}, (_, i) => emission.getW(i));
  assert.deepEqual(new Set(flags), new Set([0, 1]));
  assert.ok(merged.material.userData.uniforms.uLmLamp);
});

for (const [id, color, gain] of [['bogazici',0xffd2a0,0.42], ['fsm',0xd6e2ff,0.42], ['yss',0xfa2534,0.82]]) {
  test(id+' tower flood follows the live night factor and restores its day emission', async () => {
    const material = new THREE.MeshStandardMaterial({emissive: 0xcabda8, emissiveIntensity: 0.1});
    material.name = 'bs_'+id+'_0_tower_bridgeled';
    const day = material.emissive.clone().multiplyScalar(material.emissiveIntensity);
    const scene = new THREE.Scene();
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    const def = {id, base:'sea', heading:0, origin:{x:0,z:0}, shadows:false, lods:[{url:'tower',dist:2000}]};
    const layer = await createLandmarks({nightK:1, scene, loader:{
      loadJSON:async () => ({landmarks:[def]}), loadGLTF:async () => ({scene:model}),
    }});
    await layer.ready;
    const shader = {uniforms:{}, vertexShader:'#include <begin_vertex>', fragmentShader:'#include <emissivemap_fragment>'};
    material.onBeforeCompile(shader);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 20000);
    for (const night of [0, 0.5, 1, 0]) {
      layer.setNight(night);
      layer.update(0.1, camera);
      assert.equal(shader.uniforms.uTowerNight.value, night);
      const expected = day.clone().lerp(new THREE.Color(color).multiplyScalar(gain), night);
      assert.deepEqual(material.emissive.toArray(), expected.toArray());
    }
    assert.match(shader.fragmentShader, /mix\(1\.0, wash, uTowerNight\)/);
  });
}

test('day, disabled night bridge effects and WebGPU each merge the distant tower into the deck', async () => {
  for (const [nightK, bridge, gpu] of [[0,true,false], [1,false,false], [1,true,true], [1,true,false]]) {
    const model = new THREE.Group();
    for (const name of ['bs_fsm_far_tower_bridgeled','deck','wire']) {
      const mat = new THREE.MeshStandardMaterial();
      mat.name = name;
      model.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
    }
    const def = {id:'fsm', base:'sea', origin:{x:0,z:0}, heading:0, shadows:false, lods:[{url:'far',dist:2000}]};
    const previous = NIGHTFX.bridge;
    try {
      NIGHTFX.bridge = bridge;
      const layer = await createLandmarks({scene:new THREE.Scene(), nightK, renderer:{isWebGPURenderer:gpu}, loader:{
        loadJSON:async () => ({landmarks:[def]}), loadGLTF:async () => ({scene:model}),
      }});
      await layer.ready;
      const materials = model.children.map(o => o.material.name).sort();
      assert.deepEqual(materials, nightK && bridge && !gpu ? ['bs_fsm_far_tower_bridgeled','lm_far'] : ['lm_far']);
    } finally {
      NIGHTFX.bridge = previous;
    }
  }
});

// Asset-backed suites decode Draco GLBs with the asset tools' packages (tools/assets: npm install there). A checkout
// without them skips these suites, as one without the built assets does.
const DECODERS = (() => {
  try {
    const r = createRequire(new URL('../tools/assets/package.json', import.meta.url));
    for (const n of ['draco3dgltf', '@gltf-transform/core', '@gltf-transform/extensions']) r.resolve(n);
    return true;
  } catch { return false; }
})();
const dir = new URL('../assets/ist/landmarks/',import.meta.url);
const pack = new URL('../packs/prewarm.glb', dir);
test('packed tower stand-ins cover the desktop and phone material variants at each bridge origin', {
  skip: !fs.existsSync(pack) || !['bogazici','fsm','yss'].every(id => fs.existsSync(new URL(id+'.glb',dir))),
}, () => {
  const {json} = readGlb(fs.readFileSync(pack));
  const models = JSON.parse(fs.readFileSync(new URL('index.json', dir))).landmarks;
  const variants = (mat) => [!!mat.pbrMetallicRoughness?.baseColorTexture, !!mat.normalTexture,
    ...Object.keys(mat.extensions || {}).sort()].join(',');
  for (const id of ['bogazici','fsm','yss']) {
    const {origin, lods} = models.find(m => m.id === id);
    for (const [suffix, lod] of [['',0],['.phone',0],['_lod1',1],['_lod2',2],['_lod3',3]]) {
      const file = new URL(id+suffix+'.glb',dir);
      const towers = readGlb(fs.readFileSync(file)).json.materials.filter(m => m.name.endsWith('_tower_bridgeled'));
      assert.ok(towers.length && lod < lods.length);
      for (const tower of towers) {
        const found = json.nodes.some(n => {
          if (n.extras?.prewarm !== 'landmark' || n.extras.lod !== lod) return false;
          const mat = json.materials[json.meshes[n.mesh].primitives[0].material];
          return mat.name.startsWith('bs_'+id+'_') && mat.name.endsWith('_tower_bridgeled') &&
            variants(mat) === variants(tower) && n.extras.at.some(([x,z]) => x === Math.round(origin.x) && z === Math.round(origin.z));
        });
        assert.ok(found, 'missing stand-in for '+id+suffix+' '+tower.name);
      }
    }
  }
});

for (const key of ['bogazici','fsm','yss']) {
  test(key+' night selectors survive all exported LODs and the phone variant', {
    skip: !DECODERS || !fs.existsSync(new URL(key+'.glb',dir)),
  }, async t => {
    const require = createRequire(new URL('../tools/assets/package.json', import.meta.url));
    const {NodeIO} = require('@gltf-transform/core');
    const {ALL_EXTENSIONS} = require('@gltf-transform/extensions');
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
      'draco3d.decoder': await require('draco3dgltf').createDecoderModule(),
    });
    const loader = new GLTFLoader();
    // Node has no image decoder. Preserve each material's actual texture slots and every
    // non-image extension (notably KHR_materials_specular) as the game loader would.
    loader.register(parser => {
      const get = parser.getDependency.bind(parser);
      parser.getDependency = (kind, index) => kind === 'texture' ? Promise.resolve(new THREE.Texture()) : get(kind,index);
      return {name:'node-test-images'};
    });
    for (const [suffix,lod] of [['',0],['.phone',0],['_lod1',1],['_lod2',2],['_lod3',3]]) {
      const doc = await io.read(fileURLToPath(new URL(key+suffix+'.glb',dir)));
      doc.getRoot().listExtensionsUsed().find(e=>e.extensionName==='KHR_draco_mesh_compression').dispose();
      const bytes = await io.writeBinary(doc);
      const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
      if (lod>=2) {
        const day = scene.clone();
        prepareMaterials(day, {warn:[], lamp:[]});
        collapseLod(day);
        const surfaces = [];
        day.traverseVisible(o => { if (o.isMesh) surfaces.push(o.material.name); });
        assert.deepEqual(surfaces, ['lm_far']);
      }
      const tag = 'bs_'+key+'_'+(lod>=2 ? 'far' : lod);
      const expected = [tag+'_tower_bridgeled'];
      if (lod<2 && key!=='bogazici') expected.push(tag+'_edge_bridgeled');
      if (lod<2 && key==='yss') expected.push(tag+'_cap_tower_bridgeled',tag+'_main_cable',tag+'_suspender_cable');
      const drawn = checkNight(scene,expected,lod);
      if (lod>=2) assert.deepEqual([...drawn].map(m=>m.name).sort(),[...expected,'lm_far'].sort());
      t.diagnostic(key+suffix+' after collapse '+drawn.size+' materials');
    }
  });
}

test('crowded bridge lamps share the light of the pixels they share', () => {
  const rope = (n) => Array.from({length: n}, (_, i) => ({p: [0, (i % 10) * 3, Math.floor(i / 10) * 12]}));
  assert.ok(lampSpacing(rope(1000)) < 9 && lampSpacing(rope(1000)) > 4, 'ropes 12 m apart with a lamp every 3 m: about 6 m');
  assert.equal(lampSpacing([{p: [0, 0, 0]}, {p: [400, 0, 0]}]), 30, 'lone lamps are not dimmed for each other');
  // The sum over one pixel stays under full white from any distance once the smallest discs (3.5 px) overlap.
  const spacing = lampSpacing(rope(1000));
  for (const d of [1500, 3000, 6000]) {
    const apart = spacing * 800 / (d * 3.5), t = Math.min(1, Math.max(0, (apart - 0.4) / 0.6)),
      crowd = Math.min(1, (0.35 + 0.55 * t * t * (3 - 2 * t)) * apart * apart), sum = 0.55 * (Math.PI / 4) / (apart * apart) * crowd;
    assert.ok(sum < (d > 2900 ? 0.3 : 0.6), `${d} m: ${sum.toFixed(2)}`);      // (far away: below the lights of the city)
  }
  assert.match(fs.readFileSync(new URL('../src/world-sf/landmarks.js', import.meta.url), 'utf8'), /vCrowd = min\(1\.0, mix\(0\.35, 0\.9, smoothstep\(0\.4, 1\.0, apart\)\) \* apart \* apart\)/);
});
