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

// A terminal and its apron can end at a z14 boundary while the taxi
// centre line lies in the next tile. Do not tie the light to that lane.
const t={x:8192,y:8192,key:'8192-8192',slot:0};
const grid=freeGrid({lon:.010986328125,lat:-.01098632805768});
const airport={icao:'APR',runways:[{width:45,surface:'ASP',ends:[
  {x:-475,z:-1100,ident:'18'}, {x:-475,z:1100,ident:'36'},
]}]};
const survey={
  tile:[t.x,t.y],taxi:[],taxiRefs:[],gates:[[2050,2051,'']],
  apron:[[[1800,2048,2300,2048,2300,2250,1800,2250]]],
  buildings:[[17,[1920,1950,2160,1950,2160,2048,1920,2048]]],
};
const root=new Group(),site=gameAirfield(root,{id:'APR'},[airport],grid,1);
site.install(t,survey);
assert.equal(site.taxiPaths().length,0);
const pool=root.getObjectByName('apron-light-spill');
assert.equal(pool?.count,1,'one light on the apron without a local taxi segment');
let drops=0;
pool.material.map.addEventListener('dispose',()=>drops++);
site.install(t,{...survey,apron:[]});
assert.equal(root.getObjectByName('apron-light-spill'),undefined);
assert.equal(drops,0);
site.install(t,survey);
assert.equal(root.getObjectByName('apron-light-spill').material.map,pool.material.map);
release(site,root);
assert.equal(drops,1);
console.log('PASS gate-side illumination independent of the taxi tile, no light without an apron');
