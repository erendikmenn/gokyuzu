// The F-4 flown in the running game by a small pilot of its own (the game's own model, display and camera), with pictures:
//   node tools/assets/f4/flight.mjs --part climb|landing [--out dir] [--livery id] [--view chase|cockpit]
// climb: take-off in burner, climb, idle stall at height, recovery. landing: 3° approach to SFO 28L, touchdown, brake chute, stop.
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, sleep, arg } from '../../perf/lib.mjs';

const part = arg('--part', 'climb'), out = path.resolve(arg('--out', 'renders/aircraft/f4/flight')), livery = arg('--livery', 'panterler');
fs.mkdirSync(out, { recursive: true });
const { browser, page, log } = await launch({ width: 1600, height: 900, gl: 'off' });
let bad = 0;
const check = (ok, text) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) bad++; };
try {
  // "Destekli uçuş" holds the wing below its stall, as it should: off for the stall, on (the game's default) with --assist
  await page.addInitScript((assist) => { try { localStorage.setItem('gokyuzu.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('gokyuzu.settings') || '{}'), assist, assistChosen: assist })); } catch { /* private */ } }, process.argv.includes('--assist'));
  await openGame(page, { aircraft: 'f4', spawn: part === 'landing' ? 'AIR-SFO-FINAL' : 'KSFO-28R', base: arg('--base', 'http://localhost:5182/'), quality: 'high', pr: 1, extra: `&livery=${livery}&telemetry=0&sim=thread` });
  await page.waitForFunction(() => !window.__game.rig.object.userData.lod && window.__game.rig.cockpitReady && !document.querySelector('.loading'), null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate((part) => {
    const g = window.__game, f = g.flight, KT = .514444, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), step = g.simHost.step.bind(g.simHost);
    const q = window.__qa = { shots: [], log: [], events: [], t: 0, touch: null, chute: 0, lowest: 1e9, stalled: false };
    const inp = { ...g.input.state, pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
    for (const e of ['crash', 'touchdown', 'takeoff', 'stall', 'gear']) f.on(e, (i) => q.events.push([+q.t.toFixed(1), e, i && typeof i === 'object' ? JSON.stringify(i).slice(0, 80) : i]));
    const shot = (n) => { if (!q.shots.includes(n)) q.shots.push(n); };
    let last = null;
    const pitchTo = (p, k = .1) => { const rate = last ? (f.pitch - last.p) / last.dt : 0; return clamp(k * (p - f.pitch) - .08 * rate, -1, 1); };
    const rollTo = (r) => { const rate = last ? (f.roll - last.r) / last.dt : 0; return clamp(.03 * (r - f.roll) - .012 * rate, -1, 1); };
    let phase = part === 'landing' ? 'approach' : 'run', since = 0, base = f.pitch, I = .5;
    const go = (p) => { phase = p; since = 0; q.log.push(`${q.t.toFixed(0)} s → ${p}`); };
    // the runway ahead
    const ap = g.world.runways.airports.find((a) => a.icao === 'KSFO'), rw = ap.runways.find((r) => r.ends.some((e) => e.ident === '28L')), end = rw.ends.find((e) => e.ident === '28L');
    const h = end.headingTrue * Math.PI / 180, dir = [Math.sin(h), -Math.cos(h)];
    function pilot(dt) {
      const ias = f.ias / KT;
      since += dt; inp.brake = 0;
      if (phase === 'run') {
        inp.throttle = 1; inp.brake = since < 3 ? 1 : 0;
        inp.roll = 0; inp.pitch = f.ias >= f.vSpeeds.vr ? pitchTo(12, .14) : 0;
        if (!f.onGround && f.agl > 3) shot('liftoff');
        if (f.agl > 25) go('climb');                                // (the gear goes up with the key, as a player does it)
      } else if (phase === 'climb') {
        const p = ias < 300 ? 12 : 32;
        inp.throttle = 1; inp.pitch = pitchTo(p); inp.roll = rollTo(0);
        if (f.agl > 700) shot('climb');
        if (f.altitude > 2000) go('slow');
      } else if (phase === 'slow') {                                // level, idle, until the wing lets go
        inp.throttle = 0; inp.roll = rollTo(0);
        if (!q.level) { inp.pitch = pitchTo(26); if (ias < 230) { q.level = f.altitude; since = 0; } return keep(dt); }   // trade the speed for height first
        const e = clamp((q.level - f.altitude) * .06, -8, 8) - f.verticalSpeed;
        base = clamp((since < .1 ? f.pitch : base) + e * .3 * dt, -10, 32);
        inp.pitch = pitchTo(base + clamp(e * .6, -5, 5)); inp.roll = rollTo(0);
        if (ias < 165) q.pull = Math.min(1, (q.pull ?? .4) + dt * .25), inp.pitch = q.pull;   // the g command alone stays below the stall: full stick
        q.most = Math.max(q.most ?? 0, f.aoa);
        q.lowest = Math.min(q.lowest, ias);
        if (f.stalled || (since > 20 && f.verticalSpeed < -40)) { q.stalled = f.stalled; q.at = ias; q.h = f.altitude; q.aoa = f.aoa; shot('stall'); go('recover'); }
        if (since > 150) go('done');
      } else if (phase === 'recover') {
        inp.throttle = 1; inp.pitch = since < 3 ? -.5 : pitchTo(ias < 220 ? -8 : 8); inp.roll = rollTo(0);
        if (since > 4 && ias > 230 && f.verticalSpeed > 2) { q.lost = q.h - q.min; go('done'); }
        q.min = Math.min(q.min ?? 1e9, f.altitude);
        if (since > 60) go('done');
      } else if (phase === 'approach') {
        const x = f.position.x - end.x, z = f.position.z - end.z, along = x * dir[0] + z * dir[1], off = -x * dir[1] + z * dir[0];       // off: + = right of the centre line
        const want = Math.max(0, (330 - along)) * Math.tan(3 * Math.PI / 180), gs = Math.hypot(f.velocity.x, f.velocity.z), agl = f.agl;
        const track = Math.atan2(f.velocity.x, -f.velocity.z), course = h - clamp(off * .004, -.35, .35);
        const err = Math.atan2(Math.sin(course - track), Math.cos(course - track));
        inp.roll = rollTo(clamp(err * 90, -25, 25));
        const vs = agl < 9 ? -1.0 - agl * .16 : -gs * Math.tan(3 * Math.PI / 180) + clamp((want - agl) * .12, -4, 3);
        const e = vs - f.verticalSpeed;
        base = clamp(base + e * .35 * dt, -6, 14);
        inp.pitch = pitchTo(base + clamp(e * .9, -4, 5), .14);
        const k = (f.vSpeeds.vapp - f.ias) / 60;
        I = clamp(I + k * dt * .25, 0, .9);
        inp.throttle = agl < 6 ? 0 : clamp(I + k * 5, 0, .9);
        q.off = off;
        if (agl < 60) shot('approach');
        if (f.onGround) { q.touch = { kt: +ias.toFixed(0), vs: q.vs, off: +off.toFixed(1), past: +along.toFixed(0), pitch: +f.pitch.toFixed(1) }; q.from = along; go('rollout'); }
        q.vs = +f.verticalSpeed.toFixed(2);
        q.along = along;
      } else if (phase === 'rollout') {
        const x = f.position.x - end.x, z = f.position.z - end.z, off = -x * dir[1] + z * dir[0], along = x * dir[0] + z * dir[1];
        inp.throttle = 0; inp.pitch = since < 2 ? .1 : 0; inp.roll = 0; inp.brake = since > 2.5 ? .7 : 0;
        const err = Math.atan2(Math.sin(h - clamp(off * .01, -.1, .1) - f.heading * Math.PI / 180), Math.cos(h - clamp(off * .01, -.1, .1) - f.heading * Math.PI / 180));
        inp.yaw = clamp(err * 6, -1, 1);
        const c = g.rig.nodes.chute;
        if (c.visible && c.scale.x > .9) { q.chute = Math.max(q.chute, ias); shot('chute'); }
        if (ias < 30 && !q.roll) { shot('stop'); q.roll = along - q.from; q.z = c.position.z; }
        if (ias < 24) inp.brake = 0;                                // rolls on while the chute stays behind
        if (q.roll && (since > 90 || c.position.z > q.z + 4 || !c.visible)) { q.gone = !c.visible || c.position.z > q.z + 4; go('done'); }
      } else { inp.throttle = 0; inp.brake = 1; }
      keep(dt);
    }
    const keep = (dt) => { last = { p: f.pitch, r: f.roll, dt }; };
    let next = 0;
    g.simHost.step = (dt, _, world) => {
      q.t += dt;
      pilot(dt);
      if (q.t > next) { next = q.t + 5; q.log.push(`${q.t.toFixed(0)} s ${phase} ${(f.ias / KT).toFixed(0)} kt ${f.altitude.toFixed(0)} m pitch ${f.pitch.toFixed(1)} aoa ${f.aoa.toFixed(1)} vs ${f.verticalSpeed.toFixed(1)} gear ${(f.getVisualState().gear).toFixed(1)} throttle ${inp.throttle.toFixed(2)}`); }
      q.phase = phase;
      return step(dt, { ...inp }, world);
    };
  }, part);
  if (arg('--view', '') === 'cockpit') await page.evaluate(() => window.__game.cameraRig.setMode('cockpit'));
  const seen = new Set();
  let q;
  for (const end = Date.now() + 175000; Date.now() < end;) {
    q = await page.evaluate(() => ({ ...window.__qa, crashed: window.__game.flight.crashed, why: window.__game.flight.crashReason }));
    for (const n of q.shots) if (!seen.has(n)) { seen.add(n); await sleep(n === 'liftoff' ? 500 : 150); await page.screenshot({ path: path.join(out, `${part}_${n}.jpg`), type: 'jpeg', quality: 92 }); }
    if (q.phase === 'climb' && !seen.has('G')) { seen.add('G'); if (await page.evaluate(() => window.__game.flight.getVisualState?.().gear > .9 || window.__game.flight.gearDown)) await page.keyboard.press('KeyG'); }
    if (q.crashed || q.phase === 'done') break;
    await sleep(120);
  }
  console.log(q.log.join('\n')); console.log(JSON.stringify(q.events));
  check(!q.crashed, `no crash ${q.why ?? ''}`);
  if (part === 'climb') {
    check(q.stalled, `stall at ${q.at?.toFixed(0)} kt, ${q.aoa?.toFixed(0)}° angle of attack`);
    check(q.lost < 1500, `recovered in ${q.lost?.toFixed(0)} m`);
  } else {
    check(q.touch && q.touch.vs > -4 && Math.abs(q.touch.off) < 15, `touchdown ${JSON.stringify(q.touch)}`);
    check(q.chute > 60, `drag chute full at ${q.chute.toFixed(0)} kt`);
    check(q.roll > 200 && q.gone, `slowed to 30 kt in ${q.roll?.toFixed(0)} m, chute let go`);
  }
  check(!log.errors.length, `console ${log.errors.slice(0, 3).join(' | ')}`);
} finally { await browser.close(); }
process.exit(bad ? 1 : 0);
