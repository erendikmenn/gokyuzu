import assert from 'node:assert/strict';
import { close, facing, lifted, measure } from './world-landmark-measure.mjs';

const top=(m,x,z,r)=>Math.max(...m.points.filter(p=>Math.hypot(p.x-x,p.z-z)<r).map(p=>p.y));
for(const detail of [false,true]) {
  // Stylobate 30.88 x 69.50 m, columns 10.43 m, entablature 3.29 m.
  const p=measure('parthenon',detail,false), floor=2;
  close(p.site.lon,23.7266177,.000002);
  close(p.site.lat,37.9715039,.000002);
  close(p.site.bearing,257,.01,'west front to the Propylaia');
  // The relief around the platform, in metres above its centre: the rock
  // rises 7.2 m to the north and falls 11.6 m to the south.
  assert.ok(floor-p.site.sinkM>7.2,'no column stands in the ground');
  assert.ok(p.min.y-p.site.sinkM<-13,'the crag reaches down to the southern slope');
  close(p.roof(-13,3),floor,.01,'stylobate');
  // The crag begins under the steps, so only the points above it count.
  const step=p.points.filter(q=>q.y>.41&&q.y<floor), span=k=>Math.max(...step.map(q=>q[k]))-Math.min(...step.map(q=>q[k]));
  close(span('x'),33.7,.3,'lowest step across');
  close(span('z'),72.3,.3,'lowest step along');
  close(p.roof(14.4,2),floor+10.43+3.29,.02,'north entablature');
  close(p.max.y,20,.2,'western gable');
  assert.ok(p.roof(0,34.2)<16,'the middle of the eastern gable is lost');
  assert.ok(p.roof(12,34.2)>16,'its corner stands');
  // The south flank is open in the middle, over broken columns.
  assert.ok(p.roof(-14.42,2.15)<=floor+.01,'gap of 1687');
  for(const k of [0,1,2,3])assert.ok(p.roof(-14.42,4.291*k)<floor+9.1,'broken column');
  close(p.roof(-14.42,-10),floor+13.72,.02,'south west entablature');
  // Eight columns by seventeen: a ray at half height meets each of them.
  for(const x of [2.15,6.44,10.74])for(const s of [-1,1])
    assert.ok(p.hit([s*x,7,-90],[0,0,1]).z<-32.7,'western column');
  assert.ok(p.hit([0,7,-90],[0,0,1])===undefined||p.hit([0,7,-90],[0,0,1]).z>-27,'open middle bay');
  for(let k=-8;k<=8;k++)assert.ok(p.hit([60,7,k===8?33.72:k===-8?-33.72:4.291*k],[-1,0,0]).x>13.4,'northern column');
  assert.ok(p.roof(0,5)<3,'no roof over the great chamber');
  facing(p,'parthenon');
  lifted('parthenon',detail,5.5);lifted('propylaia',detail,6);lifted('erechtheion',detail,2.5);
  p.dispose();

  const e=measure('erechtheion',detail,false);
  close(e.site.bearing,355.4);
  close(e.roof(10.6,2),1.1+6.6+1.5,.02,'eastern porch');
  assert.ok(e.roof(0,2)<1.2,'open to the sky');
  for(const [x,z] of [[-11.1,11.5],[-9.6,11.5],[-8,11.5],[-6.5,11.5],[-11.1,9.3],[-6.5,9.3]])
    assert.ok(e.count(q=>Math.hypot(q.x-x,q.z-z)<.45&&q.y>2.8&&q.y<5.3)>6,'maiden');
  assert.ok(e.hit([-8.8,4,40],[0,0,-1]).z<8,'air between the maidens');
  close(e.roof(-9.2,-7.4),7.2,.02,'the northern porch stands lower than the walls');
  assert.ok(e.roof(-14.3,-10.4)>6,'and passes the western one');
  facing(e,'erechtheion');
  e.dispose();

  const g=measure('propylaia',detail,false);
  close(g.site.bearing,347);
  close(top(g,-8.4,7+2.72,1.7),1.4+8.81,.5,'western columns');
  assert.ok(g.hit([-60,5,7],[1,0,0])===undefined,'the middle gate is open right through');
  assert.ok(g.hit([-60,5,13.35],[1,0,0]).x<-7,'column in front of the side gate');
  close(g.roof(-26.2,22.6),6.7,.01,'temple of Athena Nike');
  // Its long axis runs down to the south east, as surveyed.
  close(g.roof(-22.5,23.95),6.7,.01,'eastern porch of Athena Nike');
  assert.ok(!(g.roof(-22.5,20.7)>6),'not turned the other way');
  close(g.roof(-23.8,-5.4),8.6,.01,'pedestal of Agrippa');
  facing(g,'propylaia');
  g.dispose();

  const h=measure('hephaisteion',detail);
  close(h.site.bearing,280);
  close(h.max.x-h.min.x,15.11,.05,'steps across');
  close(h.max.z-h.min.z,33.18,.05,'steps along');
  close(h.roof(0,0),1.1+5.71+2.02+1.95,.02,'ridge of the standing roof');
  for(let k=-5;k<=5;k++)assert.ok(h.hit([40,4,2.583*k],[-1,0,0]).x>5.7,'flank column');
  assert.ok(h.hit([40,4,1.29],[-1,0,0]).x<4,'gap between columns');
  facing(h,'hephaisteion');
  h.dispose();
}
console.log('PASS landmarks of Athens: orders, ruins and steps');
