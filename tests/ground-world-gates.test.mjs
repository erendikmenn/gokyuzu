import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { distance, groundGame, land, models } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { across, clearance } from '../src/ground/taxi-graph.js';

const baseURL=new URL('../.cache/world-airports/',import.meta.url);
const db=createWorldAirports({baseURL,loadJSON:async url=>JSON.parse(readFileSync(new URL(url)))});
if(!existsSync(new URL('manifest.json',baseURL))){
  console.log('SKIP optional offline airport catalogue');
} else {
  for(const id of ['SBGR','LFPG','EGLL','OMDB','RJTT','LFPO','LTAC']){
    const g=groundGame(id,{record:await db.get(id),assist:true});
    const {ops,press,until,permit,gate,f}=g;
    assert.ok(g.request() && ops.active.stop.ref===gate.id && f.parkingBrake);
    const runway=({SBGR:'10R',LFPG:'08L',EGLL:'27L',OMDB:'12L',RJTT:'34L',LFPO:'07'})[id];
    assert.equal(ops.active.canPlanIn(),!!runway,'ground survey availability at '+id);
    press('next');until('connect');press('skip');permit('push','next');
    until('start');press('next');until('route');
    if (runway) {
      const t=ops.active;
      assert.ok(gate.mapped && !g.field.needsTiles);
      assert.equal(t.departure?.ident,runway);
      assert.ok(t.lane.points.length>1);
      for (const leg of t.lane.legs ?? [{phase:'route'}]) {
        until(leg.phase);
        const crossing=leg.phase==='cross';
        assert.equal(t.atc.role,crossing?'Tower':'Ground');
        permit(leg.phase,crossing?'autoIn':'autoTaxi');
      }
      permit('holdShort','lineUp');until('ready');
      assert.ok(f.parkingBrake && Math.abs(across(t.departure,f.position))<2);
      permit('ready','depart');
      assert.ok(!ops.active && !g.state.owner);
      console.log('PASS',id,gate.id,'resident taxi chart, readbacks and line-up',runway);
      g.dispose();
      continue;
    }
    assert.ok(!g.button('autoTaxi') && !ops.active.atc && f.parkingBrake);
    press('next');
    assert.ok(!ops.active && !g.state.owner && !f.assist.on);
    console.log('PASS',id,gate.id,'no automatic route over provisional taxi paths');
    g.dispose();
  }
  const guarulhos=await db.get('SBGR');
  for (const [i,ident] of ['10L','10R','28L','28R'].entries()) {
    const g=groundGame('SBGR',{record:guarulhos,make:models[i%models.length]});
    await land(g,ident);
    const t=g.ops.active,resets=g.f.resets;
    g.press('planIn');g.until('vacate');
    assert.equal(t.stop.ref,'511');
    for(const {phase} of t.lane.legs) {
      g.until(phase);
      assert.equal(t.atc.role,phase==='inbound'?'Ground':'Tower');
      g.permit(phase,'autoIn');
    }
    g.until('parked');
    assert.ok(t.guide.ready && t.guide.distance<1.2 && g.f.parkingBrake);
    assert.ok(!g.f.crashed && g.f.resets===resets);
    console.log('PASS SBGR',ident,'→ 511',t.guide.distance.toFixed(2),'m');
    g.dispose();
  }
  const record=await db.get('KJFK');
  for(const [ident,make] of [['04R',models[0]],['22L',models.at(-1)]]){
    const g=groundGame('KJFK',{record,make});
    g.world.departureRunway={airport:'KJFK',ident:'22L'};
    const {ops,press,until,permit,f,field}=g;
    await land(g,ident);
    const t=ops.active,resets=f.resets;
    press('planIn');until('vacate');
    assert.equal(t.stop.ref,'B47');
    assert.equal(t.lane.leadIn.kind,'link');
    const link=field.taxiPaths().find(p=>p.apronExit);
    const facing=pose=>(link[1].x-link[0].x)*Math.sin(pose.h*Math.PI/180)-
      (link[1].z-link[0].z)*Math.cos(pose.h*Math.PI/180);
    assert.ok(facing(t.lane.leadIn.exit)>0,'arrive from the connected end of the apron link');
    const {legs}=t.lane;
    assert.ok(legs.some(l=>l.phase==='cross'));
    let peak=0;
    for(const {phase} of legs){
      permit(phase,'autoIn');
      for(let i=0;i<20000 && t.phase==='taxiIn';i++){
        peak=Math.max(peak,distance(t.guide.p,sampleLane(t.lane.points,t.driver.travelled)));
        g.step();
      }
    }
    until('parked');
    assert.ok(peak<5,'nose wheel left the B47 approach by '+peak+' m');
    assert.ok(t.guide.ready && t.guide.distance<1.2 && f.parkingBrake);
    const metres=t.guide.distance.toFixed(2);
    press('next');until('connect');press('skip');until('push');
    assert.ok(t.path.kind==='link' && facing(t.path.exit)<0 && f.resets===resets);
    permit('push','next');until('start');press('next');until('route');
    assert.equal(t.departure?.ident,'22L');
    const outbound=t.lane.legs;
    assert.deepEqual(outbound.map(l=>l.phase+(l.strip?.ident||'')),['route','cross13L','route','cross04L','route']);
    for(const leg of outbound){
      const crossing=leg.phase==='cross';
      until(leg.phase);
      assert.ok(t.leg===leg && f.parkingBrake && !g.button('resume'));
      assert.equal(t.atc.role,crossing?'Tower':'Ground');
      if(crossing){
        assert.ok(clearance(leg.strip,t.guide.p)>90);
        assert.match(t.atc.instruction,new RegExp('cross runway '+leg.strip.ident));
      } else {
        const hold=(leg.short||t.departure).ident;
        assert.match(t.atc.instruction,new RegExp('hold short of runway '+hold));
        assert.match(t.atc.readback,new RegExp('hold short of runway '+hold));
      }
      assert.ok(!g.button('autoTaxi') && !g.button('autoIn'));
      permit(leg.phase,crossing?'autoIn':'autoTaxi');
      for(let i=0;i<20000 && t.phase==='taxiOut';i++){
        if(!crossing)assert.ok(!g.world.isOnRunway(f.position.x,f.position.z));
        g.step();
      }
      assert.ok(!t.driver.blocked && f.parkingBrake);
      if(crossing)assert.ok(clearance(leg.strip,f.position)>leg.strip.width/2+f.spec.length/2);
    }
    permit('holdShort','lineUp');until('ready');
    assert.ok(f.parkingBrake && Math.abs(across(t.departure,f.position))<2);
    assert.ok(Math.cos(t.departure.course-f.heading*Math.PI/180)>.999 && f.resets===resets);
    permit('ready','depart');
    assert.ok(!ops.active && !g.state.owner && f.parkingBrake);
    console.log('PASS KJFK',ident,'→ B47',metres,'m → cross 13L → cross 04L → line up and clear 22L');
    g.dispose();
  }
}
