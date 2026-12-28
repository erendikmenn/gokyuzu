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

  const grand=measure('wilshire-grand',detail);
  close(grand.site.lat,34.050113,.0000001);
  close(grand.site.lon,-118.259937,.0000001);
  close(grand.site.bearing,37.5,.05);
  close(grand.max.y,335.28,.001);
  close(grand.roof(-18.2,7.15),335.28,.001,'offset mast');
  close(grand.roof(10,11),268,.01,'hotel roof');
  close(grand.roof(5,-8),268,.01,'rear roof');
  close(grand.roof(-10,0),268,.01,'terrace crossing');
  for(const x of [1,27])close(grand.roof(x,0),245,.01,'recessed plant deck');
  close(grand.roof(-72,33),26,.01,'glass podium');
  for(const [x,z] of [[-42.8,66.4],[-83.8,53.9],[0,25],[24.8,5],[27,-10]])
    assert.equal(grand.roof(x,z),undefined,'service drives and pedestrian plaza');
  const crest=x=>Math.max(...grand.points.filter(p=>p.z>8.7&&Math.abs(p.x-x)<2).map(p=>p.y));
  close(crest(-18),268+29.5656,.001,'sail above the hotel');
  assert.ok(crest(-2)>290&&crest(7)>282&&crest(7)<285&&crest(17)<277,'curving LED edge');
  const curve=x=>grand.hit([x,130,30],[0,0,-1]).z;
  assert.ok(curve(0)>curve(-18)+1.45&&curve(0)>curve(23)+1.45,'bowed hotel facade');
  const floors=detail?72:9;
  const facade=y=>grand.hit([.57,y,28],[0,0,-1]).z;
  for(let i=0;i<floors;i++)
    assert.ok(facade(5+263*i/floors+1.02)>facade(5+263*(i+1)/floors-.18)+.08,'glass course '+i);
  const wg=inspect(grand.site,detail,'Wilshire Grand Center');
  assert.ok(wg.lights((y,r,g,b)=>y>=270&&y<298&&b>.35&&b>r&&b>g)>24,'blue sail');
  assert.ok(wg.lights((y,r,g,b)=>y>=240&&y<=268&&b>.65&&r>.2&&g<.2)>6,'violet uprights');
  assert.ok(wg.lights((y,r,g,b)=>y>330&&r>.8&&g<.1&&b<.1)>=6,'mast beacon');
  checkGrade(grand.site,detail);
  grand.dispose();
}
console.log('PASS Los Angeles setbacks, helipad, sail, spire, lights and late terrain');
