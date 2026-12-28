import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { distance, groundGame, land, models } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';

const baseURL=new URL('../.cache/world-airports/',import.meta.url);
const db=createWorldAirports({baseURL,loadJSON:async url=>JSON.parse(readFileSync(new URL(url)))});
if(!existsSync(new URL('manifest.json',baseURL))){
  console.log('SKIP optional offline airport catalogue');
} else {
  for(const id of ['SBGR','LFPG','EGLL','OMDB','RJTT','LTAC']){
    const g=groundGame(id,{record:await db.get(id),assist:true});
    const {ops,press,until,permit,gate,f}=g;
    assert.ok(g.request() && ops.active.stop.ref===gate.id && f.parkingBrake);
    assert.equal(ops.active.canPlanIn(),false,'provisional station at '+id+' is not a taxi chart');
    press('next');until('connect');press('skip');permit('push','next');
    until('start');press('next');until('route');
    assert.ok(!g.button('autoTaxi') && !ops.active.atc && f.parkingBrake);
    press('next');
    assert.ok(!ops.active && !g.state.owner && !f.assist.on);
    console.log('PASS',id,gate.id,'no automatic route over provisional taxi paths');
    g.dispose();
  }
  const record=await db.get('KJFK');
  for(const [ident,make] of [['04R',models[0]],['22L',models.at(-1)]]){
    const g=groundGame('KJFK',{record,make});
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
    console.log('PASS KJFK',ident,'→',legs.map(l=>l.phase).join(' → '),'→ B47',metres,'m → outward push');
    g.dispose();
  }
}
