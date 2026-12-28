import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Group, ShaderLib } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldAirfieldPlan } from '../src/maps/world/world-airfield-plans.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { coverPlan } from '../src/maps/world/cover.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { sample } from './world-airfield-fixtures.mjs';
import { budget, release, resources } from './world-airfield-resources.mjs';

// A nearby field can be evicted while the departure and arrival are
// still being drawn. Share only immutable stone samples, never a handle
// that disappears during another scene's disposal traversal.
function mounted(id,streamed) {
  const f=sample(id),utm=freeGrid(f),{field,airport}=airportRecord(f,utm);
  const group=new Group(),site=gameAirfield(group,{...field,streamed},[airport],utm,1);
  const map=group.getObjectByName('runway-markings').material.roughnessMap;
  let n=0;
  map.addEventListener('dispose',()=>n++);
  return {map,group,site,disposed:()=>n};
}
const nearby=mounted('EGLL',true), departure=mounted('SBGR',false);
const samples=departure.map.image.data;
assert.notEqual(nearby.map,departure.map);
assert.ok(samples===nearby.map.image.data && samples.byteLength===32768,'one shared two-channel grain source');
release(nearby.site,nearby.group);
assert.equal(nearby.disposed(),1);
assert.equal(departure.disposed(),0);
assert.equal(departure.map.image.data,samples);
release(departure.site,departure.group);
assert.equal(departure.disposed(),1);
console.log('PASS shared runway aggregate with independent eviction and departure lifetime');

