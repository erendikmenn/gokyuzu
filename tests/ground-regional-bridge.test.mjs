// Repeat the World reservation against the actual regional ground, terminal
// capsules and Draco geometry. An empty stand in a generated scene is not a
// substitute for the full airport, which can have a deployed bridge baked in.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { loadField } from './ground-field.mjs';
import { gatePositions } from '../data/world/airfield-gates.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { arrivalCab, atStand, parkBridges, reserveArrival, openTaxiPaths } from '../src/ground/stands.js';
import { clearStrip, PUSH } from '../src/ground/guidance.js';
import { retractTunnel } from '../src/world-sf/airports_buildings.js';
import { Colliders } from '../src/world-sf/colliders.js';
import wide from '../src/aircraft/a350/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import airbus from '../src/aircraft/a320neo/spec.js';

const read = path => readFileSync(new URL('../'+path, import.meta.url));
const grid = regionalGrid(JSON.parse(read('data/tr/region.json')));
const lib = name => readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/'+name)));
const init = runInNewContext(lib('draco_wasm_wrapper.js')+';DracoDecoderModule',{TextDecoder});
const draco = await init({wasmBinary:lib('draco_decoder.wasm')});
const decoder = new draco.Decoder();

function checkHead(id, index, arm) {
  const bytes=read('assets/tr/airports/'+id.toLowerCase()+'_buildings.glb');
  const size=bytes.readUInt32LE(12), doc=JSON.parse(bytes.toString('utf8',20,20+size));
  const node=doc.nodes.find(n=>n.name==='jetbridge_'+index);
  const [x,y,z]=node.translation, head=new Box3(), cab=arm.parked;
  for(const p of doc.meshes[node.mesh].primitives) {
    const ext=p.extensions.KHR_draco_mesh_compression, view=doc.bufferViews[ext.bufferView];
    const start=28+size+(view.byteOffset||0);
    const mesh=new draco.Mesh(), values=new draco.DracoFloat32Array();
    assert.ok(decoder.DecodeArrayToMesh(bytes.subarray(start,start+view.byteLength),view.byteLength,mesh).ok());
    const attr=decoder.GetAttributeByUniqueId(mesh,ext.attributes.POSITION);
    assert.ok(decoder.GetAttributeFloatForAllPoints(mesh,attr,values));
    const geo=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(
      Array.from({length:values.size()},(_,k)=>values.GetValue(k)),3));
    geo.translate(x,y,z);
    if (arm.retract) retractTunnel(geo,arm.retract);
    const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++) {
      const v=new Vector3().fromBufferAttribute(pos,i);
      if (Math.hypot(v.x-cab.x,v.z-cab.z)<3 && v.y>3) head.expandByPoint(v);
    }
    draco.destroy(values);
    draco.destroy(mesh);
  }
  assert.ok(head.containsPoint(new Vector3(cab.x,cab.floor,cab.z)),id+' moving sleeve starts in physical GLB');
}

function checkBay(id, [ref, bridge, lon, lat, bx, by] = gatePositions[id]) {
  if (!existsSync(new URL('../assets/tr/airports/'+id.toLowerCase()+'_buildings.glb',import.meta.url))) {
    console.log('SKIP missing terminal',id);
    return;
  }
  const {apt,world}=loadField('tr',id), source=apt.meta;
  const front=grid.position({lon,lat}), back=grid.position({lon:bx,lat:by});
  const mark={...front,h:Math.atan2(front.x-back.x,back.z-front.z)*180/Math.PI};
  const reserved=reserveArrival(parkBridges(source,mark),mark);
  if (id==='LTBJ') {
    const parked=m=>m.stands.filter(s=>s.occ);
    const before=reserveArrival({...source,icao:'NONE'},mark);
    assert.equal(parked(reserved).length,parked(before).length,'preserve the static fleet');
    const row=parked(reserved).filter(s=>Number(s.ref)>=8 && Number(s.ref)<=13);
    assert.equal(row.length,6);
    assert.equal(source.stands.filter(s=>s.ref).length,0,'never rewrite the airport asset');
    // Independent WGS84 checks at both ends of the published parking row.
    for (const [ref,lat,lon] of [['8',27.35,11.16],['13',33.82,9.21]]) {
      const p=grid.position({lat:38+17/60+lat/3600,lon:27+9/60+lon/3600});
      const s=row.find(s=>s.ref===ref), [x,z]=source.origin;
      assert.ok(Math.hypot(s.x+x-p.x,s.z+z-p.z)<.03,ref);
    }
    const route=[atStand(mark,-118),atStand(mark,-126,371)];
    route.apronExit=true;
    assert.equal(openTaxiPaths(before,[route],p=>p,wide.span).length,0);
    assert.equal(openTaxiPaths(reserved,[route],p=>p,wide.span).length,1,'apron to TWY E');
    const blocked=[atStand(mark,-192),atStand(mark,-197,300)];
    blocked.apronExit=true;
    assert.equal(openTaxiPaths(reserved,[blocked],p=>p,wide.span).length,0,'new row remains solid');
  }
  const changed=reserved.jetbridges.filter((j,i)=>j!==source.jetbridges[i]);
  const cab=arrivalCab(reserved,mark);
  const [arm]=changed;
  if (bridge) {
    assert.equal(changed.length,1,id);
    assert.equal(arm.occ,false);
    assert.equal(parkBridges(reserved,mark).jetbridges.find(j=>j.parked),arm,'revisit');
    checkHead(id,reserved.jetbridges.indexOf(arm),arm);
    if (id!=='LCEN') assert.ok(cab && Math.hypot(cab.x-mark.x,cab.z-mark.z)<32,id);
  } else {
    assert.equal(id+' '+ref,'LCEN 109');
    assert.equal(changed.length,0,'remote stop must not retract the neighbouring bridge');
    assert.ok(!cab,'stairs at LCEN 109');
  }
  const solids=new Colliders();
  solids.addAirport(reserved,{terrain:{getHeight:world.getGroundHeight}});
  world.hitTest=(...args)=>solids.hitTest(...args);
  const [ox,oz]=reserved.origin;
  if (bridge) assert.equal(world.hitTest(ox+arm.parked.x,8,oz+arm.parked.z,.2),'yolcu köprüsü',id+' collar must remain solid');
  const centre=atStand(mark,-25.91);
  for(const model of [wide,boeing,airbus]) {
    const nose=-model.contacts.find(c=>c.kind==='nose').position.z;
    const stop={...atStand({...centre,h:mark.h},nose),h:mark.h,nose};
    assert.ok(clearStrip({...apt,meta:reserved},world,model,stop,PUSH+3),id+' '+model.id);
  }
  console.log('PASS',id,ref,cab?'contact':'stairs','3 aircraft clear');
}

for (const id of ['LTBJ','LTBS','LTAC','LTDB','LTFE','LTAJ','LCEN']) checkBay(id);
// Preserve the former regional stand's animated sleeve and collision
// coverage separately from the new A350 stop on the open apron.
checkBay('LCEN',['108',true,33.5016666,35.1501583,33.5006832,35.1501351]);
draco.destroy(decoder);
