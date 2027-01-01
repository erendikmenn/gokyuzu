import assert from 'node:assert/strict';
import {leaveRoom} from '../src/maps/world/city-room.js';
import {makeCityMesh} from '../src/maps/world/city-mesh.js';
import {archived} from '../src/maps/world/city-density.js';
import {infill} from '../src/maps/world/city-footprints.js';

const extent=4096,size=10;
const plan=(i,guess)=>{
  const x=20+(i%200)*20,y=20+Math.floor(i/200)*20;
  const ring=[[0,0],[size,0],[size,size],[0,size],[0,0]].map(([u,v])=>({x:x+u,y:y+v}));
  return {rings:[ring],corners:4,cx:x+size/2-extent/2,cz:y+size/2-extent/2,area:size*size,
    height:5,base:0,key:i*2654435761>>>0,zone:'residential',tags:guess?{source:infill}:{}};
};
const list=(n,every)=>Array.from({length:n},(_,i)=>plan(i,i%every===0));
const known=b=>b.tags.source!==infill;

// A tile that fits, or one without infill, stays as it is.
const small=list(50,2);
assert.equal(leaveRoom(small,65535),small);
assert.equal(small[0].place,undefined);
const old=Array.from({length:5000},(_,i)=>plan(i,false));
assert.equal(leaveRoom(old,65535),old);

// Three of four are guessed. All houses of the map stay, and the first of the others.
const mixed=Array.from({length:6000},(_,i)=>plan(i,i%4!==0));
const kept=leaveRoom(mixed,65535),guessed=kept.filter(b=>!known(b));
assert.equal(kept.filter(known).length,1500);
assert.ok(guessed.length>0&&guessed.length<4500);
assert.deepEqual(guessed,mixed.filter(b=>!known(b)).slice(0,guessed.length));
assert.ok(kept.every((b,i)=>!i||mixed.indexOf(b)>mixed.indexOf(kept[i-1])),'the order stays');
assert.ok(kept.every(b=>b.place===mixed.indexOf(b)+1),'the rank in the skyline archive');

// Without room there is no infill at all. Houses without an outline of their own stay last.
const full=Array.from({length:4000},(_,i)=>plan(i,i%4===0)),last={...plan(4001),inferred:true};
const none=leaveRoom([...full,last],65535);
assert.equal(none.filter(b=>!known(b)).length,0);
assert.equal(none.at(-1),last);

// The mesh of a phone has every house of the map that it has without the infill.
const job={lat:12,x:8579,y:7642,size:512,cityProfile:'low'},zones={road:()=>0};
const centres=m=>new Set(Array.from(m.ends,(_,i)=>m.anchors[3*i]+','+m.anchors[3*i+1]));
const before=makeCityMesh(mixed.filter(known),zones,job,extent,extent),after=makeCityMesh(mixed,zones,job,extent,extent);
const drawn=centres(after);
for(const c of centres(before))assert.ok(drawn.has(c));
assert.ok(after.ends.length>before.ends.length);
assert.equal(archived(after,after.ends.length),after.places.at(-1));
console.log('world city room: ok');
