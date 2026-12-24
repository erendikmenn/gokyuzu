// "Burun kontrolünü ters çevir": the texts name the key that raises the nose for this player. The help, the lesson, the hints and the assisted
// flight's cues went on with the other one. The key each names is pressed, through the shipped input and the same turn as in src/app/main.js.
//   node tests/turned-pitch.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const box = new Map(), heard = {};
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
globalThis.CustomEvent ??= class { constructor(type, o) { this.type = type; this.detail = o?.detail; } };
globalThis.window = { addEventListener: (t, f) => { (heard[t] ??= []).push(f); }, dispatchEvent: (e) => { for (const f of heard[e.type] || []) f(e); } };
const { patchSettings } = await import('../src/core/settings.js');
const { keySet, essentialKeys } = await import('../src/ui/tutorial-keys.js'), { createInput } = await import('../src/flight/input.js'), { RULES } = await import('../src/ui/hints.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js'), { createHelicopterModel } = await import('../src/flight/helicopter.js');

assert.match(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), /if \(settings\.invertPitch\) \{ inp = Object\.assign\(invertedInput, input\.state\); inp\.pitch = -inp\.pitch; \}/);
const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
let count = 0;
const plain = {};   // the texts with the setting off: they are what they always were
for (const turned of [false, true, false]) {
  patchSettings({ invertPitch: turned });
  for (const id of ['a320neo', 'f16', 'uh60']) {
    const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, cat = spec.category, on = {}, input = createInput({ addEventListener: (n, h) => { on[n] = h; } }); input.setAircraft(spec);
    const k = keySet('kb', cat), key = (type, code) => on[type]({ code, key: '', repeat: false, target: null, preventDefault() {} });
    for (const what of ['pitchUp', 'pitchDown']) {
      const f = (cat === 'helicopter' ? createHelicopterModel : createFixedWingModel)(spec, {}); f.reset({ x: 0, z: 0, heading: 1, altitude: 1500, speed: cat === 'helicopter' ? 40 : 130 }, world); f.setAssist(false); f.pendingThrottle = null;
      const step = () => { input.update(1 / 60); const inp = { ...input.state, throttle: 0.6 }; if (turned) inp.pitch = -inp.pitch; f.step(1 / 60, inp, world); };
      for (let i = 0; i < 30; i++) step(); const was = f.pitch; key('keydown', `Key${k.label(what)}`); for (let i = 0; i < 60; i++) step(); key('keyup', `Key${k.label(what)}`); for (let i = 0; i < 30; i++) step();
      const went = (f.pitch - was) * (what === 'pitchUp' ? 1 : -1); assert.ok(went > 1, `${id}, ${turned ? 'turned' : 'plain'}: "${k.hold(what)}" moves the nose ${went.toFixed(1)}° that way`); count++;
    }
    // the help and the opening card say it in the same order as their keys
    const row = input.bindings.find((b) => b.keys.startsWith('W / S')).label, card = essentialKeys(cat, 'kb').find(([, t]) => /Burun|Cyclic ↑/.test(t));
    assert.match(row, turned ? /burun yukarı \/ aşağı/i : /burun aşağı \/ yukarı/i, `${id}: ${row}`); assert.equal(card[0], turned ? 'S / W' : 'W / S');
    // stick and glass
    const pad = keySet('pad', cat), touch = keySet('touch', cat); for (const s of [pad, touch]) { assert.match(s.hold('pitchUp'), turned ? /ileri/ : /geri/); assert.match(s.hold('pitchDown'), turned ? /geri/ : /ileri/); }
    input.setTouchMode?.(true);
    const all = JSON.stringify([input.bindings, ['kb', 'pad', 'touch'].map((d) => ['pitchUp', 'pitchDown', 'pitch', 'roll', 'gear', 'thr', 'stick'].map((a) => [keySet(d, cat).label(a), keySet(d, cat).hold(a), keySet(d, cat).press(a), keySet(d, cat).chip(a)]))]);
    if (!turned) assert.equal(all, plain[id] ??= all, `${id}: the texts did not come back`); else assert.notEqual(all, plain[id]);
  }
  // "pull now" stays quiet for who is pulling
  const rule = RULES.find((r) => /inp\.pitch/.test(String(r.cond))), c = (pitch) => ({ cat: 'airliner', k: keySet('kb', 'airliner'), f: { onGround: true, reverser: 0 }, kt: 170, vr: 140, lever: 0.9, inp: { pitch }, assistOn: false });
  assert.equal(rule.cond(c(turned ? -0.8 : 0.8)), false, 'the hint asks a pulling player to pull'); assert.equal(rule.cond(c(turned ? 0.8 : -0.8)), true); assert.equal(rule.cond(c(0)), true); count += 3;
}
console.log(`PASS the texts name the key that raises the nose, turned round or not (${count} checks)`);
