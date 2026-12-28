import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { arrivalLamps, runwayAids } from '../src/maps/world/arrival-lamps.js';
import { arrivalLightsData } from '../tools/geo/arrival-lights.mjs';

const verify=process.argv.includes('--verify-airports');
const read=p=>JSON.parse(readFileSync(p));
if(verify)assert.equal(arrivalLightsData(),readFileSync('src/maps/world/arrival-aids.js','utf8'));
const seen=new Set(),sites=new Map();
let total=0,lamps=0,peak=0,housing=0,distance=0;
for(const area of ['sf','ist','tr']){
  for(const a of read('data/'+area+'/runways.json').airports){
    const {icao}=a;
    if(seen.has(icao))continue;
    seen.add(icao);
    const frames=a.runways.map(stripFrame);
    for(const frame of frames){
      frame.aids=runwayAids(icao,frame);
      assert.equal(frame.aids.length,2);
      for(const [i,aid] of frame.aids.entries()){
        total++;
        assert.ok(aid.offset>=0 && aid.offset<frame.length);
        assert.ok(aid.papi>=0 && aid.papi<frame.length);
        if(aid.papi)assert.ok(aid.slope>=2 && aid.slope<=5);
        sites.set(icao+frame.ends[i].ident,aid);
      }
    }
    const origin={x:0,z:0,elevation:a.elevation};
    const plan=arrivalLamps(frames,origin);
    assert.ok([plan.pos,plan.headings,plan.params].every(list=>list.every(Number.isFinite)));
    assert.equal(plan.headings.length,plan.types.length);
    assert.equal(plan.pos.length,3*plan.types.length);
    assert.equal(plan.params.length,plan.types.length);
    // No fake approach at an authored unlit field.
    if(icao==='LTBP')assert.equal(plan.types.length,0);
    assert.equal(plan.papi.length,plan.types.filter(t=>t===10).length);
    assert.equal(plan.papi.length,4*frames.flatMap(f=>f.aids).filter(e=>e.papi).length);
    if(verify){
      const file=read('assets/'+area+'/airports/'+icao.toLowerCase()+'.json');
      assert.equal(file.papi.length,plan.papi.length,icao);
      for(const [x,z] of file.papi){
        const delta=Math.min(...plan.papi.map(([u,v])=>Math.hypot(file.origin[0]+x-u,file.origin[1]+z-v)));
        assert.ok(delta<.075,icao+' PAPI shifted '+delta);
        distance=Math.max(distance,delta);
      }
    }
    lamps+=plan.types.length;
    peak=Math.max(peak,plan.types.length);
    housing+=plan.papi.length;
  }
}
assert.equal(sites.get('KSFO28R').offset,96);
assert.equal(sites.get('KSFO28R').papi,426);
assert.equal(sites.get('KSFO19R').side,1);
assert.equal(sites.get('LTFM16L').papi,330);
assert.equal(sites.get('LTFM16L').side,-1);
assert.equal(sites.get('LTFM27').green,false);
assert.equal(sites.get('LTFJ06L').slope,3.5);
assert.equal(sites.get('LTBR25L').slope,2.7);
assert.equal(sites.get('KNGZ06').papi,300);
assert.ok(peak<7500);
assert.ok(total>=240 && housing>=820);
console.log('PASS',seen.size,'surveyed airports',total,'ends',lamps,'lamps, peak',peak,'in one field,',housing,'PAPI units');
if(verify)console.log('PASS largest position difference from native PAPI housing',distance,'m');
