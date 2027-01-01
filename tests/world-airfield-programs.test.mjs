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
// A terminal with two stands and an apron, as a map tile brings them.
const tile={x:8192,y:8192,key:'8192-8192',slot:0};
const survey={tile:[tile.x,tile.y],taxi:[],taxiRefs:[],gates:[[2050,2051,'A1'],[2120,2051,'A2']],
  apron:[[[1800,2048,2300,2048,2300,2250,1800,2250]]],
  buildings:[[17,[1920,1950,2160,1950,2160,2048,1920,2048]]]};
const field={icao:'APR',runways:[{width:45,surface:'ASP',ends:[{x:-475,z:-1100,ident:'18'},{x:-475,z:1100,ident:'36'}]}]};
for (const touch of [false,true]) for (const night of [0,.05,.95]) {
  globalThis.matchMedia=()=>({matches:touch});
  const hidden=new Set(),programs=airfieldPrograms(night,renderer);
  assert.equal(programs.visible,false);
  programs.traverse(o=>{if(o.isMesh)hidden.add(signature(o));});
  const shadows=new Set(depthStandIns(programs).map(signature));
  const linked=root=>{
    const names=new Set();
    root.traverse(o=>{
      if(!o.isMesh)return;
      const name=o.name || o.parent.name;
      names.add(name);
      assert.ok(hidden.has(signature(o)),name+' would link its program in flight, night '+night+(touch?', touch':''));
    });
    for (const caster of depthStandIns(root))
      assert.ok(shadows.has(signature(caster)),(caster.name || caster.parent.name)+' would link its shadow in flight');
    return names;
  };
  // An airport without a plan gets the provisional stand with its pad.
  for (const [code,streamed] of [['KJFK',false],['KJFK',true],['TEST',true]]) {
    const record={...sample('KJFK'),id:code},utm=freeGrid(record),{field,airport}=airportRecord(record,utm);
    const root=new THREE.Group(),site=gameAirfield(root,{...field,streamed},[airport],utm,night,{renderer});
    const names=linked(root);
    assert.equal(names.has('gate-underlay'),code==='TEST');
    if(code==='TEST'){site.dispose();continue;}
    // The terminal lamps reach the pavement and its paint after dark only.
    for (const name of ['aprons','taxiways','taxi-markings'])
      assert.equal(root.getObjectByName(name).material.customProgramCacheKey().endsWith('/apron'),night>0,name);
    for (const name of ['terminals','terminal-frame','gate-lead-in','gate-sign-support','gate-fixed-bridge','apt-structures-KJFK'])
      assert.ok(names.has(name) || root.getObjectByName(name),'the sample has '+name);
    site.dispose();
  }
  // Without a plan the map tile brings the front and the apron later.
  const root=new THREE.Group();
  const site=gameAirfield(root,{id:'APR'},[field],freeGrid({lon:.010986328125,lat:-.01098632805768}),night,{renderer});
  const before=linked(root);
  site.install(tile,survey);
  const after=linked(root);
  for (const name of ['aprons','terminal-frame'])assert.ok(after.has(name)&&!before.has(name),'the tile brings '+name);
  site.dispose();
}
delete globalThis.matchMedia;
assert.equal(airfieldPrograms(.95,{isWebGPURenderer:true}).children.length,6,'nothing more for WebGPU');
console.log('PASS a nearby airport finds every program of its surfaces, fronts, PAPI and stand linked, day and night, on touch devices and with a map tile');
