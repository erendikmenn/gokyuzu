// CPU probes of the actual flight geometry, including the two different
// bearings (the street grid and a moving chart's transported north).
import assert from 'node:assert/strict';
import { Group } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { movingChart } from '../src/maps/world/game-chart.js';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { close, measure } from './world-landmark-measure.mjs';

function placement(site,detail,name,inside,outside,corners) {
  const grid=freeGrid(site),root=new Group(),angle=-1.17;
  const home={...site,x:5312,z:-9123,angle};
  assert.ok(grid.restore(home,home));
  const label=movingChart(grid)(home).labels.find(l=>l.k==='lm'&&Math.hypot(l.x,l.z)<.1);
  assert.equal(label?.t,name);

  let grade=0,datum=NaN;
  const terrain=(x,z)=>datum+grade*(.09*(x-home.x)-.064*(z-home.z));
  const layer=gameLandmarks(root,grid,0,terrain);
  const a=site.bearing*Math.PI/180-angle;
  const world=(x,z)=>[home.x+x*Math.cos(a)-z*Math.sin(a),home.z+x*Math.sin(a)+z*Math.cos(a)];
  for(const p of inside)assert.ok(layer.excludes(...world(...p)),name+' rotated mask '+p);
  for(const p of outside)assert.ok(!layer.excludes(...world(...p)),name+' neighbouring lot '+p);
  const tick=()=>layer.update({x:home.x+(detail?0:6000),z:home.z,altitudeM:120});
  for(let i=0;i<4;i++)tick();
  const mesh=root.getObjectByName('world-landmark-'+site.id),g=mesh.geometry;
  close(mesh.rotation.y,angle,1e-6,'grid convergence');
  assert.equal(mesh.position.y,0,'pending DEM');
  const pos=g.attributes.position,rest=pos.array.slice();
  const curb=new Set(g.userData.footings.flatMap(b=>b.indices||[]));
  // Reverse the grade while keeping the centre fixed. Both ends of every
  // foundation wall must stay below grade, and the superstructure rigid.
  datum=64;
  for(const slope of [1,-1,0]) {
    grade=slope;
    for(let i=0;i<=60;i++)tick();
    assert.ok(mesh.geometry===g,'grade cannot rebuild the tower');
    close(mesh.position.y,datum);
    const points=new Set();
    for(let i=0;i<pos.count;i++) {
      const y=rest[3*i+1],x=pos.getX(i),z=pos.getZ(i);
      if(y>=17||!slope)close(pos.getY(i),y,.031,'level floors');
      if(!curb.has(3*i+1))continue;
      const X=home.x+x*Math.cos(angle)+z*Math.sin(angle);
      const Z=home.z+z*Math.cos(angle)-x*Math.sin(angle);
      close(pos.getY(i)+datum,terrain(X,Z)+y,.031,'street contact');
      if(y===-2)points.add(x+','+z);
    }
    assert.equal(points.size,corners,'full perimeter on DEM');
    assert.equal(curb.size,4*corners,'both ends of each foundation panel');
  }
  layer.dispose();
  assert.ok(!root.children.length);
}

function lighting(site,detail) {
  const day=landmarkGeometry(site,0,detail),night=landmarkGeometry(site,1,detail);
  assert.deepEqual(day.index.array,night.index.array);
  assert.deepEqual(day.attributes.position.array,night.attributes.position.array);
  const {position:p,color:c}=night.attributes,base=day.attributes.color;
  const pixels=test=>{
    let count=0;
    for(let i=0;i<p.count;i++)
      if(test(p.getY(i),c.getX(i),c.getY(i),c.getZ(i),base.getX(i)))count++;
    return count;
  };
  const tris=day.index.count/3;
  assert.equal(day.groups.length,0);
  assert.ok(tris<(detail?12000:2400));
  assert.ok(pixels((y,r,g,b)=>y>20&&y<185&&r>.38&&r>g&&g>b)>=4,site.id+' occupied offices');
  assert.ok(pixels((y,r,g,b,d)=>y>20&&y<185&&r<.1&&d>.22)>40,site.id+' unlit masonry');
  return {pixels,tris,dispose(){day.dispose();night.dispose();}};
}

function empire(detail) {
  const m=measure('empire-state',detail),{site}=m;
  close(site.lon,-73.9856699,1e-7);
  close(site.lat,40.7484193,1e-7);
  close(site.bearing,29.1,.05);
  close(m.max.y,443.18,.0001,'aerial');
  for(const [x,z,y] of [[62,14,17],[40,0,75],[32,21.5,90],[32,11,115],
    [26.4,18,255],[23,14,290],[22,-8,310],[20,3,320],[15,2,330],[2.3,0,381],[0,0,443.18]])
    close(m.roof(x,z),y,.001,'Empire State setback '+x+','+z);
  assert.equal(m.roof(-64.9,12),undefined,'adjoining west lot');
  const front=(x,y)=>m.hit([x,y,55],[0,0,-1]).z;
  for(const s of [-1,1]) {
    close(front(16*s,44),25,.15,'projecting wing');
    close(front(16*s,180),20.7,.8);
    close(front(16*s,270),18.6,.2);
  }
  close(front(0,180),14.15,.1,'central light court');
  close(front(0,321),13.18,.02,'86th-floor railing');
  close(front(0,322),10.25,.15,'open walk');
  assert.ok(front(0,344)>front(0,366)+1.4,'tapered mooring mast');
  assert.ok(front(0,436)<.6,'thin upper aerial');
  if(detail) {
    assert.ok(front(27,170)>front(16,170)+.52,'deep limestone return');
    for(let i=0;i<42;i++) {
      const h=115+i*140/42;
      assert.ok(front(16,h+.51)>front(16,h+2)+.055,'spandrel '+(31+i));
    }
    assert.ok(m.count(p=>p.y>=320&&p.y<321.2&&Math.abs(p.z-13.18)<.01)>14,'railing posts');
  }
  const l=lighting(site,detail);
  for(const [y,Y] of [[255,290],[290,330],[330,378]])
    assert.ok(l.pixels((h,r,g,b)=>h>=y&&h<Y&&r>.12&&r>g&&g>b)>8,'warm crown '+y);
  assert.ok(l.pixels((y,r,g,b)=>y>442&&r>.7&&g<.06&&b<.06)>=8,'red warning light');
  placement(site,detail,'Empire State Building',[[0,0],[-.4,-2.9],[60,-30]],
    [[-74.53,13],[-83,-17.95],[40,34]],4);
  m.dispose();
  l.dispose();
  return l.tris;
}

for(const detail of [false,true]) {
  const esb=empire(detail);
  console.log('PASS Empire State Building',detail?'near':'far',esb,'triangles, setbacks, lights and grade');
}
