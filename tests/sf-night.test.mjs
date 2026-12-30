// Night over San Francisco: the start code lets every map fly at night, a release needs the light map, and the map fits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { nightDistError } from '../tools/deploy/night_pair_check.mjs';
import { prepareMaterials, collapseLod } from '../src/world-sf/landmarks.js';
import { cityMaterialLayers, cityMaterialState } from '../src/world-sf/city_material.js';

const root = fileURLToPath(new URL('..', import.meta.url)), read = (f) => fs.readFileSync(root + f, 'utf8');

test('state.night does not depend on the map', () => {
  const line = read('src/app/main.js').split('\n').find((l) => l.includes('state.night = resumed'));
  assert.ok(line && line.includes("typeof choice.night === 'boolean' ? choice.night : params.get('night') === '1'"));
  assert.ok(!/mapId/.test(line), line);
});

test('a release checks the light map pair of all three maps', () => {
  assert.match(read('tools/deploy/build_dist.mjs'), /for \(const m of \['sf', 'ist', 'tr'\]\) \{\s*const msg = nightDistError/);
});

test('the San Francisco pair is complete and lies on the map', { skip: !fs.existsSync(root + 'assets/sf/terrain/night_lights.png') && 'no assets here' }, () => {
  assert.equal(nightDistError(root, 'sf'), '');
  const { box, size } = JSON.parse(read('assets/sf/terrain/night_lights.json'));
  assert.equal(size, 2048);
  for (const [x, z] of [[-2300, -19000], [0, 0], [-9270, -22000], [9000, -20000]]) assert.ok(x > box[0] && z > box[1] && x < box[2] && z < box[3], `${x},${z} outside ${box}`);
});

/** A 230 m tower and a pier of plain boxes, as the far Golden Gate model has them. */
const bridge = () => {
  const root = new THREE.Group();
  for (const name of ['ggb2_tower_emit', 'ggb2_lamp_emit']) {
    const m = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 1 }); m.name = name;
    const o = new THREE.Mesh(new THREE.BoxGeometry(10, 230, 10), m); o.position.y = 115; root.add(o);
  }
  return root;
};

test('the Golden Gate towers are lit from below at night, near and far, and only there', () => {
  const near = bridge(); prepareMaterials(near, { warn: [], lamp: [], bridge: new Map() });
  const [tower, lamp] = near.children.map((o) => o.material), sh = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <emissivemap_fragment>', uniforms: {} };
  tower.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vTowerWash = mix\(1\.15, 0\.2, smoothstep\(25\.0, 215\.0/); assert.match(sh.fragmentShader, /totalEmissiveRadiance \*= vTowerWash/);
  assert.equal(tower.customProgramCacheKey(), 'lm-ggb-wash'); assert.notEqual(lamp.customProgramCacheKey(), 'lm-ggb-wash');
  collapseLod(near, new Map());   // (the far model: one mesh, the light in its vertices)
  const far = near.children.find((o) => o.isMesh && o.geometry.attributes.aLmEmit), P = far.geometry.attributes.position, E = far.geometry.attributes.aLmEmit, foot = [], top = [];
  for (let i = 0; i < 24; i++) (P.getY(i) < 1 ? foot : top).push(E.getX(i));   // (the tower's 24 vertices come first)
  assert.ok(Math.max(...top) < 0.25 && Math.max(...foot) > 1.1, `${foot} / ${top}`);
  for (let i = 24; i < 48; i++) assert.equal(E.getX(i), 1, 'lamps keep their light');
  const day = bridge(); prepareMaterials(day, { warn: [], lamp: [], bridge: null });
  assert.ok(!day.children[0].material.userData.towerWash, 'day pages keep the plain material');
});

test('native maps preserve their window settings while the streaming atlas opts in independently', () => {
  assert.match(read('src/world-sf/city.js'), /cityMaterialState\.litSpread = \(ctx\.map\?\.id \|\| 'sf'\) === 'sf';/);
  const src = read('src/world-sf/city_material.js');
  assert.match(src, /state = cityMaterialState/);
  const initial={...cityMaterialState};
  for(const nightWin of [true,false])for(const streetBounce of [undefined,true,false])
    for(const litSpread of [false,true])for(const gentleUpload of [true,false]){
      const state=Object.freeze({nightWin,streetBounce,litSpread,gentleUpload,winGain:1.02});
      const layers=cityMaterialLayers([],state);
      for(const item of [layers.material,layers.materialFar,layers.materialFarBatch]){
        const flags=item.defines||{};
        assert.equal(flags.CITY_NIGHT_WIN,nightWin?1:undefined);
        assert.equal(flags.CITY_WIN_GAIN,nightWin?'1.020':undefined);
        assert.equal(flags.CITY_LIT_SPREAD,nightWin&&litSpread?1:undefined);
        assert.equal(flags.CITY_STREET_BOUNCE,nightWin&&streetBounce?1:undefined);
        assert.equal(item.customProgramCacheKey().includes('_lamps'),!!(nightWin&&streetBounce));
        item.dispose();
      }
    }
  assert.deepEqual(cityMaterialState,initial);
  assert.match(read('src/maps/world/city-materials.js'), /litSpread:true,winGain:[.0-9]+,streetBounce:night/);
  const open = src.split('#ifdef CITY_LIT_SPREAD').length - 1;
  assert.equal(open, 2); assert.equal(src.split('CITY_LIT_SPREAD').length - 1, open + 1, 'the define is set in one place');
});
