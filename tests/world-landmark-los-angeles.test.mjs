import assert from 'node:assert/strict';
import { Group } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { movingChart } from '../src/maps/world/game-chart.js';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { close, measure } from './world-landmark-measure.mjs';

// Count lit vertices only in the part of the elevation being tested. A red
// aviation light alone cannot satisfy the curtain wall or roof checks.
function inspect(site,detail,name) {
  const grid=freeGrid(site);
  const labels=movingChart(grid)({x:0,z:0}).labels;
  assert.ok(labels.some(p=>p.k==='lm'&&p.t===name&&Math.hypot(p.x,p.z)<.1),name);
  const g=landmarkGeometry({...site,bearing:0},1,detail);
  const {position:p,color:c}=g.attributes;
  const lights=test=>{
    let n=0;
    for(let i=0;i<p.count;i++)
      if(test(p.getY(i),c.getX(i),c.getY(i),c.getZ(i),p.getX(i),p.getZ(i)))n++;
    return n;
  };
  const count=g.index.count/3;
  g.dispose();
  return {lights,count};
}

// Late terrain data can change at the curb without changing the centre.
// Test in a rotated chart. The upper envelope must remain rigid and the
// low skirt must follow the local sample on both sides of the building.
function checkGrade(site,detail) {
  const grid=freeGrid(site),angle=.58,c=Math.cos(angle),s=Math.sin(angle);
  assert.ok(grid.restore({...site,x:0,z:0,angle},{...site,x:0,z:0}));
  const root=new Group();
  let grade=0;
  const terrain=(x,z)=>70+grade*(.061*x-.044*z);
  const layer=gameLandmarks(root,grid,0,terrain);
  const tick=()=>layer.update({x:0,z:0,altitudeM:detail?90:6000});
  tick();
  const mesh=root.getObjectByName('world-landmark-'+site.id);
  const pos=mesh.geometry.attributes.position,original=pos.array.slice();
  for(const slope of [1,-1,0]) {
    grade=slope;
    for(let k=0;k<=60;k++)tick();
    let low=0,high=0;
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i),z=pos.getZ(i),y=original[3*i+1];
      if(y>10||!slope)close(pos.getY(i),y,.031,'rigid upper floors');
      if(Math.abs(y+1.8)>.001)continue;
      const delta=terrain(c*x+s*z,c*z-s*x)-70;
      close(pos.getY(i),y+delta,.031,'terrain skirt');
      if(delta<-.5)low++;
      if(delta>.5)high++;
    }
    if(slope)assert.ok(low>2&&high>2,site.id+' uphill and downhill toe');
  }
  layer.dispose();
}

for(const detail of [false,true]) {
  const bank=measure('us-bank-tower',detail);
  close(bank.site.lat,34.0510683,.0000001);
  close(bank.site.lon,-118.2544246,.0000001);
  close(bank.site.bearing,37.5,.05);
  close(bank.max.y,310.2864,.0001);
  for(const s of [-1,1]) {
    close(bank.roof(0,28*s),195);
    close(bank.roof(19*s,19),225);
    close(bank.roof(-19*s,-19),225);
    close(bank.roof(3,22*s),250);
    close(bank.roof(23*s,1),280);
    for(const t of [-1,1])close(bank.roof(s*11.1,t*11.1),310.2864,.0001,'obstruction lights');
  }
  close(bank.roof(28,-15),8,.01,'uphill podium');
  close(bank.roof(9,0),309.78,.01,'helipad');
  close(bank.hit([40,292,0],[-1,0,0]).x,17,.15,'glass cylinder');
  assert.equal(bank.roof(-21,-32),undefined,'stairs kept open');
  assert.equal(bank.roof(34,-15),undefined,'east lot');
  if(detail) {
    const front=y=>bank.hit([.2,y,45],[0,0,-1]).z;
    for(let i=1;i<=48;i++) {
      const top=8+187*i/48;
      assert.ok(front(top-.45)>front(top-2.7)+.2,'relief of stone band '+i);
    }
    assert.ok(bank.roof(0,26)>196&&bank.roof(20,0)>281,'setback equipment');
    assert.ok(bank.count(p=>p.y>309.8&&Math.abs(Math.hypot(p.x,p.z)-10.3)<.01)>30,'landing circle');
  }
  const us=inspect(bank.site,detail,'U.S. Bank Tower');
  assert.ok(us.lights((y,r,g,b)=>y>288&&y<308&&b>.7&&g>.5&&r>.3)>24,'lit cylindrical crown');
  assert.ok(us.lights((y,r,g,b)=>y>310&&r>.8&&g<.1&&b<.1)>=16,'red beacons');
  assert.ok(us.lights((y,r,g,b)=>y>10&&y<275&&r>.5&&g>.2&&b<.3)>12,'occupied offices');
  checkGrade(bank.site,detail);
  bank.dispose();
}
console.log('PASS Los Angeles setbacks, helipad, windows, lighting and late terrain');
