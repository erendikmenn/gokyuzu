import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Raycaster, Vector3 } from 'three';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { distance, groundGame, land, models, wheelSurface } from './ground-game.mjs';
import { atStand } from '../src/ground/stands.js';
import { worldApron } from '../src/ground/world-apron.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { across, clearance } from '../src/ground/taxi-graph.js';

// The planner's reserved towing rectangle is not proof of visible
// concrete. The service box and its lead-in are separate rendered meshes.
function checkSydneyWheels(g) {
  const {world,field,airport,f}=g;
  const root=world.terrain.object, shown=[];
  root.traverseVisible(m=>{
    if(['gate-underlay','gate-apron'].includes(m.name))shown.push(m);
  });
  root.updateMatrixWorld();
  const paved=wheelSurface(g,worldApron(field,airport,root,f.spec));
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  const wheels=f.spec.contacts.filter(c=>c.kind==='nose'||c.kind==='main');
  return ()=>{
    const pose={...f.position,h:f.heading};
    for(const {position:p,name} of wheels) {
      const q=atStand(pose,-p.z,p.x);
      if(paved(q))continue;
      ray.ray.origin.set(q.x,field.elevation+115,q.z);
      assert.ok(ray.intersectObjects(shown,false).some(hit=>
        (hit.object.geometry.attributes.detail?.getZ(hit.face.a)??0)<3.5),name+' off rendered pavement');
    }
  };
}

const baseURL=new URL('../.cache/world-airports/',import.meta.url);
const db=createWorldAirports({baseURL,loadJSON:async url=>JSON.parse(readFileSync(new URL(url)))});
if(!existsSync(new URL('manifest.json',baseURL))){
  console.log('SKIP optional offline airport catalogue');
} else {
  for(const id of ['SBGR','LFPG','EGLL','OMDB','RJTT','LFPO','YSSY','LTAC']){
    const g=groundGame(id,{record:await db.get(id),assist:true});
    const {ops,press,until,permit,gate,f}=g;
    assert.ok(g.request() && ops.active.stop.ref===gate.id && f.parkingBrake);
    const runway=({SBGR:'10R',LFPG:'08L',EGLL:'27L',OMDB:'12L',RJTT:'34L',LFPO:'07',YSSY:'16R'})[id];
    assert.equal(ops.active.canPlanIn(),!!runway,'ground survey availability at '+id);
    assert.ok(!gate.inbound,id+' needs no arrow over its own stand');
    press('next');until('connect');press('skip');permit('push','next');
    assert.ok(!gate.inbound,id+' must not show it on the first drawn pushback frame');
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
      g.field.update(f.position);
      const locator=g.world.terrain.object.getObjectByName('gate-locator');
      assert.ok(locator && !locator.visible,id+' still displays the gate from the runway');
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
  for (const [id,stand,directions] of [
    ['SBGR','511',['10L','10R','28L','28R']],
    ['YSSY','53',['07','25','34L','34R','16R','16L']],
  ]) {
    const record=await db.get(id);
    for (const [i,ident] of directions.entries()) {
      const g=groundGame(id,{record,make:models[i%models.length]});
      await land(g,ident);
      const t=g.ops.active,resets=g.f.resets;
      g.press('planIn');g.until('vacate');
      assert.equal(t.stop.ref,stand);
      const twice=id==='YSSY' && ident==='16R';
      const wideExit=id==='YSSY' && ident==='16L';
      const check=twice || wideExit ? checkSydneyWheels(g) : null;
      if(wideExit) {
        const crossings=t.lane.legs.filter(l=>l.phase==='cross');
        assert.deepEqual(crossings.map(l=>l.strip.ident),['16R','07']);
      }
      if(twice) {
        assert.deepEqual(t.lane.legs.map(l=>l.phase),['vacate','inbound','cross','inbound']);
        assert.deepEqual(t.lane.legs[0].via.map(r=>r.ident),['07']);
        assert.equal(t.lane.legs[1].short.ident,'07');
        assert.equal(t.lane.legs[2].strip.ident,'07');
      }
      for(const {phase,strip} of t.lane.legs) {
        g.until(phase);
        assert.equal(t.atc.role,phase==='inbound'?'Ground':'Tower');
        if(twice && phase!=='inbound') {
          assert.ok(g.f.parkingBrake && !g.button('autoIn'));
          assert.match(t.atc.instruction,/cross runway 07/i);
          assert.match(t.atc.readback,/cross runway 07/i);
        }
        if(wideExit && phase==='cross') {
          assert.ok(g.f.parkingBrake && !g.button('autoIn'));
          assert.match(t.atc.instruction,new RegExp('cross runway '+strip.ident,'i'));
          assert.match(t.atc.readback,new RegExp('cross runway '+strip.ident,'i'));
        }
        g.permit(phase,'autoIn');
        if(check) {
          const driver=t.driver;
          for(let n=0; n<20000 && t.phase==='taxiIn'; n++) {
            check();
            g.step();
          }
          assert.ok(g.f.parkingBrake && !driver.blocked);
        }
      }
      g.until('parked');
      assert.ok(t.guide.ready && t.guide.distance<1.2 && g.f.parkingBrake);
      assert.ok(!g.f.crashed && g.f.resets===resets);
      console.log('PASS',id,ident,'→',stand,t.guide.distance.toFixed(2),'m');
      g.dispose();
    }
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
    const paved=wheelSurface(g,worldApron(field,g.airport,g.world.terrain.object,f.spec));
    let peak=0,seams=0;
    function checkWheels(){
      const {points}=t.lane,s=t.driver.travelled;
      const p=sampleLane(points,s),error=distance(t.guide.p,p);
      peak=Math.max(peak,error);
      // An A350 tracking only the nose within 5 m at a right angle
      // runs its inner main gear off the road. Allow oversteer on bends
      // only and require the actual tyres to stay on the mounted surface.
      if(error>=5){
        const a=sampleLane(points,s-65),b=sampleLane(points,s+65);
        assert.ok(error<8.75 && (p.x-a.x)*(b.x-p.x)+(p.z-a.z)*(b.z-p.z)<.8*distance(p,a)*distance(b,p),
          'nose offset '+error+' at '+s);
      }
      for(const {name,position:v} of f.spec.contacts){
        const wheel={...atStand({...f.position,h:f.heading},-v.z,v.x),h:f.heading};
        if(paved(wheel))continue;
        // A pair of mapped tile endpoints on the long outbound straight
        // leaves a sub-metre seam across the whole road. Require pavement
        // both ahead and behind the tyre, with no lateral displacement.
        const a=f.heading*Math.PI/180;
        const offset=(t.guide.p.x-p.x)*Math.cos(a)+(t.guide.p.z-p.z)*Math.sin(a);
        assert.ok(!t.lane.inbound && Math.abs(offset)<.25 && paved(atStand(wheel,-.5)) && paved(atStand(wheel,.5)),
          name+' off the taxiway at '+s);
        seams++;
      }
    }
    for(const {phase} of legs){
      permit(phase,'autoIn');
      for(let i=0;i<20000 && t.phase==='taxiIn';i++){
        checkWheels();
        g.step();
      }
    }
    until('parked');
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
        checkWheels();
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
    console.log('PASS KJFK',ident,'→ B47',metres,'m → cross 13L → cross 04L → line up and clear 22L',
      'peak offset',peak.toFixed(2),'m, short seam samples',seams);
    g.dispose();
  }
}
