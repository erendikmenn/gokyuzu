import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { movingChart } from '../src/maps/world/game-chart.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close } from './world-landmark-measure.mjs';

function checkGeometry(site,detail) {
  const g=landmarkGeometry(site,0,detail), dark=landmarkGeometry(site,1,detail);
  const pos=g.attributes.position, col=g.attributes.color;
  const label=site.id+(detail?' near':' far');
  assert.equal(g.groups.length,0,label+' single draw');
  assert.ok(g.index.array instanceof Uint16Array && g.index.count%3===0,label);
  // Building another asset cannot overwrite the first. No triangle-budget
  // scratch buffer should remain attached to a completed mesh.
  for(const attr of [g.index,pos,col])
    assert.equal(attr.array.buffer.byteLength,attr.array.byteLength,label+' compact buffer');
  assert.notEqual(pos.array.buffer,dark.attributes.position.array.buffer,label+' position ownership');
  assert.notEqual(g.index.array.buffer,dark.index.array.buffer,label+' index ownership');
  assert.ok(g.index.array.every(v=>v<pos.count),label+' indices');
  assert.ok(pos.array.every(Number.isFinite),label+' positions');
  assert.equal(col.count,pos.count);
  assert.ok(col.normalized && col.array instanceof Uint8Array,label);
  assert.deepEqual(pos.array,dark.attributes.position.array,label+' lighting must not move geometry');
  assert.notDeepEqual(col.array,dark.attributes.color.array,label+' night contrast');
  // The sea stacks of Capri carry no lamps, and nobody lights the Hollywood Sign.
  assert.equal(dark.attributes.color.array.some(v=>v>70),site.id!=='faraglioni'&&!label.startsWith('hollywood-sign'),label+' lights');
  const a=new Vector3(),b=new Vector3(),c=new Vector3(), seen=new Set();
  const key=Array.from({length:pos.count},(_,i)=>a.fromBufferAttribute(pos,i).toArray()
    .map(x=>Math.round(x*1e4)).join(','));
  for(let i=0;i<g.index.count;i+=3) {
    const u=g.index.getX(i),v=g.index.getX(i+1),w=g.index.getX(i+2);
    a.fromBufferAttribute(pos,u);
    b.fromBufferAttribute(pos,v).sub(a);
    c.fromBufferAttribute(pos,w).sub(a);
    assert.ok(b.cross(c).lengthSq()>1e-12,label+' collapsed triangle '+i/3);
    const signature=[key[u],key[v],key[w]].sort().join('|');
    assert.ok(!seen.has(signature),label+' duplicate triangle '+i/3+' '+signature);
    seen.add(signature);
  }
  const count=g.index.count/3;
  assert.ok(count<(detail?12000:2400),label+' triangle budget '+count);
  g.dispose();dark.dispose();
  return count;
}

// A flight links the shared program once, before the first mesh appears.
{
  const site=landmarkSites.find(s=>s.id==='colosseum'),group=new Group(),linked=[];
  const ctx={playable:true,renderer:{isWebGLRenderer:true},precompile:async mesh=>{linked.push(mesh);}};
  const layer=gameLandmarks(group,freeGrid(site),0,()=>0,ctx);
  layer.update({x:-45000,z:0,altitudeM:900});
  assert.equal(linked.length,0);
  for(const x of [-29000,-26000,-15000,0])layer.update({x,z:0,altitudeM:900});
  assert.equal(linked.length,1);
  assert.ok(group.children.length&&group.children.every(m=>m.material===linked[0].material));
  layer.dispose();
  // A start with no landmark within 18 km: nothing to link behind the loading screen, then once.
  ctx.playable=false;linked.length=0;
  const away=new Group(),start=gameLandmarks(away,freeGrid(site),0,()=>0,ctx),none=away.children.length;
  for(let i=0;i<3;i++)start.update({x:-24000,z:0,altitudeM:5});
  assert.equal(linked.length,0);assert.equal(away.children.length,none,'nothing near enough to build');
  ctx.playable=true;
  for(let i=0;i<3;i++)start.update({x:-24000,z:0,altitudeM:5});
  assert.equal(linked.length,1);
  start.dispose();
}

