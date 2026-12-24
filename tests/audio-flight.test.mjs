// What the player hears in special moments (src/audio/index.js): a refused autopilot, a pause on final, the volume settings, a
// connection that was away while the sounds were asked for.
import assert from 'node:assert/strict';
import { ctx, flight, listen, net, sources, tick, wait } from './small-audio.mjs';

const spec = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
const FT = 0.3048, voices = (a) => a.trace.filter((e) => e.kind === 'voice').map((e) => e.id.replace('gpws:', ''));

{ // ---- O while the autopilot cannot be had (engines out): nothing is disconnected, so no alarm; a real one still sounds
  for (const id of ['a320neo', 'b737']) {
    const a = await listen(id), f = flight(await spec(id));
    const run = async (sec) => { for (let i = 0; i < sec * 20; i++) { tick(a, f); if (i % 20 === 0) await wait(0); } };
    const alarms = () => a.trace.filter((e) => e.kind === 'apd').length;
    await run(1);
    f.emit('autopilot', { on: false, reason: 'pilot', refused: true }); f.emit('autopilot', { on: false, reason: 'engines', refused: true }); await run(1);
    assert.equal(alarms(), 0, `${id}: an alarm for an autopilot that was never on`);
    f.emit('autopilot', { on: false, reason: 'engines' }); await run(1);
    assert.equal(alarms(), 1, `${id}: a real disconnection sounds`);
    a.acknowledge(); await run(1); f.emit('autopilot', { on: false, reason: 'pilot', refused: true }); await run(3);
    assert.equal(alarms(), 1, `${id}: acknowledged with O: it stays quiet`);
  }
}
{ // ---- a pause on final: the altitude calls go on where they were; muted in flight, the old heights are forgotten
  const v = 72, vs = -v * Math.tan(3 * Math.PI / 180), of = await spec('b737');
  const land = async (pause, late = 0) => {   // (late: s of flight before the sound card runs again)
    const f = flight(of, { gear: 1, gearHandleDown: true, flaps: 1, slats: 1, flapsIndex: of.landingFlapIndex ?? of.flapDetents.length - 1, airspeed: v, ias: v, verticalSpeed: vs, agl: 1300 * FT, velocity: { x: 0, y: vs, z: -v } });
    const a = await listen('b737'), resume = ctx.resume; let done = false, wake = -1;
    if (late) ctx.resume = () => { wake = late * 20; return Promise.resolve(); };
    for (let k = 0; f.agl > 60 * FT; k++) {
      if (wake >= 0 && wake-- === 0) ctx.state = 'running';
      f.agl += vs * 0.05; f.altitude = f.position.y = f.agl; f.position.z -= v * 0.05; tick(a, f);
      if (k % 5 === 0) await wait(0);
      if (pause && !done && f.agl < 800 * FT) { done = true; a.setPaused(true); await wait(60); assert.equal(ctx.state, 'suspended', 'the pause is long enough to stop the sound'); a.setPaused(false); tick(a, f); assert.equal(ctx.state, 'suspended', 'a frame before the sound card runs'); await wait(6); }
    }
    ctx.resume = resume;
    return voices(a);
  };
  const [plain, paused] = [await land(false), await land(true)];
  assert.ok(plain.includes('co#1000') && plain.includes('co#500') && plain.includes('co#100'), plain.join(' '));
  assert.deepEqual(paused.filter((x) => /#(1000|500|100)$/.test(x)), ['co#1000', 'co#500', 'co#100'], `after a pause at 800 ft: ${paused.join(' ')}`);
  for (const late of [6, 12, 20]) { const v = await land(true, late); assert.ok(!v.some((x) => /terrain|t1|pull/i.test(x)), `the sound card ran ${late} s after the pause, and the height of then was held against that of now: ${v.join(' ')}`); }
}
{ // ---- "Ortam" turned down: the sonic boom and the flares with it
  const of = await spec('f16'), gain = {};
  for (const ambient of [1, 0.5, 0]) {
    const a = await listen('f16', { master: 1, engine: 1, ambient, voice: 1 }), f = flight(of, { airspeed: 330, ias: 300, mach: 0.97, engines: [{ n1: 1 }], agl: 2000, altitude: 2000 }), from = sources.length;
    f.position.y = 2000; f.velocity.z = -330;
    for (let k = 0; k < 100; k++) { f.mach += 0.001; tick(a, f, 'exterior'); if (k % 10 === 0) await wait(1); }
    const boom = sources.slice(from).filter((s) => /boom/.test(s.buffer?.file || ''));
    const n = sources.length; a.play('flare'); await wait(1);
    gain[ambient] = [boom.length ? boom[0].outs[0].gain.value : 0, sources.length > n ? 1 : 0];
  }
  assert.ok(gain[1][0] > 0 && gain[1][1], 'at full volume both are heard');
  assert.ok(Math.abs(gain[0.5][0] - gain[1][0] / 4) < 1e-6, `half way: ${gain[0.5][0]} of ${gain[1][0]}`);
  assert.deepEqual(gain[0], [0, 0], 'off: neither');
}
{ // ---- no connection while the aircraft's sounds were asked for: they come when it is back; one the server refuses is asked for once
  net.down = true;
  const of = await spec('a320neo'), a = await listen('a320neo'), f = flight(of), loaded = () => a.debug().layers.filter((l) => l.loaded).length;
  for (let i = 0; i < 20; i++) tick(a, f);
  assert.equal(loaded(), 0);
  net.gone = /tyre|gear_/; net.down = false; net.asked.length = 0;
  for (let i = 0; i < 60; i++) { tick(a, f); await wait(15); }
  const all = a.debug().layers.length, no = net.asked.filter((u) => net.gone.test(u)), times = new Map();
  for (const u of no) times.set(u, (times.get(u) || 0) + 1);
  assert.ok(all > 10 && loaded() >= all - 4, `${loaded()} of ${all} layers play after the connection came back`);
  assert.ok(no.length > 0 && Math.max(...times.values()) === 1, 'refused: asked for once');
  console.log(`connection back: ${loaded()} of ${all} layers, ${net.asked.length} requests`);
}
console.log('PASS refused autopilot is silent, calls survive a pause, volumes hold for boom and flares, sounds are asked for again');
process.exit(0);