const fields=['KJFK','SBGR','EGLL','LFPG','OMDB','YSSY','LFPO','RJTT'];
{
  const stored=readFileSync(new URL('../src/maps/world/world-airfield-plans.js',import.meta.url));
  const original=fields.map(worldAirfieldPlan);
  const size=data=>gzipSync(data,{level:9}).length;
  const bytes=size(stored), raw=size(JSON.stringify(original));
  assert.ok(bytes<.8*raw,'resident download relative to absolute-coordinate JSON '+[bytes,raw]);
  for (const [i,id] of fields.entries()) {
    const second=worldAirfieldPlan(id);
    assert.deepEqual(second,original[i]);
    assert.notEqual(second.gates[0],original[i].gates[0],id+' independent projections');
  }
  console.log('PASS compressed resident plan source',bytes,'bytes for',raw,'bytes of compressed JSON');
}
if (available) fields.push('KORD','EDDF','NZWU','SBSP');
for (const id of fields) {
  const record=available?await directory.get(id):sample(id);
  const utm=freeGrid(record), {field,airport}=airportRecord(record,utm);
  const source=available ? new Map([...tiles(record,4)].map(t=>[t.key,t])) : new Map();
  for (const compact of [true,false]) {
    globalThis.matchMedia=()=>({matches:compact});
    const root=new Group(), site=gameAirfield(root,field,[airport],utm,1);
    const tracked=new Map();
    function observe() {
      for (const item of resources(root)) {
        assert.ok(!tracked.get(item),id+' refers to a released resource');
        if (tracked.has(item)) continue;
        tracked.set(item,0);
        item.addEventListener('dispose',()=>tracked.set(item,tracked.get(item)+1));
        if (item.isBufferGeometry) {
          const {position}=item.attributes;
          for (const a of Object.values(item.attributes)) assert.ok(a.array.every(Number.isFinite));
          assert.ok(!item.index || item.index.array.every(i=>i<position.count));
          if (!item.boundingSphere) item.computeBoundingSphere();
          assert.ok(Number.isFinite(item.boundingSphere.radius));
        } else if (item.isMeshStandardMaterial) {
          const {vertexShader,fragmentShader}=ShaderLib.standard;
          const shader={uniforms:{},vertexShader,fragmentShader};
          item.onBeforeCompile(shader);
          assert.ok(shader.vertexShader.includes('void main()') && shader.fragmentShader.includes('void main()'));
          if (item.name.startsWith('world-strip-')) {
            assert.ok(!shader.fragmentShader.includes('#include <roughnessmap_fragment>'));
            const dims=shader.uniforms.stripSize||shader.uniforms.vergeSize;
            assert.ok(dims.value.toArray().every(n=>Number.isFinite(n)&&n>0));
          }
        }
      }
    }
    observe();
    const gate=structuredClone(site.gate);
    if (site.needsTiles) {
      const jobs=coverPlan(utm.inv(gate.x,-gate.z),compact?3:5).filter(t=>source.has(t.key)).map(t=>{
        const {bytes,lat}=source.get(t.key);
        return [t,airportGeometry(gunzipSync(bytes),{...t,lat,size:compact?512:768})];
      });
      assert.ok(jobs.length);
      for (let k=0;k<3;k++) {
        for (const [t,p] of jobs) { site.install(t,p); site.update(gate); observe(); }
        if (k<2) for (const [t] of jobs) site.install(t,null);
        jobs.reverse();
      }
    }
    site.update(gate);
    assert.deepEqual(site.gate,gate,id+' stable initial position');
    root.traverse(m=>{
      if (!['aprons','regional-apron','taxiways','taxi-verge','gate-apron','terminals','taxi-markings','runway-markings'].includes(m.name)) return;
      const {attributes:{position,normal},index}=m.geometry;
      for (const a of Object.values(m.geometry.attributes)) {
        assert.equal(a.count,position.count,id+' '+m.name+' matching vertex streams');
        assert.ok(a.array.buffer.byteLength<=a.array.byteLength*1.25,id+' '+m.name+' release spare capacity');
      }
      for (let j=0;j<index.count;j+=3) {
        const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);
        if (position.getY(a)!==position.getY(b) || position.getY(c)!==position.getY(a)) continue;
        const dx=position.getX(b)-position.getX(a),dz=position.getZ(b)-position.getZ(a);
        const ny=dz*(position.getX(c)-position.getX(a))-dx*(position.getZ(c)-position.getZ(a));
        assert.ok(ny>=0 && normal.getY(a)===1 && normal.getY(b)===1 && normal.getY(c)===1,
          id+' '+m.name+' level triangles must face up, even inside tight bends');
      }
    });
    const {draws,triangles,lights,textures,buffers}=budget(root);
    const stamp=id+' '+(compact?'compact':'full');
    assert.ok(textures<(compact?6:7.1)*1048576,stamp+' textures');
    assert.ok(buffers<3*1048576,stamp+' buffers');
    assert.ok(triangles<(compact?55000:66000),stamp+' triangles');
    assert.ok(lights<=(compact?4200:8300),stamp+' lights');
    assert.ok(draws<=(site.needsTiles?80:30),stamp+' draws');
    const count=tracked.size;
    const paint=root.getObjectByName('taxi-markings');
    const runway=root.getObjectByName('runway-markings');
    const beyond=d=>site.update({x:site.x+site.radius+d,z:site.z});
    beyond(5000);
    if (paint) assert.equal(paint.visible,!compact,stamp+' tiny lines on a small display');
    beyond(7000);
    if (paint) assert.equal(paint.visible,false,stamp+' no subpixel taxi paint at range');
    if (runway) assert.ok(runway.visible,stamp+' keep threshold guidance on final');
    beyond(24000);
    if (runway) assert.ok(!runway.visible && runway.parent.visible,stamp+' keep distant pavement');
    site.update(gate);
    assert.equal(budget(root).triangles,triangles,stamp+' restore the full close-up');
    for (let i=0;i<80;i++) site.update({x:site.x+1000*i,z:gate.z});
    assert.equal(budget(root).draws,0,stamp+' cull at range');
    site.update(gate);
    observe();
    assert.equal(tracked.size,count,stamp+' create no resources on approach');
    release(site,root);
    for (const [item,n] of tracked) assert.equal(n,1,stamp+' '+(item.name||item.type)+' releases');
    console.log('PASS',stamp,draws,'visible meshes,',count,'resources released once');
  }
}
