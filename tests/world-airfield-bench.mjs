// Silent CPU benchmark. Usage: node tests/world-airfield-bench.mjs 32 SBGR LFPG KORD
// Wall time includes GC and scheduling on the shared host. Terminal texture
// uploads, shader compilation and actual raster performance require a GPU.
import { gunzipSync } from 'node:zlib';
import { Group } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { coverPlan } from '../src/maps/world/cover.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { sample } from './world-airfield-fixtures.mjs';
import { budget, release } from './world-airfield-resources.mjs';

const rounds=Math.max(2,Math.min(500,Number(process.argv[2])||32));
const fields=process.argv.slice(3);
if (!fields.length) fields.push('SBGR','KJFK','EGLL','LFPG',...(available?['KORD','EDDF','SBSP']:[]));
const usage=process.threadCpuUsage || process.cpuUsage;
const ms=n=>Math.round(n*1000)/1000;
function summary(values) {
  if (!values.length) return;
  const sorted=values.slice().sort((a,b)=>a-b);
  return [.5,.95,1].map(v=>ms(sorted[Math.ceil(v*sorted.length)-1]));
}

console.log(JSON.stringify({node:process.version,archive:available,rounds,
  units:'p50/p95/max in ms, update in microseconds, raw upload sizes in bytes',
  cpu:process.threadCpuUsage?'thread':'process'}));
for (const icao of fields) {
  const record=available ? await directory.get(icao) : sample(icao);
  const utm=freeGrid(record), {field,airport}=airportRecord(record,utm);
  const gate=worldGate(airport,utm);
  const staged=available ? new Map([...tiles(record,4)].map(t=>[t.key,t])) : new Map();
  for (const compact of [false,true]) {
    globalThis.matchMedia=()=>({matches:compact});
    const jobs=coverPlan(utm.inv(gate.x,-gate.z),compact?3:5).filter(t=>staged.has(t.key)).map(t=>{
      const {bytes,lat}=staged.get(t.key);
      return [t,airportGeometry(gunzipSync(bytes),{...t,lat,size:compact?512:768})];
    });
    const setup=[], cpu=[], slots=[], update=[], cleanup=[], matrices=[];
    let first,scene,far,farTriangles;
    for (let i=-3;i<rounds;i++) {
      const root=new Group();
      const usage0=usage(), start=performance.now();
      const site=gameAirfield(root,field,[airport],utm,1);
      const elapsed=performance.now()-start, work=usage(usage0);
      first??=ms(elapsed);
      if (i>=0) {
        setup.push(elapsed);
        cpu.push((work.user+work.system)/1000);
      }
      if (site.needsTiles) for (const [tile,data] of jobs) {
        const t=performance.now();
        site.install(tile,data);
        if (data && i>=0) slots.push(performance.now()-t);
      }
      site.update(gate);
      if (!i) {
        scene=budget(root);
        site.update({x:site.x+site.radius+9000,z:site.z});
        ({draws:far,triangles:farTriangles}=budget(root));
      }
      const pos={x:gate.x,z:gate.z};
      let t=performance.now();
      for (let j=0;j<1000;j++) { pos.x=gate.x+j*.5; site.update(pos); }
      if (i>=0) update.push(performance.now()-t);
      t=performance.now();
      root.updateMatrixWorld(true);
      if (i>=0) matrices.push(performance.now()-t);
      t=performance.now();
      release(site,root);
      if (i>=0) cleanup.push(performance.now()-t);
    }
    console.log(JSON.stringify({icao,compact,first,setup:summary(setup),cpu:summary(cpu),
      over16ms:setup.filter(t=>t>16.667).length,install:summary(slots),update:summary(update),
      matrix:summary(matrices),release:summary(cleanup),far,farTriangles,...scene}));
  }
}
