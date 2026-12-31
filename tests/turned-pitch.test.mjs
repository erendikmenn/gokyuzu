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
const { $t } = await import('../src/i18n/index.js');
const rotate = new Function('$t', `return ${readFileSync(new URL('../src/ui/assist-hud.js', import.meta.url), 'utf8').match(/\n  rotate: (\(k\) => .+),\n/)[1]}`)($t);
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
    // a short press is of the same key as a long one, and the assisted flight's own line for a phone says the same way
    const names = (t) => t.match(/\{[^}]+\}|ileri|geri/g)?.join(); for (const d of ['kb', 'pad', 'touch']) for (const a of ['pitchUp', 'pitchDown']) { const q = keySet(d, cat); assert.equal(names(q.press(a)), names(q.hold(a)), `${id}, ${d}: press "${q.press(a)}", hold "${q.hold(a)}"`); }
    assert.match(rotate(touch), turned ? /ileri/ : /geri/, `the assisted flight's line: ${rotate(touch)}`); assert.ok(rotate(k).includes(k.chip('pitchUp')));
    input.setTouchMode?.(true);
    const all = JSON.stringify([input.bindings, ['kb', 'pad', 'touch'].map((d) => ['pitchUp', 'pitchDown', 'pitch', 'roll', 'gear', 'thr', 'stick'].map((a) => [keySet(d, cat).label(a), keySet(d, cat).hold(a), keySet(d, cat).press(a), keySet(d, cat).chip(a)]))]);
    if (!turned) assert.equal(all, plain[id] ??= all, `${id}: the texts did not come back`); else assert.notEqual(all, plain[id]);
  }
  // "pull now" stays quiet for who is pulling
  const rule = RULES.find((r) => /inp\.pitch/.test(String(r.cond))), c = (pitch) => ({ cat: 'airliner', k: keySet('kb', 'airliner'), f: { onGround: true, reverser: 0 }, kt: 170, vr: 140, lever: 0.9, inp: { pitch }, assistOn: false });
  assert.equal(rule.cond(c(turned ? -0.8 : 0.8)), false, 'the hint asks a pulling player to pull'); assert.equal(rule.cond(c(turned ? 0.8 : -0.8)), true); assert.equal(rule.cond(c(0)), true); count += 3;
}
// the setting changed in the pause of a flight: the help of the same controls follows it
{ const input = createInput({ addEventListener() {} }), row = () => input.bindings.find((b) => b.keys.startsWith('W / S')).label; input.setAircraft((await import('../src/aircraft/a320neo/spec.js')).default);
  patchSettings({ invertPitch: false }); const was = row(); patchSettings({ invertPitch: true }); assert.match(row(), /burun yukarı \/ aşağı/i, 'the help did not follow the setting'); patchSettings({ invertPitch: false }); assert.equal(row(), was); count += 2; }
// what is written once for everybody (the loading screen's tips) names no direction of the stick
{ const { TIPS, TOUCH_TIPS } = await import('../src/ui/data.js'); for (const t of [...TIPS, ...TOUCH_TIPS]) { assert.ok(!/geri çek|ileri it|[({][SW][)}]/.test(t), `a tip for one setting only: ${t}`); count++; } }
console.log(`PASS the texts name the key that raises the nose, turned round or not (${count} checks)`);
