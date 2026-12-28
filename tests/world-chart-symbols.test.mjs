import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { chartAirports } from '../src/ui/chart-symbols.js';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { MAPS } from '../src/maps/index.js';
import { MAP as istanbul } from '../src/maps/ist.js';

const loadJSON=path=>path.endsWith('packs.json') ? {} : readFile(path,'utf8').then(JSON.parse);
const regions=regionCatalog({loadJSON});
const ist={lon:28.97,lat:41.02},sf={lon:-122.4,lat:37.78};
for (const [id,from,to] of [['ist',sf,ist],['sf',ist,sf]]){
  const {runways}=await regions.read(id),utm=routeProjection(from,to);
  const [x,n]=utm.fwd(to.lon,to.lat),focus={x,z:-n,y:350};
  const ctx={focus,map:{utm,fields:[],regions},loader:{loadJSON}};
  const world=streamRegions(ctx,{object:new Group(),stats:{},showGlobe(){},update(){},dispose(){},updateSigns(){}},
    MAPS,{async terrain(){return {object:new Group(),tree:{},update(){},dispose(){}};},layers:[]});
  await world.ready;
  const camera=new PerspectiveCamera();
  camera.position.copy(focus);world.update(.05,camera);
  const chart=world.chartAt(focus);
  const original=await loadJSON('data/'+id+'/landmarks.json');
  assert.deepEqual(chart.landmarks.map(l=>l.id).sort(),original.landmarks.map(l=>l.id).sort());
  assert.deepEqual(chart.labels,[]);
  const [a,b,c,d,u,v]=chart.axes;
  const first={icao:runways.airports[0].icao,center:{x:0,z:0},runways:[]};
  const existing=[first],displayed=chartAirports(existing,chart);
  assert.equal(displayed.length,runways.airports.length);
  assert.equal(existing.length,1);assert.equal(displayed[0],first);
  const codes=displayed.map(apt=>chart.airportNames[apt.icao].code).sort();
  assert.deepEqual(codes,id==='sf'?['NGZ','OAK','SFO']:['ISL','IST','SAW']);
  for(const field of runways.airports.slice(1)){
    const projected=displayed.find(f=>f.icao===field.icao);
    const check=(p,q)=>{
      assert.ok(Math.abs(q.x-(u+a*p.x+c*p.z))<1e-6);
      assert.ok(Math.abs(q.z-(v+b*p.x+d*p.z))<1e-6);
    };
    check(field.center,projected.center);
    field.runways.forEach((r,k)=>r.ends.forEach((e,j)=>check(e,projected.runways[k].ends[j])));
  }
  if(id==='ist')for (const big of [false,true]) {
    const labels=[],native=[];
    istanbul.drawPlaces({},x=>x,z=>z,(t,x,z,...style)=>native.push([t,u+a*x+c*z,v+b*x+d*z,...style]),1,big);
    chart.drawPlaces({},x=>x,z=>z,(...p)=>labels.push(p),1,big);
    assert.ok(labels.length>0);assert.deepEqual(labels,native);
  }
  world.dispose();
}
console.log('PASS original landmarks, city labels and all six local airport symbols on rotated charts');