const surveys=landmarkSites.filter(s=>s.detailM);
assert.ok(surveys.length>=2);
for(const site of surveys) {
  const near=checkGeometry(site,true), far=checkGeometry(site,false);
  assert.ok(far<near*.45,site.id+' reduced silhouette');
  const group=new Group(),utm=freeGrid(site);
  const page=movingChart(utm)({x:0,z:0});
  const label=page.labels.find(p=>p.k==='lm' && Math.hypot(p.x,p.z)<.1);
  assert.ok(label?.t?.length,site.id+' chart name');
  let level=26;
  const layer=gameLandmarks(group,utm,0,()=>level);
  assert.equal(group.children.length,0);
  // Bounds beside the origin leave it to the city: the gallery round Wat Phra Kaew.
  const middle=Math.abs(site.bounds[2]||0)<=site.bounds[1];
  assert.ok(layer.excludes(0,middle?0:site.bounds[2]),site.id+' excludes its own ground');
  const tick=(x,altitudeM=level+25)=>{
    const point={x,z:0,altitudeM};
    // Nearest first, at most one new mesh or one LOD swap per frame.
    for(let i=0;i<=landmarkSites.length;i++){
      const prev=new Set(group.children.map(m=>m.geometry));
      layer.update(point);
      assert.ok(group.children.filter(m=>!prev.has(m.geometry)).length<=1);
    }
    return group.getObjectByName('world-landmark-'+site.id);
  };
  assert.ok(!tick(18100));
  const mesh=tick(16500);
  assert.ok(mesh && mesh.material.vertexColors && !mesh.material.map && !mesh.children.length);
  assert.equal(mesh.geometry.index.count,3*far);
  const limit=site.detailM;
  const original=mesh.geometry;
  let released=0;
  original.addEventListener('dispose',()=>released++);
  tick(.91*limit);
  assert.equal(released,1,site.id+' far disposed');
  const full=mesh.geometry;
  assert.equal(full.index.count,3*near);
  full.addEventListener('dispose',()=>released++);
  level=127;
  assert.equal(tick(1.18*limit),mesh);
  assert.equal(mesh.position.y,level);
  assert.equal(mesh.geometry,full,'outbound hysteresis');
  tick(0,level+1.32*limit);
  assert.equal(mesh.geometry.index.count,3*far,'altitude');
  assert.equal(released,2);
  tick(1.1*limit);
  assert.equal(mesh.geometry.index.count,3*far,'inbound hysteresis');
  tick(0);
  assert.equal(mesh.geometry.index.count,3*near);
  tick(20700);
  assert.ok(!mesh.visible && mesh.parent===group);
  assert.equal(tick(24400),undefined);
  assert.ok(layer.excludes(0,middle?0:site.bounds[2]));
  layer.dispose();
  assert.ok(!layer.excludes(0,0) && !group.children.length);
  console.log('PASS',site.id,near,'near /',far,'far, day, night, chart and streaming');
}

// Ground arrives after the first frame. Test independent satellite seats
// and the four glazing planes across grid convergence without extra draws.
const louvre=surveys.find(s=>s.id==='louvre-pyramid');
const group=new Group(), angle=.71, c=Math.cos(angle),s=Math.sin(angle);
const grid=freeGrid(louvre);
const utm={fwd(lon,lat){const [x,n]=grid.fwd(lon,lat);return [c*x-s*n,s*x+c*n];}};
let slope=0,samples=0;
const h=(x,z)=>50+slope*(.13*x-.056*z);
const sample=(x,z)=>{ if(Math.hypot(x,z)<65)samples++; return h(x,z); };
const layer=gameLandmarks(group,utm,0,sample);
layer.update({x:0,z:0});
const mesh=group.children[0],g=mesh.geometry, pos=g.attributes.position;
const original=pos.array.slice();
const initialSamples=samples;
for(const value of [1,-1,0]) {
  slope=value;
  for(let i=0;i<=60;i++)layer.update({x:0,z:0});
  assert.equal(mesh.geometry,g);
  const peaks=new Set(),corners=new Set();
  let glazing=0;
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i);
    const y=original[3*i+1],r=Math.hypot(x,z);
    if(r<.001)close(pos.getY(i),21.65,.001,'fixed central apex');
    if(r<26&&y>=.34) {
      close(pos.getY(i),y+h(c*x+s*z,-s*x+c*z)-50,.001,'planar glass on sloping terrain');
      if(Math.abs(r-17.5*Math.SQRT2)<.001)corners.add(x+','+z);
      glazing++;
    }
    if(Math.hypot(x,z)<42||Math.abs(original[3*i+1]-5)>.001)continue;
    peaks.add(x+','+z);
    close(pos.getY(i),5+h(c*x+s*z,-s*x+c*z)-50,.001,'rigid satellite on DEM');
  }
  assert.equal(peaks.size,3);
  assert.equal(corners.size,4);
  assert.ok(glazing>2000);
}
assert.ok(initialSamples<=49,'shared basin corners sampled once');
layer.dispose();
console.log('PASS single-draw satellite foundations and planar Louvre glazing with late sloping DEM');
