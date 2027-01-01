import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { atBase, findBase, rearmService, manifest, summary } from '../src/weapons/rearm.js';
import { readLoad } from '../src/weapons/carry.js';

const data = name => JSON.parse(readFileSync(new URL('../data/'+name+'/runways.json',import.meta.url)));
const world = { runways:data('sf') }, origin = {x:0,z:0};
const base = await findBase(world.runways,origin);
assert.equal(base.icao,'KNGZ');
const annex = {ends:[{x:0,z:0},{x:0,z:2300}]};
assert.ok(!atBase(base,origin));
assert.ok(atBase({airport:{runways:[...base.airport.runways,annex]}},origin));
assert.equal((await findBase(data('ist'),origin)).icao,'LTBA');
const tr = data('tr'), m = tr.airports.filter(a=>a.military || a.use === 'ortak' || a.icao === 'LTBA');
for(const a of m) assert.equal((await findBase(tr,a.runways[0].center,null,null,true)).icao,a.icao);
assert.equal(await findBase({airports:world.runways.airports.filter(a=>!a.military)},origin),null);
assert.equal((await findBase(tr,tr.airports.find(a=>a.icao==='LTBK').runways[0].center)).icao,'LTBL');
const site = (icao,x,length) => ({icao,military:true,runways:[
  {ends:[{x,z:-length/2,ident:'18'},{x,z:length/2,ident:'36'}]}
]});
const short = site('SHRT',1000,900), suitable = site('LONG',5000,2000);
assert.equal((await findBase({airports:[short,suitable]},origin)).icao,'LONG');
assert.equal((await findBase({airports:[short]},origin)).icao,'SHRT','ground service fallback');
const list=manifest('f16',readLoad('f16','mk82'));
assert.ok(summary(list).includes('6 × MK 82'));
assert.equal(list.length,3);
const calls=[], loads=[], marked=[];
const service=rearmService({world,deliver:txt=>loads.push(txt),notify:e=>calls.push(e),markBase:b=>marked.push(b?.icao ?? null)});
const view={position:origin,onGround:false,groundSpeed:0};
service.request(base,'mk82',list,false,view);
service.update(60,view);
view.onGround=true;
service.update(60,view);
assert.equal(loads.length,0);
view.position = {x:base.x, z:base.z}; view.groundSpeed=7;
service.update(10,view);
assert.equal(service.order.phase,'stop');
view.groundSpeed=0;service.update(4,view);service.update(0,view);
view.groundSpeed=2;service.update(.1,view);view.groundSpeed=0;service.update(3,view);
assert.equal(loads.length,0);
service.update(3,view); service.update(60,view);
assert.deepEqual(loads,['mk82']);
assert.deepEqual(calls,['request','loading','loading','loaded']);
service.request(base,'yerli',manifest('f16',readLoad('f16','yerli')),true,view);
service.cancel(); service.update(30,view);
assert.equal(loads.length,1);
assert.deepEqual(marked,['KNGZ',null,'KNGZ',null]);

// A field can move from a projected catalogue record into the live World grid.
// The marker and bearing must use the same reference as ground service.
const live = {icao:'TEST',runways:[{id:'04/22',ends:[{x:1000,z:4000},{x:3000,z:2000}]}]};
let point;
const streamed = rearmService({world:{runways:{airports:[live]}},deliver:()=>false,notify:()=>{},markBase:b=>point=b});
const distant = {icao:'TEST',record:{},x:99,z:55,distance:83};
streamed.request(distant,'mk82',list,false,view);
streamed.update(.1,{position:origin,onGround:false});
assert.equal(point,distant);
assert.deepEqual([point.x,point.z,point.id],[2000,3000,'04/22']);
assert.equal(streamed.order.distance,Math.hypot(point.x,point.z));
streamed.update(6,{position:point,onGround:true,groundSpeed:0});
assert.equal(point,null,'failed delivery clears the marker');
streamed.request(distant,'mk82',list,false,view);
streamed.cancel(true);
assert.equal(point,null,'reset clears the marker');
console.log('PASS live runway handoff, rearm map marker and cleanup');
console.log('PASS nearest military runway, inventory text, flight and wrong field rejection, hold, cancellation and delivery');

let projections = 0;
const map = {utm:{revision:0},projectField() { projections++; return {airport:live}; }};
const projected = rearmService({world:{runways:{}},map,notify() {}});
projected.request({...distant,revision:0},'mk82',list,false,view);
map.utm.revision++;
for (let i = 0; i < 90; i++) projected.update(.05,{position:origin,onGround:false});
assert.equal(projections,1,'project once per grid change');

const {optionsFor} = await import('../src/weapons/rearm-menu.js');
for (const [aircraft, initial, air, strike] of [
  ['f16','yerli','hava','mk82'], ['f4','som','hava','mk82'], ['kaan','som','ic','hgk84'],
  ['f22','aim9m','hava','aim120c'], ['f35','ic','hava','gbu12']
]) {
  const {default:spec} = await import('../src/aircraft/'+aircraft+'/spec.js');
  const picks = optionsFor(aircraft, spec, initial);
  assert.deepEqual(picks.map(c=>c.text),[initial,air,strike]);
  for (const p of picks) assert.ok(p.list.length && p.list.every(item=>item.count>0));
  assert.ok(optionsFor(aircraft,{mass:{...spec.mass,mtow:1}},initial).every(p=>!p));
}
console.log('PASS aircraft-specific quick choices and weight checks');

// A worker's actual decision may differ from the last published ground state.
let done, attempts = 0;
const events = [];
const deferred = rearmService({world,deliver() {
  attempts++;
  return new Promise(resolve => { done = resolve; });
},notify:event=>events.push(event)});
view.position = {x:base.x,z:base.z};
for (const accepted of [false,true,null]) {
  deferred.request(base,'mk82',list,false,view);
  deferred.update(6,view);
  deferred.update(6,view);
  assert.equal(events.at(-1),'loading');
  let resetAfter = null;
  deferred.order.afterDelivery = () => {
    assert.equal(deferred.order,null,'a deferred reset cannot re-enter a pending delivery');
    resetAfter = events.at(-1);
  };
  if (accepted === null) deferred.cancel(true);
  assert.equal(resetAfter,null);
  done(accepted ?? true);
  await Promise.resolve();
  assert.equal(resetAfter,accepted === null ? null : accepted ? 'loaded' : 'failed');
  assert.equal(events.at(-1),accepted === null ? 'loading' : accepted ? 'loaded' : 'failed');
  assert.equal(deferred.order,null);
}
assert.equal(attempts,3);
console.log('PASS delayed confirmation, refusal and reset during service');
