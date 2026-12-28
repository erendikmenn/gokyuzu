import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceMounts, serviceRoads } from '../src/ground/ramp-traffic.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { gatePositions } from '../data/world/airfield-gates.js';
import a350 from '../src/aircraft/a350/spec.js';
import { loadRegionalTerrain } from './tr-data.mjs';

// Inspect the outside of the rubber, not just the centre curve. A
// single tangent point gives almost no weight to a ten-metre hose.
function check(id,floor,h=0,fitted){
  const level=fitted?.05:0,stop={x:0,y:0,z:0,h},roads=serviceRoads(stop,id);
  const fuel=fitted||roads.layout.fuel, truck=roads.approach(stop).tanker(1);
  truck.y=floor(truck)+level;
  const root=new T.Group();
  let reads=0;
  const gear=equipment(root,(p,y)=>{
    reads++;
    return new T.Vector3(p.x,floor(p)+y,p.z);
  },id,level);
  const hose=root.getObjectByName('refuelling-hose'),shade=root.getObjectByName('apron-contact');
  const {position,normal,color}=hose.geometry.attributes;
  const topology=hose.geometry.index,paint=color.version;
  assert.equal(position.count,49*12);
  assert.equal(topology.count,48*12*6);
  const v=new T.Vector3(),w=new T.Vector3(),m=new T.Matrix4(),states=[];
  let lowest=Infinity,contact=0,peak=0;
  for(let n=1;n<384;n++){
    const step=Math.min(n,384-n);
    gear.begin();
    gear.tanker(truck,stop,fuel,.76+.24*step/192);
    gear.finish();
    assert.ok(hose.visible && hose.geometry.index===topology && hose.geometry.attributes.position===position);
    assert.equal(color.version,paint,'jacket paint is static');
    assert.ok(shade.count<=26 && shade.count<=shade.instanceMatrix.count);
    if(n>192){
      assert.deepEqual(position.array,states[step],'retraction retraces the deployed jacket');
      continue;
    }
    states[step]=position.array.slice();
    const rings=[],gaps=[];
    for(let i=0;i<=48;i++){
      const p=new T.Vector3();
      let low=Infinity;
      for(let j=12*i;j<12*(i+1);j++){
        v.fromBufferAttribute(position,j);
        low=Math.min(low,v.y-floor(v)-level);
        p.add(v);
        if(step>1)peak=Math.max(peak,v.distanceTo(w.fromArray(states[step-1],j*3)));
      }
      p.divideScalar(12);
      rings.push(p);
      gaps.push(low);
      lowest=Math.min(lowest,low);
      for(let j=12*i;j<12*(i+1);j++){
        v.fromBufferAttribute(position,j).sub(p);
        assert.ok(Math.abs(v.length()-.067)<.000004,'round cross-section');
        assert.ok(v.dot(w.fromBufferAttribute(normal,j))>.06699);
      }
    }
    for(let i=1;i<48;i++){
      const a=rings[i-1],b=rings[i],c=rings[i+1];
      const turn=b.clone().sub(a).angleTo(c.clone().sub(b));
      assert.ok(turn<Math.PI/2 && a.distanceTo(c)>.3*Math.sin(turn),'no collapsed bend');
    }
    if(step!==192)continue;
    if(id==='a320neo'){
      assert.ok(Math.min(...gaps)>.18,'short hose hangs free');
      continue;
    }
    let run=0,pads=0;
    for(let i=1;i<=48;i++){
      if(gaps[i]>.012){run=0;continue;}
      if(gaps[i-1]<=.012)run+=rings[i].distanceTo(rings[i-1]);
      contact=Math.max(contact,run);
      if(i%2)continue;
      for(let j=0;j<shade.count;j++){
        shade.getMatrixAt(j,m);
        v.setFromMatrixPosition(m);
        if(Math.hypot(v.x-rings[i].x,v.z-rings[i].z)>.001)continue;
        for(const x of [-1,1])for(const z of [-1,1]){
          v.set(x,0,z).applyMatrix4(m);
          assert.ok(Math.abs(v.y-floor(v)-level-.026)<(fitted?.006:.00001),'footprint follows the grade');
        }
        pads++;
      }
    }
    assert.ok(contact>(id==='a350'?3:2.5) && pads>=6,'continuous rubber contact and local shadows');
  }
  assert.ok(lowest>=0 && peak<.08,'deployment clearance '+lowest+', largest step '+peak);
  assert.ok(reads<=(fitted?10:3),'cache terrain across 383 frames, got '+reads);
  gear.dispose();
  console.log('PASS',id,fitted?'LTAC 116':'planar',contact.toFixed(3),'m seated,',
    (lowest*1000).toFixed(1),'mm minimum clearance,',reads,'terrain reads');
}
for(const id of ['a350','b737','a320neo']){
  check(id,()=>0);
  check(id,p=>.09*p.x-.074*p.z);
}

const available=p=>existsSync(new URL('../assets/'+p,import.meta.url));
if(available('tr/terrain/index.bin') && available('ist/terrain/index.json')){
  const {fly}=loadRegionalTerrain();
  const grid=regionalGrid(JSON.parse(readFileSync(new URL('../data/tr/region.json',import.meta.url))));
  const [ref,,lon,lat,bx,by]=gatePositions.LTAC;
  assert.equal(ref,'116');
  const mark=grid.position({lon,lat}),back=grid.position({lon:bx,lat:by}),base=fly(mark.x,mark.z);
  const h=Math.atan2(mark.x-back.x,back.z-mark.z)*180/Math.PI;
  // Same recorded aircraft attitude as ground-ramp-attitude, on native tiles.
  const flight={position:new T.Vector3(-130.7878,955.083484,1250.7092),
    quaternion:new T.Quaternion(.004198908375704,-.9896110203188033,.030083724009419,.1405253257664)};
  const guide={x:-123.5746793865,z:1275.594921583,h:163.83574824,nose:25.91};
  const layout=serviceRoads(guide,'a350').layout, nose=a350.contacts.find(c=>c.kind==='nose').position;
  const {fuel}=serviceMounts(layout,nose,flight,guide,951.103);
  check('a350',p=>fly(p.x+mark.x,p.z+mark.z)-base,h,fuel);
}else console.log('SKIP LTAC 116 hose on regional terrain');
