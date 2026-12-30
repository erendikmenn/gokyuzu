import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reserveArrival, arrivalCab, atStand} from '../src/ground/stands.js';
import {gatePositions} from '../data/world/airfield-gates.js';
import {regionalGrid} from '../src/maps/world/region-grid.js';

const load=async path=>JSON.parse(await readFile(path,'utf8'));
for(const [id,icao] of [['ist','LTFM'],['sf','KSFO']]){
  if (!hasAirportMesh(icao)) continue;
  const meta=await load('assets/'+id+'/airports/'+icao.toLowerCase()+'.json');
  const grid=regionalGrid(await load('data/'+id+'/region.json'));
  const [ref,,lon,lat,x,y]=gatePositions[icao];
  const stop=grid.position({lon,lat}),back=grid.position({lon:x,lat:y});
  const h=Math.atan2(stop.x-back.x,back.z-stop.z)*180/Math.PI;
  const cab=arrivalCab(meta,{...stop,h});
  if (icao==='KSFO') {
    assert.ok(cab && Math.hypot(cab.x-stop.x,cab.z-stop.z)<35);
  } else assert.equal(cab,null,'D16 must use stairs without a matching arm');
  const reserved=reserveArrival(meta,{...stop,h});
  let count=0;
  meta.stands.forEach((s,i)=>{
    const next=reserved.stands[i];
    if(s===next)return;
    assert.equal(s.occ,true);
    assert.deepEqual(next,{...s,occ:false});
    assert.ok(Math.hypot(meta.origin[0]+s.x-stop.x,meta.origin[1]+s.z-stop.z)<190);
    count++;
  });
  assert.ok(count>0 && count<12);
  const conflicts=meta.props.filter(p=>!reserved.props.includes(p));
  assert.ok(conflicts.some(p=>p.t==='floodlight'));
  for(const p of conflicts) {
    assert.ok(['floodlight','windsock'].includes(p.t));
    assert.ok(!reserved.floods.some(([x,z])=>x===p.x && z===p.z));
  }
  assert.ok(reserved.props.length > meta.props.length*.9);
  assert.deepEqual(reserveArrival(reserved,{...stop,h}),reserved);
  console.log('PASS',icao,ref,'reserved',count,'conflicting parked positions');
}
const stop={x:120,z:-260,h:90};
const test={origin:[0,0],stands:[atStand(stop,-105),atStand(stop,110),atStand(stop,0,95)].map(s=>({...s,h:90,occ:true,cls:'narrow'}))};
assert.deepEqual(reserveArrival(test,stop).stands.map(s=>s.occ),[false,true,true]);
