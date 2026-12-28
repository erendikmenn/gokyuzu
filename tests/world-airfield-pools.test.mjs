import assert from 'node:assert/strict';
import { AdditiveBlending, Group, Matrix4, Raycaster, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { sample } from './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';

const maps=new Set();
for (const id of ['SBGR','EGLL','KJFK','LFPG']) for (const compact of [false,true]) {
  const record=sample(id),utm=freeGrid(record),{field,airport}=airportRecord(record,utm);
  const r=stripFrame(airport.runways[0]);
  globalThis.matchMedia=()=>({matches:compact});
  for (const night of [0,1]) {
    const root=new Group(),site=gameAirfield(root,field,[airport],utm,night);
    const lamps=root.getObjectByName('apron-light-spill');
    if (!night) {
      assert.ok(!lamps,'no pool draw in daylight');
      release(site,root);
      continue;
    }
    assert.ok(lamps?.isInstancedMesh,id+' SF spill at measured gate fronts');
    assert.equal(lamps.material.name,'apt-floodpool');
    assert.equal(lamps.material.blending,AdditiveBlending);
    assert.ok(!lamps.material.depthWrite && lamps.material.opacity>0 && lamps.material.opacity<=.42);
    assert.ok(lamps.count>0 && lamps.count<=(compact?12:36));
    const texture=lamps.material.map;
    assert.ok(!maps.has(texture),'independent field lifetime');
    maps.add(texture);
    assert.equal(texture.image.width,128);
    const apron=root.getObjectByName('aprons'), centres=[];
    const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
    root.updateMatrixWorld();
    for (let i=0;i<lamps.count;i++) {
      const m=new Matrix4();
      lamps.getMatrixAt(i,m);
      const p=new Vector3().setFromMatrixPosition(m).applyMatrix4(lamps.matrixWorld);
      assert.ok(Math.abs(p.y-site.elevation)<.16 && !r.contains(p.x,p.z,48));
      assert.ok(centres.every(q=>q.distanceTo(p)>60));
      centres.push(p);
      ray.ray.origin.copy(p);
      ray.ray.origin.y+=2;
      assert.ok(ray.intersectObject(apron,false).length,id+' paved area under light');
    }
    let disposals=0;
    texture.addEventListener('dispose',()=>disposals++);
    site.update({x:site.x+site.radius+6000,z:site.z});
    assert.ok(!lamps.visible);
    site.update(site.gate);
    assert.ok(lamps.visible);
    release(site,root);
    assert.equal(disposals,1);
    console.log('PASS',id,compact?'compact':'full',centres.length,'night apron pools on one SF draw');
  }
}
