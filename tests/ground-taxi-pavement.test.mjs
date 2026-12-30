// Check every wheel against the same draped apron/taxiway triangles as
// the game, plus its runway footprint. Shoulders and grass are excluded.
// --all covers every landing direction and all three airliners, sequentially.
import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { groundGame, models, wheelContact, wheelSurface } from './ground-game.mjs';
import { paintedNoseClearance } from './ground-painted-holds.mjs';
import jet from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const full=process.argv.includes('--all'),make=models[Number(process.argv.includes('--wasm'))];
assert.ok(make,'WASM flight model required for --wasm');

function taxi(id,ident,spec){
  const g=groundGame(id,{make,spec,spawn({ends}){
    if(!ident)return;
    const r=ends.find(e=>e.ident===ident);
    return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};
  }});
  const {ops,f,step,until,press,permit}=g;
  const label=[id,ident||'departure',spec.id].join(' ');
  assert.ok(g.request(),label);
  const t=ops.active;
  if(ident){
    press('planIn');
    for(let i=0;i<40 && t.phase==='brakeIn';i++)step();
    if(!t.driver){
      assert.ok(id==='KSFO' && ['01L','01R','10R'].includes(ident) && t.phase==='taxi' && !t.atc);
      press('cancel');
      assert.ok(!g.state.owner);
      console.log('PASS',label,'manual');
      g.dispose();
      return;
    }
  }else{
    press('next');until('connect');press('skip');permit('push','next');
    until('start');press('next');until('route');
  }
  const {driver,lane}=t,solid=wheelSurface(g);
  const wheels=spec.contacts.filter(c=>c.kind==='main' || c.kind==='nose');
  let frames=0;
  for(const leg of ident ? lane.legs : [...(lane.legs||[{phase:'route'}]),{phase:'holdShort'}]){
    if(leg.phase==='cross'){
      const id=leg.strip.ident, previous=lane.legs[lane.legs.indexOf(leg)-1];
      const bar=paintedNoseClearance(g.gate.regionalPaint,id,f);
      // Some native taxiways carry only reverse-facing markings. If a
      // painted hold changed the target, verify it independently here.
      if(previous.mark!=null)assert.ok(bar,label+' '+id+' hold has no matching sign and stripes');
      if(bar)assert.ok(bar.distance>0,label+' '+id+' nose passed hold bar by '+(-bar.distance).toFixed(2)+' m');
    }
    permit(leg.phase,leg.phase==='route'?'autoTaxi':leg.phase==='holdShort'?'lineUp':'autoIn');
    while(['taxiIn','taxiOut','lineUp'].includes(t.phase)){
      assert.ok(frames++<50000,label+' stalled');
      step();
      for(const {name,position:p} of wheels){
        const q=wheelContact(f,p);
        assert.ok(solid(q),label+' '+name+' off pavement at '+driver.travelled.toFixed(1)+' m');
      }
    }
    assert.ok(f.parkingBrake && !driver.blocked,driver.reason);
  }
  assert.equal(t.phase,ident?'parked':'ready');
  assert.ok(!ident || t.guide.ready);
  console.log('PASS',label,Math.round(lane.length),'m',frames*wheels.length,'wheel samples');
  g.dispose();
}

for(const id of ['LTFM','KSFO']){
  if (!hasAirportMesh(id)) continue;
  const directions=id==='LTFM'?['36','18']:['28R','10L'];
  if(full){
    const g=groundGame(id);
    for(const r of g.ends)if(r.landing && !directions.includes(r.ident))directions.push(r.ident);
    g.dispose();
  }
  for(const spec of full?[jet,narrow,boeing]:[jet])for(const r of [null,...directions])taxi(id,r,spec);
}
