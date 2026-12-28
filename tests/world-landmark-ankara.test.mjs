import assert from 'node:assert/strict';
import { Group } from 'three';
import { close, measure } from './world-landmark-measure.mjs';
import { gameLandmarks } from '../src/maps/world/game-landmarks.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

for(const detail of [false,true]) {
  const a=measure('anitkabir',detail);
  close(a.site.lon,32.8380141,.000002);
  close(a.site.lat,39.9256365,.000002);
  close(a.site.bearing,52.15);
  const floor=a.roof(9,41.37);
  close(floor,9.48);
  close(a.roof(0,0)-floor,17,.18,'height over terrace');
  close(a.hit([0,15,25],[0,1,0]).y-floor,14.4,.01,'lintel');
  for(const s of [-1,1]) {
    const end=x=>a.hit([x,15,39*s],[0,0,-s]);
    const side=z=>a.hit([34*s,15,z],[-s,0,0]);
    for(let i=0;i<8;i++)close(end((i-3.5)*4.884).z,s*31,.02,'front/back pier');
    for(let i=0;i<14;i++)close(side((i-6.5)*3.746).x,s*25.46,.02,'lateral pier');
    for(let j=-3;j<=3;j++)assert.ok(Math.abs(end(j*4.884).z)<26,'open colonnade');
    for(let j=-6;j<=6;j++)assert.ok(Math.abs(side(j*3.746)?.x??0)<21,'open lateral bay');
    for(const z of [49.87,94,135.35,181.33])assert.ok(a.roof(48.19*s,z)>13,'pavilion');
    assert.ok(a.roof(-307.73,117.24+19.95*s)>13,'Road of Lions entrance');
    if(detail)for(let j=0;j<6;j++)for(const t of [-1,1])
      assert.ok(a.roof(-81.4-37.97*j+t*2.5,117.25+7.54*s)>4.68,'paired lions');
  }
  if(detail) {
    for(let j=0;j<42;j++)close(a.roof(9,65.11-(j+.5)*24.13/42),2.34+.17*(j+1),.01,'stair '+j);
    assert.equal(a.count(p=>Math.abs(p.y-2.387)<.001),373*4,'courtyard inlays');
  }
  close(a.roof(-140,117.25),2.85);
  close(a.roof(45.1,115)-2.85,33.53,.01,'flagpole');
  assert.equal(a.roof(-90,65),undefined,'park outside the promenade');
  a.dispose();

  const t=measure('atakule',detail);
  close(t.site.lon,32.8561377,.000002);
  close(t.site.lat,39.8861358,.000002);
  close(t.max.y,125);
  close(t.roof(0,0),125,.01,'mast');
  close(t.roof(0,16),20.48,.01,'podium');
  assert.equal(t.roof(39,36.6),undefined,'neighbour across the avenue');
  const radius=y=>-t.hit([-26,y,0],[1,0,0]).x;
  assert.ok(radius(63)<5.1);
  close(radius(101),6.86,.14,'cafe');
  close(radius(103.55),9.07,.13,'balcony');
  close(radius(108.92),11.45,.02,'restaurant soffit');
  assert.ok(radius(113)>radius(119)+1,'rounded crown');
  for(const y of [99.8,103.8,111.8,118.2])
    assert.ok(t.count(p=>Math.abs(p.y-y)<.001)>=24,'deck section '+y);
  if(detail)assert.ok(t.roof(-28,4)>26,'skylight');
  t.dispose();

  const k=measure('kocatepe',detail);
  close(k.site.lon,32.860778,.000002);
  close(k.site.lat,39.91655,.000002);
  close(k.site.bearing,159.55);
  const deck=4.18;
  close(k.max.y-deck,88);
  for(const [x,z] of [[-28.7,-23.2],[32.9,-22.1],[-30.5,28.2],[32.7,30.3]]) {
    close(k.roof(x,z),deck+88);
    for(const [i,y] of [39.1,50.7,62.3].entries())
      assert.ok(k.count(p=>Math.abs(p.y-deck-y)<.001&&Math.abs(Math.hypot(p.x-x,p.z-z)-2.71+i*.09)<.001)>=6,
        'three balconies');
  }
  assert.ok(k.count(p=>Math.abs(p.y-deck-48.5)<.001&&Math.hypot(p.x,p.z)<.001)>=12,'dome height');
  assert.ok(k.count(p=>Math.abs(p.y-deck-38.88)<.001&&Math.abs(Math.hypot(p.x,p.z)-12.75)<.001)>=12,
    '25.5 m dome');
  for(let j=0;j<4;j++) {
    const a=j*Math.PI/2,x=Math.sin(a)*12.99,z=Math.cos(a)*12.99;
    const cap=(x,z,y)=>k.count(p=>Math.hypot(p.x-x,p.z-z,p.y-deck-y)<.001);
    assert.ok(cap(x,z,36.77)>=6,'four half domes');
    for(let i=-1;i<=1;i++) {
      const b=a+i*Math.PI/3;
      assert.ok(cap(x+11.65*Math.sin(b),z+11.65*Math.cos(b),26.74)>=4,'12 exedras');
    }
  }
  close(k.roof(0,50),deck,.07,'courtyard');
  assert.ok(k.hit([0,6,85],[0,0,-1]).z<31,'clear access through central arcade');
  assert.equal(k.roof(0,-31.4),undefined,'southern annex');
  const group=new Group(),grid=freeGrid(k.site);
  const layer=gameLandmarks(group,grid,0,(x,z)=>.11*x-.09*z);
  const a0=k.site.bearing*Math.PI/180;
  const x=36.4*Math.cos(a0)-24.1*Math.sin(a0),z=36.4*Math.sin(a0)+24.1*Math.cos(a0);
  assert.ok(!layer.excludes(x,z),'OSM podium kept');
  layer.update({x:0,z:0});
  const g=group.children[0].geometry;
  g.computeBoundingBox();
  close(g.boundingBox.max.y,k.max.y+.11*x-.09*z,.001,'seated on podium sample');
  layer.dispose();
  k.dispose();
}
console.log('PASS Ankara colonnades, courtyard, Atakule floors, Kocatepe domes and podium alignment');
