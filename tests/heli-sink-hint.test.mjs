// A helicopter flown by hand that sinks is told to raise the collective, while there is still height for it (src/ui/hints.js 'sink'). Two pairs of hands
// from the records: a turn round the Kız Kulesi with A / D alone, and a slow-down over the sea with S alone. Both leave the lever where it was. With the
// real keyboard module, flight model and hints. Run: node tests/heli-sink-hint.test.mjs
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
const { createInput } = await import('../src/flight/input.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { createHints } = await import('../src/ui/hints.js');
const { keySet } = await import('../src/ui/tutorial-keys.js');
const { missionFloor } = await import('../src/ui/assist-hud.js');
const { buildMission } = await import('../src/missions/ist/catalog.js');
const { createObjective } = await import('../src/missions/objectives.js');
const spec = (await import('../src/aircraft/uh60/spec.js')).default;
const KT = 0.514444, DT = 1 / 30, world = { runways: [], getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };

/** hands(S): keys by what was seen half a second ago; obey: they do what the hint says 1.2 s after it came up. */
function fly({ alt, kt, secs = 120, floor = null, assist = false, hands, obey = false, device = 'kb' }) {
  const h = {}, down = new Set(), f = createHelicopterModel(spec, { failureSeed: 1 }), input = createInput({ addEventListener: (t, g) => { (h[t] ??= []).push(g); }, removeEventListener() {} }); input.setAircraft(spec);
  const hold = (k, on) => { if (!!on === down.has(k)) return; on ? down.add(k) : down.delete(k); for (const g of h[on ? 'keydown' : 'keyup'] || []) g({ code: k, key: '', repeat: false, target: null, isTrusted: true, preventDefault() {}, stopPropagation() {} }); };
  const hints = createHints(page.document.createElement('div')), c = { f, inp: input.state, k: keySet(device, 'helicopter'), cat: 'helicopter', view: 'chase', kt, gsKt: kt, vr: 0, lever: 0, ev: {}, stay: false, floor };
  f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: kt * KT }, world); if (assist) f.setAssist(true);
  input.setThrottle(f.pendingThrottle ?? 0.4); f.pendingThrottle = null;
  const seen = [], told = []; let t = 0, up = 0, low = 1e9;
  for (; t < secs && !f.crashed; t += DT) {
    seen.push({ t, roll: f.roll, pitch: f.pitch, vs: f.verticalSpeed, agl: f.agl, kt: f.ias / KT }); const S = seen[Math.max(0, seen.length - 16)]; S.trend = seen.length > 46 ? S.vs - seen[seen.length - 46].vs : 0;   // (m/s in a second)
    if (t > 3) hands(S, hold, hints.current(), input.state.throttle);
    const says = hints.current();
    if (says && (!told.length || told.at(-1).text !== says.text || t - told.at(-1).last > 1)) told.push({ ...says, at: t, agl: f.agl, last: t }); else if (says) told.at(-1).last = t;
    up = says?.id === 'sink' ? up + DT : 0;
    if (obey) { if (up > 1.2) hold('KeyX', S.vs < 1); else if (!says) hold('KeyX', false); }
    input.update(DT); f.step(DT, input.state, world); if (f.pendingThrottle != null) { input.setThrottle(f.pendingThrottle); f.pendingThrottle = null; }
    c.kt = f.ias / KT; c.lever = input.state.throttle; c.ap = f.autopilot.on; c.assistOn = !!f.assist?.on; hints.update(DT, c); low = Math.min(low, f.agl);
  }
  for (const k of [...down]) hold(k, false);
  return { crashed: f.crashed, why: f.crashReason, t, agl: f.agl, low, told: told.filter((x) => x.id === 'sink') };
}
const turn = (S, hold) => { hold('KeyD', S.roll < 15); hold('KeyA', S.roll > 25); };
const slow = (S, hold) => { hold('KeyS', S.kt > 15 && S.pitch < 12); hold('KeyW', S.pitch > 16); };

