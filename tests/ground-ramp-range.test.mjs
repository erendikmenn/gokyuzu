import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import spec from '../src/aircraft/a350/spec.js';
import {createGroundOps} from '../src/ground/runtime.js';
import {setupPage} from './small-dom.mjs';

const {document}=setupPage({host:'127.0.0.1'});
const scene=new Scene(),position=new Vector3();
const gate={icao:'ZZZZ',id:'A1',headingDeg:0,heading:0,x:600,z:120,elevation:3750};
const field={x:0,z:0,radius:5000,gate};
const world={layers:[],getGroundHeight:()=>gate.elevation,terrain:{object:new Scene(),fields:[field]}};
const view={position,spec,engines:[],onGround:false,on(){}};
const state={view,world,def:{id:spec.id},readyAt:1,navMap:{},settings:{}};
let requests=0;
const policies=[];
const ops=createGroundOps({state,scene,loader:{async loadGLTF(url,options){policies.push(options);requests++;return {scene:new Scene()};}},
  hud:{mountLayer:e=>document.body.appendChild(e),showMessage(){}},input:{},useControls(){}});
function pass(horizontal,above){
  position.set(gate.x+horizontal,gate.elevation+above,gate.z);
  ops.frame({},.51);
  return scene.getObjectByName('ground-ops');
}
assert.equal(pass(0,6096),undefined,'cruise directly over a high elevation airport');
assert.equal(pass(2400,1800),undefined,'slant range exactly 3000 m');
assert.equal(requests,0);
const arrival=pass(2980,180);
assert.ok(arrival,'fleet staged on a normal final');
assert.equal(arrival.visible,false);
await ops.prepareBay();
assert.equal(arrival.visible,true);
assert.equal(typeof policies[0].pause,'function');
assert.equal(requests,1);
for(const x of [3100,2999,3500,2999,3000,0])assert.equal(pass(x,180),arrival);
// A refreshed navigation adapter for the same gate must retain the release margin.
world.terrain.fields=[field];
assert.equal(pass(3200,180),arrival);
assert.equal(requests,1);
assert.equal(pass(0,3701),undefined);
assert.equal(pass(0,3400),undefined);
view.onGround=true;
assert.ok(pass(0,0),'the stand elevation is 3750 m above sea level');
assert.equal(requests,2);
assert.equal(policies[1]?.pause,undefined);
ops.reset();
assert.equal(scene.getObjectByName('ground-ops'),undefined);
console.log('PASS high overflight, slant-range entry, steady apron on turning final and high-altitude gate');
