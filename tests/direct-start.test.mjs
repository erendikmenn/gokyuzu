// ?aircraft=<id>&spawn=<id>: a start the map refuses this aircraft also leaves
// the address, which the loading screen and the saved flight read again.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { directStart } from '../src/app/direct-start.js';
import { offerCheckpoint } from '../src/flight/long-haul-store.js';
import { linkedStart } from '../src/maps/world/plan-gate.js';

const spawns=[{id:'RW',airport:'AAA',runwayEnd:'09'},{id:'GATE',airport:'AAA',gate:true,stand:'surveyed'}];
const runways={airports:[{icao:'AAA',runways:[{length:3000,width:45,surface:'CON',ends:[{ident:'09'}]}]}]};
const world={spawns,runways,map:{defaultSpawns:{f16:'RW',a350:'RW'},module:{linkedStart}}};
function open(site,aircraft,query) {
  const params=new URLSearchParams(query),seen=[];
  return {id:directStart(site,aircraft,params,q=>seen.push(q)),params,seen};
}
const jet={id:'a350',category:'airliner'},fighter={id:'f16',category:'fighter',defaultSpawn:'OWN'};
assert.deepEqual(open(world,jet,'map=world&aircraft=a350&spawn=GATE').seen,[]);
assert.equal(open(world,jet,'aircraft=a350&spawn=GATE').id,'GATE');
const refused=open(world,fighter,'map=world&aircraft=f16&spawn=GATE&fuel=full');
assert.equal(refused.id,'RW');
assert.deepEqual(refused.seen,['?map=world&aircraft=f16&spawn=RW&fuel=full']);
assert.ok(offerCheckpoint(refused.params,{map:'world',aircraft:'f16',spawn:refused.id}),'its saved flight is offered after a reload');
for(const query of ['aircraft=f16','aircraft=f16&spawn=nowhere']) {
  const other=open(world,fighter,query);
  assert.ok(other.id==='RW' && !other.seen.length,query);
}
// A map without its own rule takes every start it has.
const plain={...world,map:{}};
assert.equal(open(plain,fighter,'spawn=GATE').id,'GATE');
assert.equal(open(plain,fighter,'').id,'OWN');

// The game itself asks here, and World brings its rule.
const code=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
assert.match(code('app/main.js'),/spawnId: directStart\(\{ map, spawns, runways \}, direct, params/);
assert.match(code('maps/world/game-map.js'),/module: \{[^\n]*\blinkedStart\b/);
console.log('PASS a refused start is replaced in the flight and in the address');
