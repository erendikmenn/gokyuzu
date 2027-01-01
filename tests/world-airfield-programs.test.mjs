// Whatever a nearby airport draws must find its program linked before the
// flight: compare every mesh of a real field with the hidden stand-ins.
import assert from 'node:assert/strict';
import { Group, ShaderLib } from 'three';
import { airfieldPrograms, gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { sample } from './world-airfield-fixtures.mjs';

const renderer={isWebGLRenderer:true,capabilities:{maxTextureSize:16384}};
function signature(mesh) {
  const m=mesh.material,lib=m.isMeshBasicMaterial?ShaderLib.basic:ShaderLib.standard;
  const shader={...lib,uniforms:{}};
  m.onBeforeCompile(shader);
  return JSON.stringify([m.type,m.customProgramCacheKey(),m.defines,m.side,m.transparent,!!m.map,!!m.emissiveMap,
    !!m.roughnessMap,m.toneMapped,m.fog,!!mesh.isInstancedMesh,!!mesh.instanceColor,
    m.vertexColors,m.vertexColors && mesh.geometry.getAttribute('color')?.itemSize===4,
    shader.vertexShader,shader.fragmentShader]);
}
for (const night of [0,.95]) {
  const hidden=new Set(),programs=airfieldPrograms(night,renderer);
  assert.equal(programs.visible,false);
  programs.traverse(o=>{if(o.isMesh && !o.material.isShaderMaterial)hidden.add(signature(o));});
  // An airport without a plan gets the provisional stand with its pad.
  for (const [code,streamed] of [['KJFK',false],['KJFK',true],['TEST',true]]) {
    const record={...sample('KJFK'),id:code},utm=freeGrid(record),{field,airport}=airportRecord(record,utm);
    const root=new Group(),site=gameAirfield(root,{...field,streamed},[airport],utm,night,{renderer});
    const names=new Set();
    root.traverse(o=>{
      if(!o.isMesh || o.material.isShaderMaterial)return;
      const name=o.name || o.parent.name;
      names.add(name);
      assert.ok(hidden.has(signature(o)),name+' would link its program in flight, night '+night);
    });
    assert.equal(names.has('gate-underlay'),code==='TEST');
    if(code==='TEST'){site.dispose();continue;}
    // The terminal lamps reach the pavement and its paint after dark only.
    for (const name of ['aprons','taxiways','taxi-markings'])
      assert.equal(root.getObjectByName(name).material.customProgramCacheKey().endsWith('/apron'),night>0,name);
    for (const name of ['terminals','terminal-frame','gate-lead-in','gate-sign-support','gate-fixed-bridge','apt-structures-KJFK'])
      assert.ok(names.has(name) || root.getObjectByName(name),'the sample has '+name);
    site.dispose();
  }
}
assert.equal(airfieldPrograms(.95,{isWebGPURenderer:true}).children.length,6,'nothing more for WebGPU');
console.log('PASS a nearby airport finds every program of its surfaces, fronts, PAPI and stand linked, day and night');
