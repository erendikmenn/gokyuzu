import assert from 'node:assert/strict';
import { close, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  const tt=measure('tokyo-tower',detail);
  close(tt.site.lon,139.745444,.000002);
  close(tt.site.lat,35.65859,.000002);
  close(tt.site.bearing,33.55);
  close(tt.max.y,333);
  close(tt.roof(0,0),333);
  for(const x of [-40.91,40.91])for(const z of [-40.91,40.91]) {
    close(tt.hit([x,-15,z],[0,1,0]).y,7,.02,'four leg plinths');
  }
  const facade=(x,y)=>tt.hit([x,y,70],[0,0,-1])?.z;
  close(facade(22,10),30.06,.25,'FootTown eastern return');
  close(facade(-22,10),23.51,.25,'FootTown west');
  assert.equal(facade(8,60),undefined,'through truss');
  close(facade(0,124),14.93,.2,'main deck above grade');
  close(facade(0,224),7.12,.2,'top deck above grade');
  close(tt.roof(4,0),251,.01,'upper transmitter');
  tt.dispose();

  const ts=measure('tokyo-skytree',detail);
  close(ts.site.lon,139.810716,.000002);
  close(ts.site.lat,35.710046,.000002);
  close(ts.site.bearing,353.1);
  close(ts.max.y,634);
  close(ts.roof(0,0),634);
  const r=68/Math.sqrt(3);
  for(const [x,z] of [[0,-r],[34,r/2],[-34,r/2]]) {
    const base=p=>Math.abs(p.y+11)<.001 && Math.abs(Math.hypot(p.x-x,p.z-z)-2.31)<.001;
    assert.equal(ts.count(base),12,'three hexagonal footings on a 68 m equilateral triangle');
  }
  for(let i=0;i<6;i++) {
    const a=Math.PI*i/3;
    assert.ok(ts.count(p=>Math.abs(p.y-315)<.1&&Math.hypot(p.x-16*Math.sin(a),p.z-16*Math.cos(a))<1.3),
      '32 m circular transition');
  }
  const front=y=>ts.hit([0,y,60],[0,0,-1]).z;
  close(front(345),24.6,.4,'Tembo deck');
  close(front(375),13.68,1,'narrow waist');
  close(front(446),detail?17.29:15.6,.3,'Galleria outer edge');
  close(ts.roof(11,2),454.24);
  assert.equal(ts.roof(-64.7,-9),undefined,'Solamachi anchor');
  if(detail)for(let i=0;i<=40;i++) {
    const y=444.55+6.65*i/40;
    assert.ok(ts.count(p=>Math.abs(p.y-y)<.001&&Math.abs(Math.hypot(p.x,p.z)-17.29)<.01),
      'spiral ramp '+i);
  }
  ts.dispose();

  const zo=measure('zojo-ji',detail);
  close(zo.site.lon,139.7482941,.000002);
  close(zo.site.lat,35.6574275,.000002);
  close(zo.site.bearing,276.4);
  close(zo.max.y,23,.1,'Daiden ridge ornaments');
  close(zo.max.x-zo.min.x,51.7,.3,'eaves');
  assert.ok(zo.roof(-25,17.9)>zo.roof(0,18.22)+1.1,'lifted corners');
  assert.ok(zo.roof(0,23)>zo.roof(0,26.76),'approach steps');
  assert.equal(zo.roof(-30.5,13),undefined,'neighbouring kiosk');
  assert.equal(zo.roof(0,85),undefined,'courtyard');
  const gate=zo.points.filter(v=>v.z>100);
  close(Math.max(...gate.map(p=>p.y)),21,.02,'Sangedatsumon');
  for(const i of [-2,-1,0,1,2]) {
    const p=zo.hit([-1.1+3.9*i,2,180],[0,0,-1]);
    assert.equal((p?.z??0)>100,Math.abs(i)===2,'three openings between closed bays');
  }
  zo.dispose();
}
console.log('PASS Tokyo Tower footings, Skytree transformation and ramp, Daiden and Sangedatsumon');
