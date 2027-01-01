// Whatever a nearby airport draws must find its program linked before the
// flight: compare every mesh of a real field with the hidden stand-ins.
// three's own code says which program a mesh gets.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { depthStandIns } from '../src/core/shadow-programs.js';
import { airfieldPrograms, gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { sample } from './world-airfield-fixtures.mjs';

const renderer={isWebGLRenderer:true,capabilities:{maxTextureSize:16384}};
const lights=Object.fromEntries(['sun','directional','point','spot','spotLightMap','rectArea','hemi',
  'sunShadowMap','directionalShadowMap','pointShadowMap','spotShadowMap'].map(k=>[k,[]]));
Object.assign(lights,{numSpotLightShadowsWithMaps:0,numLightProbes:0});
const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0,1e-5);
const three=WebGLPrograms({getRenderTarget:()=>null,state:{buffers:{depth:{getReversed:()=>false}}},
  outputColorSpace:THREE.SRGBColorSpace,toneMapping:THREE.ACESFilmicToneMapping,shadowMap:{enabled:true,type:0}},
  {get:()=>null},{has:()=>false},{precision:'highp',getMaxPrecision:p=>p},{},{numPlanes:0,numIntersection:0});
// A program is reused by its key alone: with another source under the same key
// the real mesh would be drawn with the stand-in's shader.
function signature(mesh) {
  const parameters=three.getParameters(mesh.material,lights,[],scene,mesh,[]);
  const shader={uniforms:{},vertexShader:parameters.vertexShader,fragmentShader:parameters.fragmentShader};
  mesh.material.onBeforeCompile(shader,renderer);
  return three.getProgramCacheKey(parameters)+shader.vertexShader+shader.fragmentShader;
}
for (const night of [0,.05,.95]) {
  const hidden=new Set(),programs=airfieldPrograms(night,renderer);
  assert.equal(programs.visible,false);
  programs.traverse(o=>{if(o.isMesh)hidden.add(signature(o));});
  const shadows=new Set(depthStandIns(programs).map(signature));
  // An airport without a plan gets the provisional stand with its pad.
  for (const [code,streamed] of [['KJFK',false],['KJFK',true],['TEST',true]]) {
    const record={...sample('KJFK'),id:code},utm=freeGrid(record),{field,airport}=airportRecord(record,utm);
    const root=new THREE.Group(),site=gameAirfield(root,{...field,streamed},[airport],utm,night,{renderer});
    const names=new Set();
    root.traverse(o=>{
      if(!o.isMesh)return;
      const name=o.name || o.parent.name;
      names.add(name);
      assert.ok(hidden.has(signature(o)),name+' would link its program in flight, night '+night);
    });
    for (const caster of depthStandIns(root))
      assert.ok(shadows.has(signature(caster)),(caster.name || caster.parent.name)+' would link its shadow in flight');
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
