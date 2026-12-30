import assert from 'node:assert/strict';
import { close, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  const c=measure('izmir-clock',detail);
  close(c.site.bearing,329.05);
  close(c.max.y,25);
  close(c.max.x-c.min.x,12.84);
  close(c.roof(0,6.33),.25);
  close(c.roof(0,5.9),.5);
  close(c.roof(0,0),25);
  for(const s of [-1,1]) {
    close(c.roof(4.08*s,0),6.30,.01,'fountain');
    close(c.roof(0,4.08*s),6.30,.01,'fountain');
    for(const t of [-1,1]) {
      const p=c.hit([s*5,17.96,t*5],[-s,0,-t]);
      close(Math.hypot(p.x,p.z),1.512,.01,'clock hands');
      for(const y of [17.96-.375,17.96+.375])
        assert.ok(c.count(p=>p.x*s>0&&p.z*t>0&&Math.abs(p.y-y)<.001)>=3,'75 cm dial');
    }
  }
  assert.equal(c.roof(4.45,4.45),undefined,'cross-shaped footprint');
  c.dispose();

  const mosque=measure('konak-yali',detail);
  close(mosque.site.bearing,138);
  close(mosque.roof(-4.14,3.99),21.19,.01,'minaret finial');
  close(mosque.roof(0,0),10.16);
  for(let i=0;i<8;i++) {
    const a=Math.PI*i/4,s=Math.sin(a),c=Math.cos(a);
    // The raised entrance and the minaret stand on the north side.
    if(i!==0&&i!==7) {
      const q=mosque.hit([s*10+c*1.56,4.21,c*10-s*1.56],[-s,0,-c]);
      close((q.x*s+q.z*c)*2*Math.tan(Math.PI/8),3.99,.075,'wall length');
    }
  }
  assert.ok(mosque.count(p=>Math.abs(p.y-8.92)<.001)>=12,'dome crest');
  assert.equal(mosque.roof(4.64,-4.64),undefined);
  mosque.dispose();

  const pier=measure('konak-pier',detail);
  close(pier.site.bearing,307.85);
  close(pier.roof(0,-49),18.48);
  close(pier.roof(-21.7,53.64),11.42,.01,'covered walk');
  for(let i=-1;i<=1;i++)close(pier.roof(-51.81+i*16.37,54),14.13,.01,'glazed lantern');
  for(const s of [-1,1]) {
    close(pier.roof(-.14+s*7.92,0),12.161,.01,'parallel roofs');
    close(pier.roof(-.59+s*7.56,-73),10.851);
  }
  assert.equal(pier.roof(-53,-18),undefined,'open bay');
  assert.ok(pier.max.z<106,'quayside service road');
  pier.dispose();

  const h=measure('izmir-hilton',detail);
  close(h.max.y,142);
  close(h.roof(0,-1),142);
  close(h.site.bearing,39);
  for(const [x,z] of [[13.91,-19.47],[-14,-17.86]])
    assert.equal(h.roof(x,z),undefined,'19 m neighbour behind the hotel');
  close(h.hit([0,10,-32],[0,0,1]).z,-18.22,.04,'shared wall clearance');
  assert.ok(h.count(p=>Math.abs(p.y-37.34)<.001)>20,'lower transition');
  const north=x=>h.hit([x,65,30],[0,0,-1]).z;
  assert.ok(Math.abs(north(0)-north(1.87))>.19,'folded curtain');
  if(detail)for(let i=0;i<20;i++)
    assert.ok(h.count(p=>Math.abs(p.y-37.34-4.12*(i+.51))<.001)>200,'20 rows');
  h.dispose();

  const f=measure('folkart',detail);
  close(f.site.bearing,334.2);
  close(f.max.y,200);
  for(const [x,z,r] of [[0,0,28.39],[-3.5,110.9,28.24]]) {
    for(const s of [-1,1])close(f.roof(x-.72,z+s*(r-.41)),200,.01,'roof fin');
    close(f.roof(x,z),188.17);
    close(f.roof(x-50,z),25.35,.01,'parking deck');
    const side=y=>f.hit([x-84,y,z+.3],[1,0,0]).x-x;
    close(side(147),-13.6);
    assert.ok(side(78)<side(38)-4.5&&side(78)<side(147)-4.9,'convex western glass');
  }
  for(const x of [-59,-14,0,22])for(const z of [29,55,82])
    assert.equal(f.roof(x,z),undefined,'space between towers');
  f.dispose();
}
console.log('PASS İzmir fountains, clock faces, tiled mosque, pier, former Hilton and Folkart twins');
