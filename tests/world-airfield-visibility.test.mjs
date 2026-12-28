import assert from 'node:assert/strict';
import { Group, ShaderLib } from 'three';
import { airfieldPrograms, gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { budget, release } from './world-airfield-resources.mjs';
import { sample } from './world-airfield-fixtures.mjs';

const renderer = { isWebGLRenderer: true, capabilities: { maxTextureSize: 16384 } };
const compile = m => {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  m.onBeforeCompile(shader, renderer);
  return shader;
};
const warm = airfieldPrograms(1, renderer);
const programs = new Set(warm.children.map(m => m.material.customProgramCacheKey()));
assert.ok(programs.has('world-airport-v3/field-night'));
for (const code of ['LFPG','KJFK','SBGR','EGLL']) {
  const record = sample(code), utm = freeGrid(record);
  const {field,airport} = airportRecord(record,utm);
  for (const compact of [true,false]) {
    globalThis.matchMedia = () => ({ matches: compact });
    const root = new Group(), daytime = new Group();
    const site = gameAirfield(root,field,[airport],utm,1,{nightRenderer:renderer});
    const day = gameAirfield(daytime,field,[airport],utm,0,{renderer});
    assert.deepEqual(site.gate, day.gate);
    assert.equal(root.getObjectByName('apron-light-spill'),undefined);
    const maps = new Set();
    for (const name of ['runway-markings','taxiways','aprons','taxi-markings','gate-lead-in']) {
      const mesh = root.getObjectByName(name), d = daytime.getObjectByName(name);
      const sh = compile(mesh.material);
      assert.ok(sh.uniforms.uFieldView, name);
      assert.match(sh.fragmentShader,/fieldVisibility\(fieldP\)/);
      assert.match(sh.fragmentShader,/fieldSpot/);
      assert.equal(sh.fragmentShader.includes('#define FIELD_BEADS'),
        ['runway-markings','taxi-markings','gate-lead-in'].includes(name), name);
      assert.ok(!compile(d.material).uniforms.uFieldView);
      assert.deepEqual(mesh.geometry.attributes.position.array, d.geometry.attributes.position.array);
      assert.deepEqual(mesh.geometry.index?.array,d.geometry.index?.array);
      if (['taxiways','aprons','taxi-markings'].includes(name)) maps.add(sh.uniforms.tRampLight.value);
      if (name === 'runway-markings') {
        assert.ok(programs.has(mesh.material.customProgramCacheKey()));
        assert.ok(programs.has(mesh.parent.material.customProgramCacheKey()));
      }
    }
    assert.equal(maps.size,1);
    const [ramp] = maps;
    const bytes = ramp.image.data.byteLength;
    assert.ok(bytes <= 384*384);
    const costs = budget(root);
    let n = 0;
    ramp.addEventListener('dispose',()=>n++);
    release(site,root); release(day,daytime);
    assert.equal(n,1);
    console.log('PASS',code,compact ? 'compact' : 'full',costs.draws,'draws',costs.triangles,'triangles',bytes,'shared R8 bytes');
  }
}
