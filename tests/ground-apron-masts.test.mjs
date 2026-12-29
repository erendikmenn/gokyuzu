// The generator and compatibility loader share the same local coordinates.
// An older static scene and the same region mounted in World must agree.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alignApronMasts} from '../src/world-sf/apron-masts.js';
import {readArrays} from '../src/world-sf/airports_ground.js';
import {pavement} from '../src/ground/guidance.js';
import {serviceRoads} from '../src/ground/ramp-traffic.js';
import {atStand} from '../src/ground/stands.js';
import {loadField} from './ground-field.mjs';
import {groundGame} from './ground-game.mjs';
import masts from '../data/world/apron-masts.json' with {type:'json'};

for(const [id,{origin,from:[x,z],to:[u,v]}] of Object.entries(masts)){
  const old={icao:id,origin,props:[{t:'floodlight',x,z,h:0},{t:'windsock',x,z}],floods:[[x,z,25]]};
  const coords=Float32Array.of(x+.004, z-.003, 25, x+.004, z-.003, 26.4, x, z, 6.5);
  const arrays={'lights.pos':coords,'lights.type':Uint8Array.of(16,14,14)};
  const next=alignApronMasts(old,arrays);
  assert.equal(next.props[1],old.props[1]);
  assert.deepEqual(next.props[0],{t:'floodlight',x:u,z:v,h:0});
  assert.deepEqual(next.floods,[[u,v,25]]);
  assert.deepEqual(arrays['lights.pos'],Float32Array.of(u,v,25,u,v,26.4,x,z,6.5));
  assert.equal(alignApronMasts(next,arrays),next,'do not move a new bake twice');
  assert.equal(old.props[0].x,x);
  assert.equal(coords[0],Math.fround(x+.004));
  const partial={'lights.pos':coords,'lights.type':Uint8Array.of(16,2,14)};
  assert.equal(alignApronMasts(old,partial),old,'no partial lamp relocation');
  assert.equal(partial['lights.pos'],coords);
  const unknown={...old,origin:[0,0]};
  assert.equal(alignApronMasts(unknown,partial),unknown);

  const region=id==='KSFO'?'sf':'ist';
  if(!loadField(region,id))continue;
  const g=groundGame(id);
  try {
    const {meta,ground}=g.loaded.apt, [ox,oz]=meta.origin;
    const center={x:u+ox,z:v+oz};
    const path=name=>pavement({meta,ground:{children:ground.children.filter(c=>c.name===name)}},center,8);
    const apron=path('apt-apron'),taxi=path('apt-taxiway');
    const pole=m=>m.props.filter(p=>p.t==='floodlight'&&p.x===u&&p.z===v);
    assert.equal(pole(meta).length,1);
    assert.equal(pole(g.loaded.reserved).length,1);
    assert.ok(g.loaded.reserved.floods.some(([x,z])=>x===u&&z===v));
    const file=new URL('../assets/'+region+'/airports/'+id.toLowerCase(),import.meta.url);
    const raw=JSON.parse(readFileSync(new URL(file.href+'.json')));
    const A=readArrays(raw,Uint8Array.from(readFileSync(new URL(file.href+'.bin'))).buffer);
    alignApronMasts(raw,A);
    const P=A['lights.pos'], types=A['lights.type'];
    for(const type of [14,16]) {
      const found=types.findIndex((t,i)=>t===type&&Math.hypot(u-P[3*i],v-P[3*i+1])<.01);
      assert.ok(found>=0 && Math.abs(P[3*found+2]-(type===14?26.4:25))<.01);
    }
    for(let angle=0;angle<360;angle+=15){
      const p=atStand({...center,h:angle},4);
      assert.ok(apron(p)&&!taxi(p),'mast foot inside the real apron');
    }
    let nearest=Infinity;
    for(const line of g.gate.regionalTaxi())for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],dx=b.x-a.x,dz=b.z-a.z;
      const s=Math.max(0,Math.min(1,((center.x-a.x)*dx+(center.z-a.z)*dz)/(dx*dx+dz*dz||1)));
      nearest=Math.min(nearest,Math.hypot(a.x+s*dx-center.x,a.z+s*dz-center.z));
    }
    assert.ok(nearest>36,'taxi axis must clear a 64.75 m wing and mast');
    for(const ac of ['a350','a320neo','b737']){
      const stop={...g.gate.stop,h:g.gate.headingDeg};
      const roads=serviceRoads(stop,ac), approaching=roads.approach(stop);
      for(let i=0;i<=80;i++){
        const t=i/80;
        for(const p of [roads.bays.tug,approaching.tanker(t),approaching.stairs(t),...approaching.train(t)]){
          assert.ok(Math.hypot(p.x-center.x,p.z-center.z)>14,id+' '+ac+' service lane');
        }
      }
    }
    console.log('PASS',id,'apron mast, paired lights, gate vehicles and axis clearance',nearest.toFixed(2),'m');
  } finally {g.dispose();}
}
