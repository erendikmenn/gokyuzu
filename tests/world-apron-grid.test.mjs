// A mapped stand on a streamed airport keeps its service box between
// surveys. Its grain and slab joints must stay in the taxi chart frame.
import assert from 'node:assert/strict';
import {Group,Matrix4,Raycaster,Vector3} from 'three';
import {airportRecord} from '../src/maps/world/game-map.js';
import {gameAirfield} from '../src/maps/world/game-airfield.js';
import {freeGrid} from '../src/maps/world/free-grid.js';
import {serviceRoads} from '../src/ground/ramp-traffic.js';
import {markings} from '../src/ground/ramp-equipment.js';
import {atStand} from '../src/ground/stands.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';
import './world-airfield-fixtures.mjs';

const sample={id:'EHAM',lon:4.76389,lat:52.308601,elevationM:-3,
  runways:[{aIdent:'06',a:{lon:4.73402023,lat:52.28789902},bIdent:'24',b:{lon:4.77752018,lat:52.30459976},
    widthM:45.11,lengthM:3439.06,surface:'ASP',geometry:'precise'}]};
for(const [far,night,stock] of [[false,0,false],[true,1,false],[true,0,true]]) {
  const grid=freeGrid(far?{lat:48.99,lon:2.55}:sample);
  const {airport,field}=airportRecord(sample,grid);
  const object=new Group();
  const site=gameAirfield(object,field,[airport],grid,night,{renderer:{isWebGPURenderer:stock}});
  const gate=site.gate, base=object.getObjectByName('gate-underlay');
  assert.ok(gate.mapped && gate.id==='E20' && site.needsTiles);
  assert.ok(base && base.receiveShadow && base.renderOrder<4);
  assert.equal(base.parent.name,'world-gate-EHAM');
  if(!stock)assert.equal(base.material.map,null,'same concrete shader, no extra stand texture');
  object.updateMatrixWorld();
  const {position,detail}=base.geometry.attributes;
  for(let i=0;i<position.count;i++) {
    const p=new Vector3().fromBufferAttribute(position,i).applyMatrix4(base.matrixWorld);
    assert.ok(Math.abs(p.y-site.elevation+.095)<1e-4);
    assert.ok(Math.abs(p.x-site.x-detail.getX(i))<.001 && Math.abs(p.z-site.z-detail.getY(i))<.001);
    assert.equal(detail.getZ(i),0,'concrete layer');
  }
  const pose={...gate,h:gate.headingDeg};
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  function paved(p) {
    ray.ray.origin.set(p.x,site.elevation+10,p.z);
    return ray.intersectObject(base,false).length>0;
  }
  assert.ok(paved(atStand(pose,-64.95,12.95)));
  assert.ok(!paved(atStand(pose,-65.1)) && !paved(atStand(pose,-55,13.1)),'no extension across taxiways');
  const matrix=new Matrix4();
  for(const name of ['gate-sign-support','gate-fixed-bridge']) {
    const mesh=object.getObjectByName(name);
    if(!mesh)continue;
    for(let j=0;j<mesh.count;j++) {
      mesh.getMatrixAt(j,matrix);
      matrix.premultiply(mesh.matrixWorld);
      for(const x of [-.49,.49])for(const z of [-.49,.49]) {
        const point=new Vector3(x,-.5,z).applyMatrix4(matrix);
        if(point.y<=site.elevation+.01)assert.ok(paved(point),name+' footing '+j);
      }
    }
  }
  for(const spec of [a350,a320,b737]) {
    const nose=-spec.contacts.find(c=>c.kind==='nose').position.z;
    const stop={...atStand(pose,nose),h:pose.h,nose};
    const roads=serviceRoads(stop,spec.id);
    const layer=new Group(),paint=markings(layer,stop,roads.bays,true,(p,y)=>new Vector3(p.x,y,p.z));
    const lines=layer.getObjectByName('service-bays');
    for(let i=0;i<lines.count;i++) {
      lines.getMatrixAt(i,matrix);
      for(const x of [-.5,.5])for(const z of [-.5,.5]) {
        assert.ok(paved(new Vector3(x,0,z).applyMatrix4(matrix)),spec.id+' bay '+i);
      }
    }
    paint.dispose();
    const vehicles=roads.approach(stop);
    for(let i=0;i<=8;i++) {
      const t=i/8;
      for(const p of [roads.bays.tug,vehicles.tanker(t),...vehicles.train(t),vehicles.stairs(t)]) {
        assert.ok(paved(p),spec.id+' service path '+i);
      }
    }
  }
  const x=Math.floor((4.7689086+180)/360*16384);
  const y=Math.floor(8192*(1-Math.asinh(Math.tan(52.3129702*Math.PI/180))/Math.PI));
  const tile={x,y,key:x+'-'+y,slot:0},empty={tile:[x,y],taxi:[],apron:[],buildings:[]};
  let geometryDisposals=0,materialDisposals=0,textureDisposals=0;
  base.geometry.addEventListener('dispose',()=>geometryDisposals++);
  base.material.addEventListener('dispose',()=>materialDisposals++);
  base.material.map?.addEventListener('dispose',()=>textureDisposals++);
  assert.ok(object.getObjectByName('gate-fixed-bridge'));
  site.install(tile,empty);
  site.update(gate);
  const free=object.getObjectByName('gate-underlay');
  assert.ok(free && free!==base && !base.parent);
  assert.ok(!object.getObjectByName('gate-fixed-bridge'));
  assert.deepEqual([geometryDisposals,materialDisposals,textureDisposals],[1,1,stock?1:0]);
  site.install(tile,empty);
  site.update(gate);
  assert.equal(object.getObjectByName('gate-underlay'),free);
  site.install(tile,null);
  site.update(gate);
  assert.ok(object.getObjectByName('gate-fixed-bridge'));
  assert.ok(!free.parent);
  let pads=0;
  object.traverse(o=>{if(o.name==='gate-underlay')pads++;});
  assert.equal(pads,1,'single service patch across chart turnover');
  site.dispose();
}
console.log('PASS E20 streamed and distant apron alignment, support feet and service equipment');
