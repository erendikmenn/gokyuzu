// Exercise the installed airport props against actual near vehicle bodies
// in stand coordinates. These conservative boxes do not check the tug's
// coupling to the aircraft or the moving passenger sleeve.
import assert from 'node:assert/strict';
import { Box3, Group, Matrix4 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { vehicle } from '../src/ground/ramp-vehicles.js';
import { serviceRoads, station, towVehicle } from '../src/ground/ramp-traffic.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';
import { sample } from './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';

// An empty far model lets the real loader-independent near LOD supply
// the chassis, wheels and plates. Exclude its flat contact shadow.
function vehicleBounds(name) {
  const root=new Group(),library=new Group(),source=new Group();
  source.name=name;
  library.add(source);
  const handle=vehicle(library,root,name,()=>0);
  const box=new Box3();
  for (const part of root.getObjectByName(name+'-close').children) {
    if (part.name!=='tyre-contact') box.expandByObject(part);
  }
  handle.dispose();
  assert.ok(!box.isEmpty());
  return box;
}

const cart=vehicleBounds('baggage_cart');
const fleet=[vehicleBounds('tug'),vehicleBounds('fuel_truck'),vehicleBounds('baggage_tractor'),
  cart,cart,vehicleBounds('stairs_truck')];
const tmp=new Box3(),matrix=new Matrix4();
let shortest=Infinity,total=0;
for (const id of ['KJFK','SBGR','EGLL','LFPG','RJTT','OMDB','LFPO','YSSY']) {
  const record=sample(id),utm=freeGrid(record),{field,airport}=airportRecord(record,utm);
  const root=new Group(),site=gameAirfield(root,field,[airport],utm,1);
  site.update(site.gate);
  const stand=root.getObjectByName('world-gate-'+id),parts=[];
  for (const name of ['gate-fixed-bridge','gate-sign-support']) {
    const mesh=stand.getObjectByName(name);
    if (!mesh) continue;
    assert.equal(mesh.parent,stand);
    mesh.updateMatrix();
    mesh.geometry.computeBoundingBox();
    for (let j=0;j<mesh.count;j++) {
      mesh.getMatrixAt(j,matrix);
      parts.push(mesh.geometry.boundingBox.clone().applyMatrix4(matrix.premultiply(mesh.matrix)));
    }
  }
  assert.ok(parts.length>0);
  for (const spec of [a320,a350,b737]) {
    const stop={x:0,z:spec.contacts.find(c=>c.kind==='nose').position.z,h:0};
    const roads=serviceRoads(stop,spec.id);
    for (const args of [[0,0,0],[.92,-.8,2],[-.4,.42,-1.6]]) {
      const p=station(stop,...args),route=roads.approach(p),tow=towVehicle(roads.bays.tug);
      for (let j=0;j<=120;j++) {
        const t=j/120,tractor=tow({phase:'hook',tug:t,guide:{p}},.01);
        const poses=[tractor.pose,route.tanker(t),...route.train(t)];
        if (!site.cab) poses.push(route.stairs(t));
        for (const [i,{x,z,h}] of poses.entries()) {
          tmp.copy(fleet[i]).applyMatrix4(matrix.makeRotationY(-h*Math.PI/180)
            .setPosition(x,i>=2&&i<=4?-.065:0,z));
          assert.ok(tmp.min.x>-38 && tmp.max.x<38 && tmp.min.z>-40 && tmp.max.z<39,
            id+' '+spec.id+' outside the paved service bay');
          total++;
          for (const box of parts) {
            const gap=k=>Math.max(0,box.min[k]-tmp.max[k],tmp.min[k]-box.max[k]);
            const d=Math.sqrt(gap('x')**2+gap('z')**2+gap('y')**2);
            shortest=Math.min(shortest,d);
            if (d<.1) assert.fail(id+' '+spec.id+' vehicle '+i+' near a bridge or sign at '+t);
          }
        }
      }
    }
  }
  release(site,root);
}
console.log('PASS',total,'vehicle poses, closest fixed bridge or sign part',shortest.toFixed(2),'m');
