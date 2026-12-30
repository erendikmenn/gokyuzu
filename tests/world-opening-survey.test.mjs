import assert from 'node:assert/strict';
import {openingSurvey} from '../src/maps/world/opening-survey.js';

const point={lon:2.55,lat:49.01},gate={x:22,z:14},city={...gate,y:670,airborne:true};
async function run(position,load=()=>{},opts={}) {
  const stats={cover:false,coverTiles:0},field={gate,needsTiles:true,surveyReady:false};
  let n=0,ms=0;
  await openingSurvey(position,[field],point,stats,()=>load(++n,stats,field),
    ()=>opts.level??1,()=>opts.stop&&n>=opts.stop,
    {now:()=>ms,wait:t=>{ms+=t;},has:()=>true,...opts});
  return {n,ms};
}
assert.deepEqual(await run(gate,(_,s,f)=>{f.surveyReady=true;}),{n:1,ms:0});
assert.deepEqual(await run(gate,(i,s,f)=>{if(i===5)f.surveyReady=true;}),{n:5,ms:80});
assert.deepEqual(await run(gate),{n:23,ms:460});
assert.deepEqual(await run(gate,undefined,{has:()=>false}),{n:0,ms:0});
assert.deepEqual(await run({...gate,x:62}),{n:0,ms:0});
assert.deepEqual(await run(city,(i,s)=>{s.cover=true;s.coverTiles=i;}),{n:5,ms:80});
assert.deepEqual(await run(city,undefined,{has:()=>false}),{n:1,ms:0});
assert.deepEqual(await run({...city,y:8000}),{n:1,ms:0});
assert.deepEqual(await run(city,undefined,{level:0}),{n:80,ms:1600});
assert.deepEqual(await run({...city,final:true},undefined,{level:0}),{n:210,ms:4200});
assert.deepEqual(await run(city,undefined,{stop:2}),{n:2,ms:40});
console.log('PASS airport stand, city, offline and slow relief opening budgets, cancellation and cruise');

let loads=0;
const prepare=()=>loads++;
await run(city,undefined,{prepare});
assert.equal(loads,1);
await run(city,undefined,{prepare,has:key=>key.startsWith('osm/')});
await run({...city,y:8700},undefined,{prepare});
await run(gate,undefined,{prepare,has:()=>false});
await run({...gate,x:81},undefined,{prepare});
assert.equal(loads,1,'no opening atlas in empty areas, at cruise or away from the gate');
console.log('PASS early city atlas only for a surveyed grouping of buildings');

const restore={...city,resumeUntil:8000};
assert.deepEqual(await run(restore,undefined,{level:0,prepare}),{n:1,ms:0});
assert.deepEqual(await run(restore,undefined,{level:-1,prepare}),{n:400,ms:8000});
assert.deepEqual(await run(restore,undefined,{level:-1,stop:3,prepare}),{n:3,ms:60});
assert.equal(loads,1,'no city atlas solely for a waiting checkpoint');
console.log('PASS paused recovery has a bounded relief-only wait');