// the step's own floor, from the mission as it is flown
const orbit = createObjective(buildMission('ist-kiz-kulesi').objectives[0], { sys: {}, say() {}, score: {} }), hover = createObjective(buildMission('ist-kiz-kulesi').objectives[1], { sys: {}, say() {}, score: {} });
globalThis.__game = {}; assert.equal(missionFloor(), null, 'free flight'); globalThis.__game.mission = { phase: 'run', objective: orbit }; const floor = missionFloor(); assert.equal(floor, 30, 'the circle: 100 ft');
globalThis.__game.mission = { phase: 'brief', objective: orbit }; assert.equal(missionFloor(), null, 'not yet running'); globalThis.__game.mission = { phase: 'run', objective: hover }; assert.equal(missionFloor(), null, 'the hover wants him low');
const kule = { alt: 120, kt: 60, secs: 150, floor, hands: turn }, ped = { alt: 150, kt: 80, secs: 60, hands: slow };
for (const [name, m] of [['the turn', kule], ['the slow-down', ped]]) {
  const deaf = fly(m), heard = fly({ ...m, obey: true }), helped = fly({ ...m, assist: true });
  assert.ok(deaf.crashed, `${name}: who does not raise the lever ends in the water (${deaf.t.toFixed(0)} s)`);
  assert.ok(deaf.told.length && deaf.t - deaf.told[0].at > 5, `${name}: told ${(deaf.t - deaf.told[0]?.at).toFixed(1)} s before`);
  assert.match(deaf.told[0].text, /alçalıyorsun: kolektifi artır, .+ tuşunu basılı tut/i);
  assert.ok(!heard.crashed && heard.low > 15, `${name}: who does as told flies on (${heard.crashed ? heard.why : `lowest ${heard.low.toFixed(0)} m`})`);
  assert.equal(helped.told.length, 0, `${name}: the assisted flight holds the height itself`);
  console.log(`${name}: water at ${deaf.t.toFixed(0)} s, told at ${deaf.told[0].at.toFixed(0)} s in ${deaf.told[0].agl.toFixed(0)} m; as told: lowest ${heard.low.toFixed(0)} m, ${heard.told.length} times`);
}

// nobody who flies as he should is told: down to 10 m by hand at 1.5 to 3 m/s, a dive of 6 m/s, low over the sea in a free flight; on a phone the slider is named
const lever = (S, hold, vs) => { const v = S.vs + S.trend * 1.5; hold('KeyX', v < vs - 0.5); hold('KeyZ', v > vs + 0.5); }, level = (S, hold) => { hold('KeyD', S.roll < -3); hold('KeyA', S.roll > 3); };
for (const [name, m] of [
  ['down to 10 m at 3 m/s', { alt: 150, kt: 40, secs: 50, hands: (S, hold) => { level(S, hold); lever(S, hold, S.agl > 40 ? -3 : S.agl > 10 ? -1.5 : 0); } }],
  ['a fast way down from 400 m', { alt: 400, kt: 80, secs: 45, hands: (S, hold) => { level(S, hold); lever(S, hold, S.agl > 160 ? -6 : -2.5); } }],
  ['40 m over the sea, no mission', { alt: 40, kt: 60, secs: 40, hands: (S, hold) => { level(S, hold); lever(S, hold, 0); } }],
]) { const r = fly(m); assert.ok(!r.crashed, `${name}: ${r.why}`); assert.equal(r.told.length, 0, `${name}: told ${JSON.stringify(r.told[0])}`); }
// round the tower at 55 and at 45 m by hand, up and down by 2 m/s: allowed (100 ft and more), hardly a word (25 m of margin whatever the sink said it 6 times at 45 m)
for (const at of [55, 45]) { let vs = 0, t0 = 0; const r = fly({ alt: at, kt: 50, secs: 180, floor, hands: (S, hold) => { hold('KeyD', S.roll < 8); hold('KeyA', S.roll > 14); const v = S.vs + S.trend * 3, to = Math.max(-1.5, Math.min(1.5, (at - S.agl) * 0.15)); hold('KeyX', v < to - 0.8); hold('KeyZ', v > to + 0.8); vs = Math.min(vs, t0++ > 900 ? S.vs : 0); } });
  assert.ok(!r.crashed && r.low > at - 20, `the circle at ${at} m: ${r.why || r.low.toFixed(0)}`); assert.ok(r.told.length <= (at > 50 ? 1 : 2), `the circle at ${at} m, flown well (down at ${(-vs).toFixed(1)} m/s at most): told ${r.told.length} times`); console.log(`the circle at ${at} m, down at ${(-vs).toFixed(1)} m/s at most: told ${r.told.length} times`); }
