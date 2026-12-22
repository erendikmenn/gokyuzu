// Run against an unbundled local game server. This uses decoded aircraft SFX
// and browser AudioContexts. Each case has a fresh settings store.
import { chromium, webkit, devices } from 'playwright';
import { newAudioProbePage } from '../qa/silent-page.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const opt = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const base = new URL(args[0] || 'http://127.0.0.1:8000/');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname), 'run against the local source checkout');
const engine = opt('--engine', 'chromium');
const phone = args.includes('--phone');
const planes = opt('--planes', 'a320neo,b737').split(',');
const out = opt('--out', '');
const results = [];
const browser = await ({ chromium, webkit })[engine].launch(engine === 'chromium' ? { args: ['--mute-audio'] } : {});
try {
  for (const id of planes) {
    const page = await newAudioProbePage(browser, phone ? { ...devices['iPhone 13'], viewport: { width: 844, height: 390 } } : {});
    const errors = [];
    // On the phone this download occurs on demand. Hold the first short
    // effect across a mute + unmute, well inside the normal late cutoff.
    await page.route(/\/common\/gear_unlock\.(?:wav|m4a)(?:\?.*)?$/, async r => {
      await new Promise(resolve => setTimeout(resolve, 130));
      await r.continue();
    }, { times: 1 });
    page.on('pageerror', (e) => errors.push(e.message));
    const target = new URL('/gk-audio-qa', base).href;
    await page.route(target, r => r.fulfill({ contentType: 'text/html', body:
      '<button>Start</button><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>' }));
    await page.goto(target);
    await page.evaluate(async (plane) => {
      // Trace actual decoded buffers reaching start(), including cold mobile
      // loops and sounds that arrived after a reset, mute or pause.
      const files = new WeakMap(), buffers = new WeakMap();
      const read = Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer = async function () {
        const data = await read.call(this);
        files.set(data, this.url.split('/').pop().split('.')[0]);
        return data;
      };
      const decode = BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData = function (data, ready, reject) {
        const name = files.get(data);
        return decode.call(this, data, b => { buffers.set(b, name); ready?.(b); }, reject);
      };
      const start = AudioBufferSourceNode.prototype.start;
      window.sources = [];
      AudioBufferSourceNode.prototype.start = function (...params) {
        const name = buffers.get(this.buffer);
        if (name) {
          const event = { name, loop: this.loop, at: this.context.currentTime, end: null,
            loopStart: this.loopStart, loopEnd: this.loopEnd, duration: this.buffer.duration };
          this.addEventListener('ended', () => { event.end = this.context.currentTime; }, { once: true });
          window.sources.push(event);
        }
        return start.apply(this, params);
      };
      const { createAudioSystem } = await import('/src/audio/index.js');
      const { patchSettings, storedSettings } = await import('/src/core/settings.js');
      const { default: spec } = await import('/src/aircraft/' + plane + '/spec.js');
      patchSettings({ alerts: { voice: 'off', chimes: false } });
      window.audio = createAudioSystem();
      window.saved = storedSettings;
      window.spec = spec;
      document.querySelector('button').onclick = () => {
        audio.setVolumes({ engine: 0, voice: 0, ambient: 1 });
        audio.start();
        window.loaded = audio.loadAircraft(plane);
      };
    }, id);
    await page.locator('button').click();
    await page.waitForFunction(() => window.loaded && audio.context?.state === 'running');
    const result = await page.evaluate(async (plane) => {
      await window.loaded;
      const wait = n => new Promise(resolve => setTimeout(resolve, n));
      const camera = new (await import('three')).PerspectiveCamera(60, 1, .1, 2000);
      camera.position.set(0, 2, 22);
      const up = { gearCompression: [0, 0, 0] };
      const pilot = { spec, resets: 1, onGround: false, gear: 0, gearHandleDown: false, flapsIndex: 0,
        flaps: 0, slats: 0, speedbrake: 0, spoilers: 0, brakes: 0, agl: 1200, altitude: 1200,
        airspeed: 0, verticalSpeed: 0, velocity: { x:0, y:0, z:0 }, getVisualState: () => up };
      const opts = { camera, view: 'cockpit' };
      const sync = () => audio.update(1 / 30, pilot, opts);
      const step = async (n = 1, delay = 34) => { for (let i = 0; i < n; i++) { sync(); await wait(delay); } };
      const layer = id => audio.debug().layers.find(l => l.id === id);
      const shots = () => window.sources.filter(s => !s.loop);
      const count = name => shots().filter(s => s.name === name).length;
      const points = {};
      const start = performance.now();
      const loops = name => window.sources.filter(s => s.loop && s.name === name).length;
      // Run an immediate movement, before the mobile background preload.
      await step(3);
      points.idleMotor = layer('gear_motor').loaded;
      audio.play('gearUnlock');
      audio.setMuted(true);
      audio.setMuted(false);
      await step(8);
      points.lateStart = count('gear_unlock');
      pilot.gearHandleDown = true;
      for (let i = 1; i <= 10; i++) { pilot.gear = i / 12; await step(); }
      points.earlyMotor = layer('gear_motor').loaded && layer('gear_motor').g > 0;
      points.earlyLevel = audio.debug().rmsDb;
      pilot.gear = .92; await step();        // (the leg locks and the doors behind them are two movements)
      pilot.gear = 1;
      await step(7);
      opts.view = 'exterior';
      pilot.gearHandleDown = false;
      for (let i = 9; i >= 0; i--) { pilot.gear = i / 10; await step(); }
      await step(7);
      // (an aircraft with gear steps has three leg locks, and an airliner's braked wheels stop in the bay as they lock up)
      points.gear = [count('gear_unlock'), count('gear_lock_down') + count('gear_locks') + count('leg_locks'), count('gear_lock_up') + count('wheel_stow')];
      points.doors = [count('gear_door'), count('gear_door_shut'), count('gear_lever')];
      points.ended = layer('gear_motor').g;
      // Use the actual ramp of the first detent, including slat-only travel.
      const d = spec.flapDetents[1];
      pilot.flapsIndex = 1;
      for (let i = 1; i <= 14; i++) {
        pilot.flaps = d.value * i / (30 * d.time);
        pilot.slats = (d.slats || 0) * i / (30 * d.time);
        await step();
      }
      points.flap = layer('flap_motor').g;
      points.flapLoaded = layer('flap_motor').loaded;
      points.flapLevel = audio.debug().rmsDb;
      await step(12);
      points.flapStop = layer('flap_motor').g;
      // A short reset can leave the model in the same place.
      const before = shots().length;
      audio.play('gearLockUp');
      pilot.resets++;
      Object.assign(pilot, { gear: 1, gearHandleDown: true, flaps: 0, flapsIndex: 0, slats: 0, onGround: true });
      await step(4);
      points.resetShots = shots().slice(before).map(s => s.name);
      points.resetMotor = layer('gear_motor').g;
      // Deliberately change the command while silent. Persisted and live
      // states should agree. A resumed context must not replay the motion.
      const firstMute = shots().length;
      audio.setMuted(true);
      points.muted = saved().muted;
      pilot.speedbrake = 1;
      pilot.spoilers = 1;
      pilot.gear = .7;
      audio.play('gearUnlock');
      await step(2);
      await wait(680);
      points.suspended = audio.context.state;
      audio.setMuted(false);
      points.unmuted = saved().muted;
      await step(4);
      points.mutedShots = shots().slice(firstMute).map(s => s.name);
      points.resumeMotor = layer('gear_motor').g;
      audio.setPaused(true);
      const paused = shots().length;
      pilot.speedbrake = 0;
      pilot.spoilers = 0;
      pilot.gear = 1;
      audio.play('gearLockDown');
      await step(3);
      await wait(670);
      points.paused = audio.context.state;
      audio.setPaused(false);
      await step(4);
      points.pauseShots = shots().slice(paused).map(s => s.name);
      const beforeZero = shots().length;
      audio.play('gearLockUp');
      audio.setVolumes({ ambient: 0 });
      await step(2);
      audio.play('gearUnlock');
      await step(2);
      points.zeroShots = shots().slice(beforeZero).map(s => s.name);
      audio.setVolumes({ ambient: 1 });
      pilot.gear = .95;
      await step(2);
      const active = shots().at(-1);
      audio.setPaused(true);
      await wait(110);
      points.cut = active?.name === 'gear_unlock' && active.end != null;
      audio.setPaused(false);
      await step(3);
      pilot.resets++;
      Object.assign(pilot, { onGround: true, speedbrake: 0, spoilers: 0, gear: 1 });
      await step(2);
      const airliner = spec.category === 'airliner';
      const beforePanel = count('speedbrake');
      pilot.speedbrake = 1;
      await step(2);
      points.armed = count('speedbrake') - beforePanel;
      if (airliner) {
        audio.setVolumes({ engine: 1 });
        for (const value of [.06, .45, .55, .7, 1]) { pilot.spoilers = value; await step(2); }
        pilot.reverser = .5;
        await step(6);
        points.deployed = [count('spoiler_deploy'), count('reverser_unlock')];
        pilot.reverser = 0;
        pilot.spoilers = 0;
      } else {
        for (const value of [.045, .08, .04, .06]) { pilot.speedbrake = value; await step(2); }
      }
      pilot.speedbrake = 0;
      await step(6);
      points.panelShots = count('speedbrake') - beforePanel;
      // Touch down with the main wheels first. Observe the actual nose
      // compression after the second contact, then brake to a stop.
      opts.view = 'cockpit';
      pilot.resets++;
      Object.assign(pilot, { onGround:false, speedbrake:0, verticalSpeed:-3, agl:3, gear:1, spoilers:0 });
      pilot.velocity.z = -62;
      await step(4);
      pilot.onGround = true;
      up.gearCompression[1] = up.gearCompression[2] = .5;
      pilot.verticalSpeed = 0;
      await step(5);
      points.preNose = count('nose_touch');
      up.gearCompression[0] = .18;
      await step(4);
      points.touch = [count('touchdown_heavy'),count('touchdown_light'),count('nose_touch')];
      pilot.brakes = 1;
      pilot.velocity.z = -14;
      await step(9);
      points.wheels = [layer('roll').g, layer('squeal').g];
      pilot.velocity.z = 0;
      await step(5);
      points.stop = [layer('roll').g, layer('squeal').g];
      pilot.brakes = 1;
      pilot.velocity.z = -14;
      await step(5);
      const firstCrash = shots().length;
      audio.play('crash');
      pilot.crashed = true;
      await step(4);
      points.crash = [layer('roll').g, layer('squeal').g, layer('gear_motor').g, layer('flap_motor').g];
      points.crashShots = shots().slice(firstCrash).map(s => s.name);
      const afterCrash = shots().length;
      pilot.crashed = false;
      pilot.resets++;
      pilot.ditched = true;
      pilot.gear = 0;
      await step(3);
      points.ditch = [layer('roll').g, layer('squeal').g];
      pilot.resets++;
      opts.resetting = true;
      pilot.ditched = false;
      await step(2);
      opts.resetting = false;
      pilot.gear = 1;
      pilot.velocity.z = 0;
      pilot.brakes = 0;
      await step(3);
      points.workerReset = shots().slice(afterCrash).map(s => s.name);
      up.gearCompression.fill(0);
      up.lights = { nav: true, beacon: true, landing: false, taxi: true };
      await step(2);
      Object.assign(up.lights, { landing: true, taxi: false, strobe: true });
      await step(3);
      points.automaticClicks = count('click');
      up.lights.nav = up.lights.beacon = false;
      await step(6);
      points.switchClicks = count('click');
      audio.play('switch'); await step(3);            // the display smoke's switch: in the cockpit, not outside
      opts.view = 'exterior'; await step(2); audio.play('switch'); await step(3); opts.view = 'cockpit'; await step(2);
      points.smokeClicks = count('click') - points.switchClicks;
      if (layer('canopy_motor')) {
        for (const canopy of [.001, .0015, .45, .12]) { up.canopy = canopy; await step(2); }
        points.canopyMotor = layer('canopy_motor').g;
        up.canopy = 0;
        await step(2);
        up.canopy = .2;
        await step(6);
        const seal = shots().find(s => s.name === 'canopy_seal');
        points.sealCut = seal?.end != null && seal.end < seal.at + .25;
        up.canopy = 1;
        await step(3);
        // the NF-5's one handle both unlocks (twice here) and locks (once)
        const hand = count('canopy_handle');
        points.canopy = hand ? [hand - 1, 1, layer('canopy_motor').g] : [count('canopy_unlock'), count('canopy_lock'), layer('canopy_motor').g];
      }
      if (layer('apu')) {
        audio.setVolumes({ engine: 1 });
        pilot.onGround = true;
        pilot.gear = 1;
        pilot.resets++;
        await step(12);
        pilot.velocity.z = -28;
        await step(2);
        await wait(1690);
        await step();
        points.apuTail = !layer('apu').asleep;
      }
      // Cross the phone's delayed load deadline. A single effect must never
      // have two independent loop sources pulling from the same file.
      await wait(Math.max(0, start + 5300 - performance.now()));
      await step(2);
      points.gearLoops = loops('gear_motor');
      points.faults = window.sources.filter(e => e.loop && e.loopEnd && (e.loopEnd <= e.loopStart || e.loopEnd > e.duration + .01)).map(e => e.name);
      const mech = (await import('/src/audio/profiles/' + plane + '.js')).default?.mech, steps = mech?.gearSteps;
      return { plane, steps, panel: mech?.panel !== false, ...points, shots: shots().map(e => e.name) };
    }, id);
    console.log(JSON.stringify(result));
    results.push(result);
    await page.close();
    assert.deepEqual(errors, []);
    if (phone) assert.equal(result.idleMotor, false);
    assert.equal(result.earlyMotor, true);
    assert.ok(result.earlyLevel > -80);
    assert.deepEqual(result.gear, [2, 1, 1]);
    // doors: open on the way down (airliners: and again on the way up), shut at the end of each run they shut in
    if (result.steps) assert.deepEqual(result.doors, result.steps.shut ? [2, 2, 1] : [1, 1, 1]);      // (the lever is heard in the cockpit only)
    assert.equal(result.ended, 0);
    assert.equal(result.flapLoaded, true);
    assert.ok(result.flap > 0 && result.flapLevel > -80);
    assert.equal(result.flapStop, 0);
    assert.equal(result.gearLoops, 1);
    assert.equal(result.lateStart, 0);
    assert.equal(result.resetMotor, 0);
    assert.equal(result.resumeMotor, 0);
    assert.equal(result.muted, true);
    assert.equal(result.unmuted, false);
    assert.equal(result.suspended, 'suspended');
    assert.equal(result.paused, 'suspended');
    assert.equal(result.cut, true);
    assert.equal(result.preNose, 0);
    assert.deepEqual(result.touch, [1, 0, 1]);
    assert.ok(result.wheels.every(level => level > 0));
    assert.deepEqual(result.stop, [0, 0]);
    assert.deepEqual(result.crash, [0, 0, 0, 0]);
    assert.deepEqual(result.crashShots, ['crash']);
    assert.deepEqual(result.ditch, [0, 0]);
    assert.deepEqual(result.workerReset, []);
    assert.equal(result.automaticClicks, 0);
    assert.equal(result.switchClicks, 1);
    assert.equal(result.smokeClicks, 1);
    if (result.deployed) {
      assert.equal(result.armed, 0);
      assert.deepEqual(result.deployed, [1, 1]);
      assert.equal(result.panelShots, 1);
    } else {
      assert.equal(result.armed, result.panel ? 1 : 0);      // (F-22, F-35, KAAN: no panel to strike a stop)
      assert.equal(result.panelShots, result.panel ? 2 : 0);
    }
    for (const field of ['mutedShots', 'resetShots', 'pauseShots', 'zeroShots']) assert.deepEqual(result[field], [], field);
    if (result.canopy) {
      assert.ok(result.canopyMotor > 0);
      // (phone: the seal is fetched on demand; reopened before it is there, it must not begin at all)
      assert.ok(result.sealCut || (phone && !result.shots.includes('canopy_seal')));
      assert.deepEqual(result.canopy, [2, 1, 0]);
    }
    if ('apuTail' in result) assert.equal(result.apuTail, true);
    assert.deepEqual(result.faults, []);
  }
} finally {
  if (out) writeFileSync(out, JSON.stringify({ engine, phone, results },null,2) + '\n');
  await browser.close();
}
