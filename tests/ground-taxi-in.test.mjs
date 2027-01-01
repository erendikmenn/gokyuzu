import assert from 'node:assert/strict';
import { groundGame, distance, models } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { atStand } from '../src/ground/stands.js';
import jet from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

function run(make,id,ident,spec,station,mode='full') {
  const g=groundGame(id,{make,spec,parkingBrake:false,spawn({ends}){
    const r=ends.find(r=>r.ident===ident);
    return {x:r.px+r.dx*station,z:r.pz+r.dz*station,heading:r.course};
  }});
  const {f,ops,press,permit,until,step,button,lever,world}=g;
  const resets=f.resets,initial={...f.position};
  assert.ok(g.request());
  const t=ops.active;
  const card = g.document.querySelector('article');
  const hint = () => card.querySelector('p').textContent;
  assert.doesNotMatch(card.textContent,/geri itme/i,'arrival does not require another flight');
  assert.match(hint(),/Kontrol sende/);
  assert.ok(distance(initial,f.position)<.01 && !f.parkingBrake);
  assert.equal(t.phase,'taxi');
  assert.ok(!button('next'));
  if(mode==='rolling'){
    // The landing assist sets the parking brake just before the wheels stop. Asked for in that moment, the
    // automatic taxi must not let it go again with the pedals and lose the whole trip.
    lever.throttle=.5;for(let i=0;i<900 && f.groundSpeed<2.5;i++)step(1/30);
    lever.throttle=0;for(let i=0;i<300 && f.throttle>=.05;i++)step(1/30);
    lever.brake=.5;for(let i=0;i<90 && f.groundSpeed>.9;i++)step(1/30);
    lever.brake=0;step(1/30);
    g.host.model.sys.parkingBrake=true;step(1/30);
    assert.ok(f.parkingBrake && f.groundSpeed>.3,String(f.groundSpeed));
    press('planIn');until('vacate');
    for(let i=0;i<60;i++)step(1/30);
    assert.ok(ops.active===t && t.phase==='vacate' && f.parkingBrake,t.reason);
    g.dispose();console.log('PASS',id,'taxi in while the parking brake stops the roll');return;
  }
  press('planIn');until('vacate');
  const r=t.lane.end;
  assert.equal(r.ident,ident);
  assert.ok(f.parkingBrake && !button('autoIn'));
  assert.match(hint(),/Otomatik taksi/);
  for(let i=0;i<25;i++)step();
  assert.ok(distance(f.position,initial)<.25);
  permit('vacate','autoIn');
  assert.match(hint(),/Otomatik taksi/);
  until('taxiIn',()=>t.driver.travelled>35);
  press('stop');until('taxiStop');
  assert.ok(f.parkingBrake && !t.driver.blocked);
  assert.match(hint(),/Park freni çekili/);
  const paused={...f.position};
  for(let i=0;i<35;i++)step();
  assert.ok(distance(f.position,paused)<.15);
  press('resume');
  until('inbound');
  const tail=atStand({...f.position,h:f.heading},-spec.length*.5);
  assert.ok(!world.isOnRunway(f.position.x,f.position.z) && !world.isOnRunway(tail.x,tail.z));
  assert.ok(f.parkingBrake && !button('autoIn') && !button('next'));
  assert.match(t.atc.request,new RegExp('clear of runway '+ident));
  assert.match(t.atc.instruction,new RegExp('stand '+t.stop.ref));
  if(mode==='manual'){
    step(.05);
    assert.equal(f.flapsIndex,spec.takeoffFlapIndex-1);
    f.command('flapsDown');
    step(.05);
  }
  press('atc');until('inbound',()=>button('atc-readback'));
  assert.ok(!button('autoIn') && f.parkingBrake);
  assert.match(card.textContent,/YER/);
  press('atc-readback');
  assert.ok(!button('autoIn'));
  until('inbound',()=>button('autoIn'));
  assert.match(card.textContent,/Teyit edildi/);
  assert.doesNotMatch(hint(),/izin (al|iste)|teyit et/i);
  assert.match(hint(),/Otomatik taksi.*park çizgisinde durur/);
  press('autoIn');
  if(mode!=='full') {
    until('taxiIn',()=>t.driver.travelled>t.lane.hold+45);
    if(mode==='blocked') {
      const p=sampleLane(t.lane.points,t.driver.travelled+28);
      world.isWater=(x,z)=>distance(p,{x,z})<5;
      until('taxiStop');
      assert.ok(f.parkingBrake && !button('resume') && t.driver.blocked);
      press('manual');
    } else if(mode==='manual')press('manual');
    else {lever[mode]=.6;step();}
    assert.equal(t.phase,'taxi');
    assert.equal(ops.active,t,'manual taxi keeps the same reservation');
    assert.equal(t.driver,null);
    if(mode==='throttle')assert.equal(lever.throttle,.6);
    else if(mode==='brake' || mode==='blocked')assert.equal(lever.throttle,0);
    else {
      // Steering or the button hands back a lever that runs gently to idle.
      assert.ok(lever.throttle>.02,mode+' no snap at the handover');
      for(let i=0;lever.throttle;i++){
        const was=lever.throttle;
        step(.05);
        assert.ok(i<60 && lever.throttle<was && was-lever.throttle<.2*.05,mode+' '+was+' > '+lever.throttle);
      }
    }
    assert.ok(!f.assist?.on);
    if(mode==='manual'){
      // The physical throttle reflects the preceding automatic command
      // until the host consumes the newly idle lever on its next frame.
      for(let i=0;i<9 && !button('planIn');i++)step(1/30);
      assert.ok(f.throttle<.05 && f.groundSpeed<=5.5 && button('planIn'));
      press('planIn');until('inbound');
      assert.doesNotMatch(t.atc.request,/clear of runway/);
      permit('inbound','autoIn');
    } else {
      press('cancel');assert.ok(!ops.active && !g.state.owner);
      g.dispose();console.log('PASS',id,'taxi in',mode);return;
    }
  }
  let peak=0,final=0,error=0;
  for(let i=0;i<17000 && t.phase==='taxiIn';i++){
    peak=Math.max(peak,f.groundSpeed);
    if(t.remaining<45)final=Math.max(final,f.groundSpeed);
    error=Math.max(error,distance(t.guide.p,sampleLane(t.lane.points,t.driver.travelled)));
    assert.ok(!world.isOnRunway(f.position.x,f.position.z));
    step();
  }
  assert.equal(t.phase,'parked',t.driver?.reason);
  assert.ok(f.parkingBrake && t.guide.ready && f.resets===resets && !t.driver && !t.atc);
  assert.ok(t.guide.distance<1.2 && Math.abs(t.guide.turn)<2);
  assert.ok(peak<6 && final<2.5 && error<5,[peak,final,error].join(' / '));
  assert.equal(f.flapsIndex,mode==='manual'?spec.takeoffFlapIndex:0,'respect a pilot flap override');
  const zfw=f.mass-f.fuel;
  press('next');until('connect');press('next');until('unload');
  assert.ok(t.dock===1 && t.carts===1 && f.engines.every(e=>e.out && e.n1<=.05));
  press('next');until('empty');
  assert.equal(t.bags,0);
  assert.ok(Math.abs(f.mass-f.fuel-zfw+1200)<.01);
  press('next');until('load');
  assert.ok(Math.abs(f.fuel-t.fuelTarget)<.1 && f.mass<=spec.mass.mtow);
  press('next');until('loaded');
  assert.ok(t.bags===60 && Math.abs(f.mass-f.fuel-zfw)<.01 && f.mass<=spec.mass.mtow);
  press('next');until('push');
  assert.ok(t.path && !t.carts && !t.dock && !t.tanker && f.parkingBrake);
  console.log('PASS',spec.id,id,ident,'→',t.stop.ref,'max kt',(peak*1.94384).toFixed(1),
    'last 45m kt',(final*1.94384).toFixed(1),'nose m',t.guide.distance.toFixed(2),'heading °',t.guide.turn.toFixed(2));
  g.dispose();
}
run(models[0],'LTFM','36',jet,1350,'rolling');
for(const make of models){
  run(make,'LTFM','36',jet,1350);
  run(make,'KSFO','28L',jet,1850);
}
run(models[0],'LTFM','35R',narrow,1700);
run(models[0],'KSFO','28L',boeing,1850,'manual');
for(const mode of ['yaw','brake','throttle','blocked'])run(models[0],'LTFM','36',jet,1350,mode);