// a steep turn with the lever up already: less bank is what helps there, and that is what it says ("burnu indir" ended in the water)
{ const steep = (obey) => { let up = 0, off = false; const said = new Set(), r = fly({ alt: 90, kt: 50, secs: 60, floor, hands: (S, hold, says, lever) => { if (says?.id === 'sink') { said.add(says.text); if ((up += DT) > 1.2) off = obey; }
    const b = off ? 10 : 60; hold('KeyD', S.roll < b - 4); hold('KeyA', S.roll > b + 4); hold('KeyX', lever < 0.9); hold('KeyZ', lever > 0.97); } }); return { ...r, said: [...said] }; };
  const deaf = steep(false), heard = steep(true); assert.ok(deaf.crashed, 'the steep turn ends in the water'); assert.ok(deaf.said.length && deaf.said.every((x) => !/burnu indir/.test(x)), deaf.said.join(' | ')); assert.ok(deaf.said.some((x) => /yatışı azalt, .*A/.test(x)), deaf.said.join(' | '));
  assert.ok(!heard.crashed, `less bank: ${heard.why}`); console.log(`the steep turn: water at ${deaf.t.toFixed(0)} s, told at ${deaf.told[0].at.toFixed(0)} s in ${deaf.told[0].agl.toFixed(0)} m; as told: lowest ${heard.low.toFixed(0)} m`); }
// its count begins again with every start; the lever up already and the ground near: not "burnu indir"
{ const hints = createHints(page.document.createElement('div')), c = { f: { onGround: false, agl: 30, verticalSpeed: -4, ias: 20, warnings: {}, engines: [{ running: true }] }, inp: {}, k: keySet('kb', 'helicopter'), cat: 'helicopter', view: 'chase', kt: 40, gsKt: 40, vr: 0, lever: 0.5, ev: {}, stay: false, floor };
  const count = () => { let n = 0, was = null; for (let t = 0; t < 240; t += DT) { hints.update(DT, c); const now = hints.current()?.id ?? null; if (now === 'sink' && was !== 'sink') n++; was = now; } return n; };
  assert.equal(count(), 6, 'six times in one flight'); assert.equal(count(), 0, 'then no more'); hints.reset(); assert.equal(count(), 6, 'and again after a new start');
  hints.reset(); Object.assign(c, { kt: 20, lever: 0.95, floor: null }); c.f.verticalSpeed = -8; c.f.agl = 12; assert.equal(count(), 0, '12 m up nobody is told to lower the nose'); c.f.agl = 60; assert.ok(count() > 0, '60 m up he is'); }
// the lesson's step about the lever (topics: throttle) does not silence it
{ const hints = createHints(page.document.createElement('div'), { busy: (topic) => topic === 'throttle' }), c = { f: { onGround: false, agl: 40, verticalSpeed: -8, ias: 10, roll: 0, pitch: 0, warnings: {}, engines: [{ running: true }] }, inp: {}, k: keySet('kb', 'helicopter'), cat: 'helicopter', view: 'chase', kt: 20, gsKt: 20, vr: 0, lever: 0.4, ev: {}, stay: false, floor: null };
  for (let t = 0; t < 2; t += DT) hints.update(DT, c); assert.equal(hints.current()?.id, 'sink', 'in the lesson too'); }
assert.match(fly({ ...kule, device: 'touch' }).told[0].text, /kolektif sürgüsünü yukarı it/i);
console.log('ok');
