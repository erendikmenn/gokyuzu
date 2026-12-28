import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { createChartFrame } from '../src/ui/chart-frame.js';
import { chartAirports, chartAirportCenter, chartOccupied } from '../src/ui/chart-symbols.js';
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
  // HUD tracks the aircraft's survey, independently of a panned J chart.
  const title=world.surveyAt(focus);
  assert.deepEqual(title.airportNames,chart.airportNames);
  assert.ok(title.landmarks.some(l=>l.id===chart.landmarks[0].id));
  assert.equal(world.surveyAt({x:x+100000,z:-n}),null);
  assert.equal(world.chartAt(focus),chart);
  const frame=createChartFrame();frame.set(chart);
  assert.ok(Math.abs(frame.gridX(x,-n)-title.x)<1e-6);
  assert.ok(Math.abs(frame.gridZ(x,-n)-title.z)<1e-6);
  if(id==='ist'){
    assert.equal(title.regionName(1300,1500,false),istanbul.regionName(1300,1500,false));
    assert.equal(title.regionName(7500,-7600,true),istanbul.regionName(7500,-7600,true));
  }
  // From each distant departure the route's grid is more than 130° from
  // the sheet. Labels and picks still recover the survey's exact metres.
  assert.ok(Math.abs(Math.atan2(b,a))>2);
  for (const p of chart.landmarks.concat(runways.airports.map(f=>f.center))) {
    const x=u+a*p.x+c*p.z, z=v+b*p.x+d*p.z;
    assert.ok(Math.hypot(frame.gridX(x,z)-p.x,frame.gridZ(x,z)-p.z)<1e-6);
    assert.ok(Math.hypot(frame.routeX(p.x,p.z)-x,frame.routeZ(p.x,p.z)-z)<1e-6);
  }
  for (const theta of [-3,-1,0,.7,2.9]) {
    const dx=Math.sin(theta), dz=-Math.cos(theta);
    const sceneHeading=Math.atan2(a*dx+c*dz,-(b*dx+d*dz));
    assert.ok(Math.abs(frame.heading(sceneHeading)-theta)<1e-8);
  }
  // The local chart should only request the visible tiles, even if
  // its route-grid bounding box is twice as wide and twice as tall.
  const expectBounds=(left,right)=>left.forEach((v,k)=>assert.ok(Math.abs(v-right[k])<1e-6));
  const cx=frame.routeX(300,-200),cz=frame.routeZ(300,-200);
  expectBounds(frame.bounds(cx,cz,500,320,chart.axes),[-200,-520,800,120]);
  frame.set({}, { headingOffset:()=>135 }, x,-n);
  const delta=Math.SQRT1_2*820;
  expectBounds(frame.bounds(300,-200,500,320),[300-delta,-200-delta,300+delta,-200+delta]);
  const corners=[];
  for(const dx of [-500,500])for(const dz of [-320,320]){
    const ex=cx+frame.east(dx,dz)-u,ez=cz+frame.south(dx,dz)-v;
    corners.push([(d*ex-c*ez)/(a*d-b*c),(a*ez-b*ex)/(a*d-b*c)]);
  }
  const xs=corners.map(p=>p[0]),zs=corners.map(p=>p[1]);
  expectBounds(frame.bounds(cx,cz,500,320,chart.axes),[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)]);
  assert.ok(Math.abs(frame.heading(-135*Math.PI/180))<1e-8);
  frame.set(null);
  assert.equal(frame.dx(75,-9),75);
  assert.equal(frame.dz(75,-9),-9);
  const first={icao:runways.airports[0].icao,center:{x:0,z:0},runways:[]};
  const existing=[first],displayed=chartAirports(existing,chart);
  assert.equal(displayed.length,runways.airports.length);
  assert.equal(existing.length,1);assert.equal(displayed[0],first);
  assert.equal(chartAirportCenter(first),first.center);
  const anchor=chartAirportCenter(first,chart);
  assert.ok(Math.abs(u+a*runways.airports[0].center.x+c*runways.airports[0].center.z-anchor.x)<1e-6);
  assert.ok(Math.abs(v+b*runways.airports[0].center.x+d*runways.airports[0].center.z-anchor.z)<1e-6);
  assert.deepEqual(first.center,{x:0,z:0});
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

// KSFO → KLAX at 1360×768. The bridge marker falls on the first two
// letters even though its text fits to their left.
const occupied=[286,145,318,177, 288,125,320,138];
assert.ok(chartOccupied(occupied,293-7,134-7,293+7,134+7));
assert.ok(chartOccupied(occupied,296-7,141-7,296+7,141+7));
assert.equal(chartOccupied(occupied,230,94,244,108),false);
occupied.push(230,94,244,108);
assert.equal(chartOccupied(occupied,244,94,380,108),false);
assert.equal(chartOccupied(occupied,243,94,380,108),true);
