import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { inventory } from '../src/weapons/inventory.js';
import { createCannon } from '../src/weapons/cannon.js';

const view = {position:new Vector3(0,500,0),quaternion:new Quaternion(),velocity:new Vector3()};
const stores = inventory('f16','hava'), mass = stores.flight.mass;
let hits=0, traces=0, loops=0, ends=0, excluded=false;
const handle = () => ({move(){},end(){ends++;}});
const gun = createCannon({world:{getGroundHeight:()=>0},holy:(x,z)=>excluded && z < -50,
  fx:{gun:handle,tracer(){traces++;},airBurst(){}},sound:()=>({cannon:()=>{loops++;return handle();}}),
  hit(p,n) { if (p.z > -200) return false; hits+=n; return true; }});
gun.press(view,stores);
assert.equal(stores.gun,477);
gun.update(.16,view,stores);
gun.release();
gun.update(.1,view,stores);
assert.deepEqual([hits,traces,loops,ends,stores.gun],[1,4,1,2,468]);
assert.equal(stores.flight.mass,mass);
const saved=stores.text;
assert.equal(inventory('f16',saved,true).gun,468);
for(const n of [0,1,481,999]) assert.equal(inventory('f16','1:aim120c,gun:'+n,true),null);
assert.equal(inventory('f16',saved),null);
excluded=true;gun.press(view,stores);gun.update(.35,view,stores);
assert.equal(traces,4);
view.onGround=true;gun.update(.1,view,stores);
assert.ok(!gun.active);
view.onGround=false;excluded=false;
gun.press(view,stores);
for(let i=0;i<600;i++)gun.update(1/60,view,stores);
assert.ok(!gun.active && stores.canRearm && stores.selected);
assert.equal(stores.gun,0);
assert.equal(inventory('f16',stores.text,true).gun,0);
stores.reset();
assert.equal(stores.gun,480);
console.log('PASS gun tap, sustained bursts, sound release, exclusions, rearm and restore');
