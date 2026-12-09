// The WebGL night sink is populated before the LOD is merged. Every registered surface
// must still be drawn, including when shader prewarming has already visited its material.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createLandmarks, collapseLod, prepareLandmarkStandIn, prepareMaterials} from '../src/world-sf/landmarks.js';

function checkNight(root, expected, lod) {
  prepareLandmarkStandIn(root, lod, false);
  const sink = {warn: [], lamp: [], bridge: new Map()};
  prepareMaterials(root, sink);
  assert.deepEqual([...sink.bridge.keys()].map(m => m.name).sort(), [...expected].sort());
  collapseLod(root);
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

test('tower floodlights follow the live night factor and restore the YSS concrete fill at dawn', async () => {
  const material = new THREE.MeshStandardMaterial({emissive: 0xcabda8, emissiveIntensity: 0.1});
  material.name = 'bs_yss_0_tower_bridgeled';
  const day = material.emissive.clone().multiplyScalar(material.emissiveIntensity);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const def = {id:'yss', base:'sea', heading:0, origin:{x:0,z:0}, shadows:false, lods:[{url:'tower',dist:2000}]};
  const layer = await createLandmarks({nightK:1, scene, loader:{
    loadJSON:async () => ({landmarks:[def]}), loadGLTF:async () => ({scene}),
  }});
  await layer.ready;
  const shader = {uniforms:{}, vertexShader:'#include <begin_vertex>', fragmentShader:'#include <emissivemap_fragment>'};
  material.onBeforeCompile(shader);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 20000);
  for (const night of [0, 0.5, 1, 0]) {
    layer.setNight(night);
    layer.update(0.1, camera);
    assert.equal(shader.uniforms.uTowerNight.value, night);
    if (!night) assert.deepEqual(material.emissive.toArray(), day.toArray());
  }
  assert.match(shader.fragmentShader, /mix\(1\.0, wash, uTowerNight\)/);
});

const dir = new URL('../assets/ist/landmarks/',import.meta.url);
for (const key of ['bogazici','fsm','yss']) {
  test(key+' night selectors survive all exported LODs and the phone variant', {
    skip: !fs.existsSync(new URL(key+'.glb',dir)),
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
