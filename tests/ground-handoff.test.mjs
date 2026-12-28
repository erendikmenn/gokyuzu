import assert from 'node:assert/strict';
import { createGroundATC } from '../src/ground/atc.js';

// North is a valid direction, but is also the autopilot's fallback when
// the true heading is missing. Do not use the latter for a Tower call.
const strip={width:45,ends:[{ident:'36',x:0,z:0,headingTrue:0},
  {ident:'18',x:0,z:-3000,headingTrue:180}]};
const field={icao:'LTFM',runways:[strip]};
const info={x:5,z:-450,onRunway:true};

function run({landing=true,airport=field,contact=info,heading=0,nearby=false,interrupt}={}){
  const f={onGround:landing,resets:1,heading,spec:{id:'a350'},position:{x:5000,z:0}};
  const runways=nearby ? {airports:[],nearby:[airport]} : {airports:[airport]};
  const state={view:f,world:{runways}};
  const rows=[],voice=[];
  const radio={play:(role,line)=>voice.push([role,line]),busy:()=>false,stop(){}};
  const atc=createGroundATC(state,radio,row=>{if(row)rows.push(row);});
  atc.announce(landing,contact);
  atc.update(null,1);
  assert.equal(rows.length,0);
  interrupt?.(f,state);
  for(let i=0;i<100;i++)atc.update(null,.1);
  assert.deepEqual(voice,rows.map(r=>[r.role,r.line]));
  return rows;
}
const normal=run();
assert.deepEqual(normal.map(r=>r.role),['Tower','Pilot']);
assert.match(normal[0].line,/runway 36/);
assert.match(normal[0].hint,/yavaşla/);
assert.match(normal[1].line,/Istanbul Tower/);
assert.match(run({landing:false,heading:180})[0].line,/airborne, runway 18/);
for(const key of ['ident','headingTrue','x','z']){
  const apt=structuredClone(field);
  delete apt.runways[0].ends[0][key];
  assert.deepEqual(run({airport:apt}),[],key);
}
for(const unverified of [{...strip,width:undefined},{...strip,width:0},{ends:[],width:45}]){
  assert.deepEqual(run({airport:{...field,runways:[unverified]}}),[]);
}
assert.deepEqual(run({nearby:true}),normal,'use a streamed diversion field at the point of contact');
assert.deepEqual(run({heading:90}),[]);
assert.deepEqual(run({contact:{...info,x:40}}),[]);
for(const flag of [{onRunway:false},{water:true},{belly:true}])assert.deepEqual(run({contact:{...info,...flag}}),[]);
for(const interrupt of [f=>{f.onGround=false;},f=>{f.resets++;},f=>{f.crashed=true;},
  (f,s)=>{s.landing={ending:true};}])assert.deepEqual(run({interrupt}),[]);
console.log('PASS Tower uses the surveyed strip at contact, no invented clearance or abandoned handoff');
