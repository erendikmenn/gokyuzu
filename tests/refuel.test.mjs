import assert from 'node:assert/strict';
import test from 'node:test';
import { startMeeting, HOLD_TIME, LIMIT } from '../src/refuel/meeting.js';

function flyer(speed = 180) {
  return {position:{x:1450,y:2160,z:2950}, velocity:{x:0,y:0,z:-speed}, heading:0, onGround:false};
}
function travel(f, m, dt) {
  for (const k of ['x','y','z']) f.position[k] += f.velocity[k]*dt;
  return m.advance(dt, f);
}

test('moving pickup works at low and high frame rates with the same dwell and a flyaway', () => {
  for (const speed of [58,90,180,270,383,525]) {
    const results = [];
    for (const hz of [8,15,24,30,60,90,144]) {
      const f = flyer(speed);
      const m = startMeeting(f);
      assert.ok(m.state.distance > 1200 && !m.state.routed);
      const start = {...m.state.tank};
      let first = 0, done = 0;
      for (let i = 1; i < hz*LIMIT; i++) {
        const stage = travel(f,m,1/hz);
        if (m.state.captured && !first) first=i/hz;
        if (stage === 'complete') { done = i/hz; break; }
      }
      assert.ok(first && done && done < LIMIT, 'speed '+speed+' at '+hz+' Hz');
      assert.ok(Math.abs(done-first-HOLD_TIME) <= 2/hz+.02);
      assert.equal(m.state.progress, 1);
      assert.ok(m.state.tank.z < start.z);
      assert.equal(travel(f,m,.25),'complete');
      for (let i=0;i<6*hz;i++) travel(f,m,1/hz);
      assert.equal(m.state.status,'departed');
      results.push(done);
    }
    assert.ok(Math.max(...results)-Math.min(...results)<.32, results.join(' '));
  }
});

test('a pilot who slows down after requesting the pickup can still reach it', () => {
  for (const [from,to] of [[415,152],[390,80],[215,103]]) {
    for (const hz of [9,60]) {
      const f=flyer(from), m=startMeeting(f);
      for (let i=0;i<2*hz;i++) travel(f,m,1/hz);
      f.velocity.z=-to;
      for (let i=0;i<(LIMIT-3)*hz && m.state.status==='flying';i++) travel(f,m,1/hz);
      assert.equal(m.state.status,'complete',from+' → '+to+' at '+hz+' Hz');
    }
  }
});

test('departing the playable bounds ends an active plotted meeting without a reward', () => {
  const f=flyer();
  const route={waypoints:[{x:1450,z:-8200}]};
  const m=startMeeting(f, route, {bounds:{minX:0,maxX:8000,minZ:-1500,maxZ:3500}});
  assert.ok(m.state.routed);
  f.velocity.x=52;
  for (let i=0;i<450 && m.state.status==='flying';i++) travel(f,m,.1);
  assert.equal(m.state.status,'expired');
  assert.ok(m.state.tank.z < -1500);
  assert.equal(m.state.progress,0);
});

test('unplotted flight follows the current track and the view reports degrees', () => {
  const f=flyer();
  const yaw=39*Math.PI/180;
  f.heading=39;
  f.velocity={x:180*Math.sin(yaw),y:0,z:-180*Math.cos(yaw)};
  assert.ok(Math.abs(startMeeting(f).state.heading-yaw)<1e-8);
  f.velocity={x:0,y:0,z:0};
  assert.ok(Math.abs(startMeeting(f).state.heading-yaw)<1e-8);
});

test('the tanker follows the remaining plotted legs and cannot edit the player route', () => {
  const f = flyer(140);
  const a = {x:1450,z:160}, b = {x:10800,z:160};
  const route = {active:1, waypoints:[{x:-4000,z:7200},a,b]};
  const copy = structuredClone(route);
  const m = startMeeting(f, route);
  assert.ok(m.state.routed && m.state.tank.z < 1500);
  const s = m.state;
  let prev = s.heading;
  for (let i=0;i<280;i++) {
    m.advance(.1,f);
    assert.ok(Math.abs(s.heading-prev) < .12, 'smoothed corner');
    prev = s.heading;
    if (i===5) assert.deepEqual(route,copy);
    if (i===6) b.x=-10100;
  }
  assert.ok(s.tank.x > 1900 && Math.abs(s.tank.z-160)<.01 && Math.abs(s.heading-Math.PI/2)<.01);
  assert.equal(s.progress,0);
});

test('pause, a momentary miss, ground and reset cannot award a free refill', () => {
  const f = flyer(), m = startMeeting(f);
  for (let i=0;i<1200 && m.state.progress<.25;i++) travel(f,m,.05);
  const snap=structuredClone(m.state);
  assert.ok(snap.captured);
  for(let i=0;i<60;i++) m.advance(0,f);
  assert.deepEqual(m.state,snap);
  f.position.x+=130;
  travel(f,m,.05);
  const held=m.state.progress;
  for(let i=0;i<17;i++) travel(f,m,.05);
  assert.equal(m.state.progress,held);
  for(let i=0;i<45;i++) travel(f,m,.05);
  assert.ok(m.state.progress<held);
  f.position.x+=7500;
  assert.equal(travel(f,m,.1),'cancelled');
  assert.equal(travel(f,m,.1),'cancelled');
  for(const key of ['onGround','crashed']) {
    const f=flyer(), m=startMeeting(f);
    f[key]=true;
    assert.equal(travel(f,m,.1),'cancelled');
    assert.equal(startMeeting(f), null);
  }
});

test('terrain, world limits and a missed meeting keep the activity finite', () => {
  const f=flyer();
  const bounds={minX:-10000,maxX:10000,minZ:2100,maxZ:6100};
  assert.equal(startMeeting(f,null,{bounds}),null);
  const m=startMeeting(f,null,{getGroundHeight:()=>3000,getObstacleHeight:()=>3240});
  assert.ok(m.state.zone.y>3240);
  f.velocity.z=0;
  for(let i=0;i<=LIMIT*5;i++) m.advance(.2,f);
  assert.equal(m.state.status,'expired');
  assert.equal(m.state.progress,0);
  assert.equal(startMeeting({...f,position:{x:NaN,y:10,z:100}}),null);
});
