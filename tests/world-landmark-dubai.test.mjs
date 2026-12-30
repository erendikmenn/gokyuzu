import assert from 'node:assert/strict';
import { close, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  const bk=measure('burj-khalifa',detail);
  close(bk.site.lat,25.197209,.000002);
  close(bk.site.lon,55.2741614,.000002);
  close(bk.site.bearing,6.8,.05);
  close(bk.max.y,828);
  close(bk.roof(-.76,-1.15),828,.01,'beacon');
  for(const h of [545,560,580,605,625,645,660,680,700,710,720,740,760])
    assert.ok(bk.count(p=>Math.abs(p.y-h)<.01)>4,'asymmetric crown level '+h);
  const heights=[[520,360,235,130,35],[460,315,200,105,35],[405,270,160,70,35]];
  for(let i=0;i<3;i++) {
    const a=i*2*Math.PI/3;
    const at=r=>bk.roof(r*Math.sin(a),r*Math.cos(a));
    for(const [j,r] of [23,31,39,49,58].entries())close(at(r),heights[i][j],.1,'Y setback');
    close(at(75),15,.15,'podium');
    assert.equal(bk.roof(Math.sin(a+Math.PI/3)*51,Math.cos(a+Math.PI/3)*51),undefined,'between wings');
  }
  assert.equal(bk.roof(0,92),undefined,'adjacent service building');
  bk.dispose();

  const ba=measure('burj-al-arab',detail);
  close(ba.site.lat,25.1413242,.000002);
  close(ba.site.lon,55.185316,.000002);
  close(ba.site.bearing,306.9,.05);
  close(ba.max.y,321);
  close(ba.roof(0,-56.94),321,.01,'sea-side mast');
  close(ba.roof(0,-79.3),205.57,.02,'restaurant cantilever');
  close(ba.roof(2.13,28.19),212,.1,'helipad');
  assert.ok(ba.count(p=>p.y>210&&Math.abs(Math.hypot(p.x-2.13,p.z-28.19)-13.5)<.01)>20,'27 m deck');
  assert.ok(ba.hit([0,254,50],[0,0,-1]).z<-50,'open above the atrium');
  const fabric=(x,y)=>ba.hit([x,y,90],[0,0,-1]).z;
  assert.ok(fabric(0,81)>fabric(24,81)+3,'bowed fabric');
  assert.ok(fabric(0,81)>fabric(0,178)+14,'swept-back upper facade');
  assert.equal(ba.roof(49,22),undefined,'kiosk outside the exposed truss');
  ba.dispose();

  const frame=measure('dubai-frame',detail);
  close(frame.site.lat,25.235456,.000002);
  close(frame.site.lon,55.3003666,.000002);
  close(frame.site.bearing,21.55,.05);
  close(frame.max.x-frame.min.x,93,.5,'overall span including trim');
  close(frame.max.y,150);
  close(frame.hit([0,50,0],[0,-1,0]).y,10,.02,'ground floor');
  close(frame.hit([0,50,0],[0,1,0]).y,140,.1,'glass soffit');
  for(const x of [-35,0,35])assert.equal(frame.hit([x,80,20],[0,0,-1]),undefined,'open view');
  for(const s of [-1,1])close(frame.hit([0,70,0],[s,0,0]).x,36.94*s,.1,'inside pier face');
  if(detail)for(const s of [-1,1])for(let i=0;i<25;i++) {
    const x=s*41.72+(i%2?-1:1)*.721, y=10+5.2*(i+.5);
    assert.ok(frame.count(p=>p.z>7.68&&Math.abs(Math.hypot(p.x-x,p.y-y)-2.725)<.01)>=12,'front ring '+i);
  }
  frame.dispose();
}
console.log('PASS Dubai spiral setbacks and mast, sail curvature and helipad, Frame dimensions and soffit');
