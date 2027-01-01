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
for(const a of m) assert.equal((await findBase(tr,a.runways[0].center)).icao,a.icao);
assert.equal(await findBase({airports:world.runways.airports.filter(a=>!a.military)},origin),null);
const list=manifest('f16',readLoad('f16','mk82'));
assert.ok(summary(list).includes('6 × MK 82'));
assert.equal(list.length,3);
const calls=[], loads=[];
const service=rearmService({world,deliver:txt=>loads.push(txt),notify:e=>calls.push(e)});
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
console.log('PASS nearest military runway, inventory text, flight and wrong field rejection, hold, cancellation and delivery');

const {optionsFor} = await import('../src/weapons/rearm-menu.js');
for (const [aircraft, initial, air, strike] of [
  ['f16','yerli','hava','mk82'], ['f4','som','hava','mk82'], ['kaan','som','ic','hgk84']
]) {
  const {default:spec} = await import('../src/aircraft/'+aircraft+'/spec.js');
  const picks = optionsFor(aircraft, spec, initial);
  assert.deepEqual(picks.map(c=>c.text),[initial,air,strike]);
  for (const p of picks) assert.ok(p.list.length && p.list.every(item=>item.count>0));
  assert.ok(optionsFor(aircraft,{mass:{...spec.mass,mtow:1}},initial).every(p=>!p));
}
console.log('PASS aircraft-specific quick choices and weight checks');

const {requestLine, rearmRadio} = await import('../src/weapons/rearm-radio.js');
const line = (id, preset) => requestLine({list:manifest(id,readLoad(id,preset))});
assert.equal(line('f16','mk82'),'mixed');
assert.equal(line('f16','yerli'),'air');
assert.equal(line('f4','mk82'),'bomb');
assert.equal(line('f4','som'),'missile');
assert.equal(requestLine({same:true}),'same');
const plays=[], previous=globalThis.fetch;
globalThis.fetch=async()=>({arrayBuffer:async()=>new ArrayBuffer(1)});
try {
  const context={state:'running',currentTime:0,decodeAudioData:async()=>({}),
    createBufferSource:()=>({connect(){},disconnect(){},stop(){},start(t,s,d){plays.push([t,s,d]);}})};
  const radio=rearmRadio({input:{},context});
  const stale=radio.play('empty','air','copy');
  radio.stop();await stale;
  assert.equal(plays.length,0);
  context.state='suspended';
  setTimeout(()=>context.state='running',25);
  await radio.play('empty','mixed','copy');
  assert.equal(plays.length,3);
  assert.ok(plays[2][0]>plays[1][0]+plays[1][2]);
}finally{globalThis.fetch=previous}
console.log('PASS load-specific radio and cancellation before decode');
