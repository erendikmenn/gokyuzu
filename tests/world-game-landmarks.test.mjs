import assert from 'node:assert/strict';
import { Group } from 'three';
import { gameLandmarks } from '../src/maps/world/game-landmarks.js';
import { PAINTED } from '../src/world-sf/cloud-ground.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

const group = new Group(), angle = .42, c = Math.cos(angle), s = Math.sin(angle);
const utm = { fwd(lon,lat) {
  const x=lon*85000, n=lat*111000;
  return [c*x-s*n,s*x+c*n];
} };
let elevation=4;
const layer=gameLandmarks(group,utm,0,()=>elevation);
const sites=landmarkSites.map(site=>{
  const [x,n]=utm.fwd(site.lon,site.lat);
  return {...site,x,z:-n};
});
for(const id of ['galata-tower','galata-bridge','suleymaniye','ayasofya','bosphorus','golden-gate','transamerica'])
  assert.ok(!sites.some(p=>p.id===id),id+' belongs to its original package');
assert.equal(group.children.length,0);
assert.equal(new Set(sites.map(p=>p.id)).size,sites.length);
for(const p of sites) {
  // Bounds beside the origin: the gallery round Wat Phra Kaew belongs to the city.
  const shift=Math.abs(p.bounds?.[2]||0)>p.bounds?.[1]?p.bounds[2]:0,turn=p.bearing*Math.PI/180-angle;
  assert.ok(layer.excludes(p.x-shift*Math.sin(turn),p.z+shift*Math.cos(turn)),p.id+' before loading');
  layer.update(p);
  const mesh=group.getObjectByName('world-landmark-'+p.id);
  assert.ok(mesh,p.id);
  assert.equal(mesh.material.name,PAINTED,'known to the clouds');
  assert.equal(mesh.position.y,elevation);
  assert.ok(Math.abs(mesh.rotation.y-angle)<1e-7);
  const g=mesh.geometry;
  assert.ok(g.index.count/3<12000,p.id+' triangle budget');
  assert.equal(g.attributes.color.count,g.attributes.position.count);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  g.computeBoundingBox();
  if(p.id==='eiffel') assert.equal(g.boundingBox.max.y,330);
  if(p.id==='liberty') assert.equal(g.boundingBox.max.y,93);
  if(p.id==='sydney-harbour') {
    assert.equal(p.span,503);
    for(const [lon,lat] of [[151.211888,-33.849940],[151.212285,-33.850114],
      [151.209458,-33.854636],[151.209067,-33.854462]]) {
      const [x,north]=utm.fwd(lon,lat);
      // The synthetic test projection uses 85 km per degree at all latitudes.
      assert.ok(layer.excludes(x,-north),'Sydney masonry pylons');
    }
  }
  if(p.id==='sydney-opera') {
    assert.ok(Math.abs(g.boundingBox.max.y-67)<.3);
    for(const [lon,lat] of [[151.214672,-33.857625],[151.215000,-33.856413],
      [151.215684,-33.856607],[151.215684,-33.857121]]) {
      const [x,north]=utm.fwd(lon,lat);
      assert.ok(layer.excludes(x,-north),'opera roof and clipped podium footprints');
    }
    assert.ok(!layer.excludes(p.x+80*c,p.z-80*s),'preserve adjacent shore');
  }
  if(p.original) {
    assert.ok(Math.abs(g.boundingBox.max.y+p.sinkM-p.top)<.001,p.id+' surviving summit');
    for(const [east,south] of p.queens||[]) {
      assert.ok(layer.excludes(p.x+c*east+s*south,p.z-s*east+c*south),'satellite pyramid exclusion');
    }
  }
  if(p.span) {
    const az=p.bearing*Math.PI/180-angle;
    const d=Math.min(500,p.span*.48);
    assert.ok(layer.excludes(p.x+d*Math.sin(az),p.z-d*Math.cos(az)));
    assert.ok(!layer.excludes(p.x+75*Math.cos(az),p.z+75*Math.sin(az)));
  }
}
const paris=sites.find(p=>p.id==='eiffel');
layer.update(paris);
assert.equal(group.children.length,1);
const eiffel=group.children[0];
let released=0;
eiffel.geometry.addEventListener('dispose',()=>released++);
elevation=33;
layer.update(paris);
assert.equal(eiffel.position.y,33);
assert.equal(group.children.length,2);
elevation=NaN;
layer.update(paris);
assert.equal(eiffel.position.y,33);
layer.update({x:0,z:0});
assert.equal(group.children.length,0);
assert.equal(released,1);
layer.update(paris);
layer.dispose();
layer.update(paris);
assert.equal(group.children.length,0);
assert.ok(!layer.excludes(paris.x,paris.z));

// Warm structural lighting stays on its own vertex colours at night.
const atNight=gameLandmarks(group,utm,1,()=>0);
atNight.update(paris);
const nightMesh=group.children[0];
assert.ok(nightMesh.geometry.attributes.color.array.includes(255));
assert.notDeepEqual(nightMesh.geometry.attributes.color.array,eiffel.geometry.attributes.color.array);
let releasedMaterial=0;
nightMesh.material.addEventListener('dispose',()=>releasedMaterial++);
atNight.dispose();
assert.equal(releasedMaterial,1);
console.log('PASS '+sites.length+' world landmarks, bearings, exclusions, deferred DEM, night and resource release');
