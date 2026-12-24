// A cockpit that arrives in flight stays out of sight until it is ready (src/app/cockpit-hold.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { attachWhenReady, holdCockpit } from '../src/app/cockpit-hold.js';

/** A rig as the F-16's (listens to changes) or the F-4's (sets everything again in every frame). */
function make(everyFrame, wrapped = true, view = 'cockpit') {
  const object = new THREE.Group(), lite = new THREE.Group(), pilot = new THREE.Group(), gear = new THREE.Group(), frame = new THREE.Group(), cockpit = new THREE.Group();
  let interior = null;
  const deck = wrapped ? new THREE.Group() : cockpit;
  deck.name = 'interior'; if (wrapped) cockpit.add(deck);
  object.add(lite, pilot, gear, frame);
  const apply = () => { const inside = view === 'cockpit'; pilot.visible = !inside; lite.visible = !(inside && interior); frame.visible = inside && !interior; if (interior) interior.visible = inside; };
  apply();
  const rig = { object, setView(v) { if (v === view && !everyFrame) return; view = v; apply(); }, attachCockpit(c) { object.add(c); interior = deck; apply(); } };
  return { rig, lite, pilot, gear, frame, cockpit, deck, seen: () => { let n = 0; deck.traverseVisible(() => n++); let p = deck; while (p) { if (!p.visible) return false; p = p.parent; } return n > 0; } };
}
for (const everyFrame of [false, true]) for (const wrapped of [true, false]) {
  const what = `${everyFrame ? 'every frame' : 'on a change'}, ${wrapped ? 'in a scene of its own' : 'the scene itself'}`;
  {
    const r = make(everyFrame, wrapped), own = r.rig.setView, show = holdCockpit(r.rig, r.cockpit, () => r.rig.attachCockpit(r.cockpit));
    for (let i = 0; i < 3; i++) r.rig.setView('cockpit');
    assert.ok(!r.seen() && !r.deck.visible && r.lite.visible && !r.pilot.visible, `held: the picture is the one from before (${what})`);
    assert.ok(r.cockpit.parent, 'and the rig has the cockpit: its programs can be asked for');
    r.gear.visible = false;   // (what the rig itself hides meanwhile is none of this file's business)
    show('cockpit');
    assert.ok(r.seen() && !r.lite.visible && !r.pilot.visible && !r.gear.visible, `then the cockpit alone (${what})`);
    assert.equal(r.rig.setView, own, 'and the rig answers to the camera again');
    r.rig.setView('chase'); assert.ok(!r.seen() && r.lite.visible, `outside it is gone (${what})`);
    show('cockpit'); assert.ok(!r.seen(), 'showing twice does nothing');
  }
  {   // the player went outside while it was being made ready
    const r = make(everyFrame, wrapped), show = holdCockpit(r.rig, r.cockpit, () => r.rig.attachCockpit(r.cockpit));
    r.rig.setView('chase');
    assert.ok(!r.seen() && r.lite.visible && r.pilot.visible && !r.frame.visible, `outside while it is held: the aircraft as it always is (${what})`);
    r.rig.setView('cockpit'); assert.ok(!r.seen() && r.lite.visible && !r.pilot.visible && r.frame.visible, `in again while it is held: as before it came (${what})`);
    r.rig.setView('chase'); show('chase');
    assert.ok(!r.seen() && r.lite.visible && r.pilot.visible, `outside: nothing of the cockpit (${what})`);
    r.rig.setView('cockpit'); assert.ok(r.seen() && !r.lite.visible, `and back inside it is there at once (${what})`);
  }
}
for (const everyFrame of [false, true]) {   // the frame that tells the rig of the pilot's view may still be to come
  const r = make(everyFrame, true, 'chase'), show = holdCockpit(r.rig, r.cockpit, () => r.rig.attachCockpit(r.cockpit));
  r.rig.setView('cockpit'); assert.ok(!r.pilot.visible && r.lite.visible && !r.seen(), 'the pilot is not in the way of the camera');
  show('cockpit'); assert.ok(r.seen() && !r.pilot.visible);
}
for (const before of [undefined, () => 'simple']) {   // an airliner's cockpit brings its own cabin light: not before it shows
  const r = make(false); if (before) r.rig.illuminateCockpit = before; const own = () => 'its own', show = holdCockpit(r.rig, r.cockpit, () => { r.rig.attachCockpit(r.cockpit); r.rig.illuminateCockpit = own; });
  assert.equal(r.rig.illuminateCockpit, before, 'the simple cockpit keeps its light'); show('cockpit'); assert.equal(r.rig.illuminateCockpit, own);
}
{   // the night dimming of the baked daylight (main.js simulate): hidden parts too, as they may show between two scans, but not a cockpit that is held; that one in
    // the first frame it shows, unless it brings a light of its own (then this scan does not run at all)
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), from = main.indexOf('const nowS = performance.now() / 1000;'), to = main.indexOf('Math.min(16, ck.gap * 2);\n      }', from);
  assert.ok(from > 0 && to > from); let clock = 50000;
  const scan = new Function('state', 'rig', 'cameraRig', 'performance', 'nk', main.slice(from, to) + 'Math.min(16, ck.gap * 2); }');
  const r = make(false), glow = (name, where) => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: `${name}_baked`, emissive: 0xffffff })); m.name = name; where.add(m); return m; };
  const simple = glow('simple', r.lite), lever = glow('lever', r.lite), pilot = glow('pilot', r.pilot), panel = glow('panel', r.deck), moved = glow('moved', r.deck), state = { cockpitGen: 0 }, look = { view: 'cockpit' };
  const frame = () => { clock += 16; scan(state, r.rig, look, { now: () => clock }, 1); }, lit = () => [simple, lever, pilot, panel, moved].map((o) => +o.material.emissiveIntensity.toFixed(2)).join();
  lever.visible = false; assert.ok(!pilot.visible || !r.pilot.visible); frame(); assert.equal(lit(), '0.08,0.08,0.08,1,1', 'hidden parts are dimmed with the others');
  const late = glow('late', r.lite); const show = holdCockpit(r.rig, r.cockpit, () => { r.rig.attachCockpit(r.cockpit); r.gear.add(moved); glow('joined', r.gear).material = panel.material; });
  state.cockpitGen++; frame(); assert.equal(lit(), '0.08,0.08,0.08,1,1', 'what is held is left alone, also a part that the rig has put elsewhere or joined'); assert.ok(late.material.emissiveIntensity < 0.1, 'and the simple cockpit is seen to');
  for (let i = 0; i < 300; i++) frame();
  show('cockpit'); state.cockpitGen++; frame(); assert.equal(lit(), '0.08,0.08,0.08,0.08,0.08', 'dimmed in the frame that shows it');
}
/** attachWhenReady with everything noted; `late` names the step that never ends, `bad` the one that throws. */
async function run({ late, bad, view = 'cockpit', current = () => true } = {}) {
  const r = make(false), log = [], step = (n) => () => { log.push(`${n}${r.seen() ? '!' : ''}`); if (bad === n) throw new Error(n); return late === n ? new Promise(() => {}) : Promise.resolve(); };
  let up, limit = 0; const over = new Promise((go) => { up = go; });
  const done = attachWhenReady(r.rig, r.cockpit, { attach: () => r.rig.attachCockpit(r.cockpit), setUp: step('setUp'), settle: step('settle'), compile: step('compile'), warm: step('warm'), view: () => view, current, shown: () => log.push('shown'), wait: (ms) => { limit = ms; return over; } });
  return { r, log, done, up, limit };
}
{
  const { r, log, done, limit } = await run(); await done;
  assert.equal(log.join(), 'setUp,settle,compile,warm,shown', 'displays, programs, pictures, picture; nothing of it seen before');
  assert.ok(r.seen() && limit === 4000);
}
for (const late of ['setUp', 'settle', 'compile', 'warm']) {
  const { r, done, up, log } = await run({ late }); await new Promise((d) => setTimeout(d, 5));
  assert.ok(!r.seen(), `${late} takes its time: held`);
  up(); await done; assert.ok(r.seen() && log.at(-1) === 'shown', `${late} never ends: shown after the limit`);
}
{   // C and T while it is being made ready, up to the limit: from outside the aircraft as it always is, inside the simple cockpit, and at the end what the player looks at
  for (const [keys, last] of [[['chase', 'cockpit'], 'cockpit'], [['chase'], 'chase'], [['chase', 'cockpit', 'chase'], 'chase']]) {
    let view = 'cockpit'; const r = make(false), log = []; let up; const over = new Promise((go) => { up = go; });
    const done = attachWhenReady(r.rig, r.cockpit, { attach: () => r.rig.attachCockpit(r.cockpit), setUp() {}, settle() {}, compile: () => new Promise(() => {}), warm() {}, view: () => view, current: () => true, shown: () => log.push(view), wait: () => over });
    for (const v of keys) { view = v; r.rig.setView(v); assert.ok(!r.seen() && r.lite.visible && r.pilot.visible === (v !== 'cockpit'), `${v} meanwhile: nothing of it is seen, nothing is missing`); }
    up(); await done; assert.equal(log.join(), last); assert.equal(r.seen(), last === 'cockpit'); assert.equal(r.lite.visible, last !== 'cockpit');
    r.rig.setView(last === 'cockpit' ? 'chase' : 'cockpit'); assert.equal(r.seen(), last !== 'cockpit', 'and the next press finds it');
  }
}
{   // the four seconds, and another number by address (?hold=8)
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), text = main.match(/limit: (params\.get\('hold'\)[^\n]*?), wait: sleep/)[1];
  const by = (v) => new Function('params', `return ${text}`)({ get: () => v });
  assert.deepEqual([by(null), by('8'), by('1.5'), by('99'), by('yes'), by('-3')], [undefined, 8000, 1500, 20000, undefined, undefined]);
  for (const [limit, ms] of [[undefined, 4000], [8000, 8000]]) { let asked = 0; const r = make(false); await attachWhenReady(r.rig, r.cockpit, { attach: () => r.rig.attachCockpit(r.cockpit), setUp() {}, settle() {}, compile() {}, warm() {}, view: () => 'cockpit', current: () => true, limit, wait: (t) => { asked = t; return new Promise(() => {}); } }); assert.equal(asked, ms); }
}
const warn = console.warn; console.warn = () => {};
for (const bad of ['settle', 'compile', 'warm']) { const { r, done } = await run({ bad }); await done; assert.ok(r.seen(), `${bad} fails: shown all the same`); }
console.warn = warn;
{
  const r = make(false), own = r.rig.setView;
  assert.throws(() => attachWhenReady(r.rig, r.cockpit, { attach: () => r.rig.attachCockpit(r.cockpit), setUp() { throw new Error('displays'); }, view: () => 'cockpit' }), /displays/);
  assert.ok(r.seen() && r.rig.setView === own, 'an error in the host\'s part is told, and the cockpit is there');
}
{   // another aircraft in between: neither linked nor shown on the old one
  let same = true; const { r, log, done } = await run({ current: () => same }); same = false; await done;
  assert.ok(!r.seen() && !log.includes('compile') && !log.includes('shown'), log.join());
  let left = 2; const next = await run({ current: () => left-- > 1 }); await next.done;   // (while its programs were linked)
  assert.ok(!next.r.seen() && next.log.includes('compile') && !next.log.includes('warm'), next.log.join());
}
{   // the game: held where the browser can link beside the page, and only when it is fetched in flight (a change of detail hands
    // over one that is in use); the displays are waited for
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  assert.match(main, /attachCockpit\(def, rig, g\.scene, true\)/);
  assert.match(main, /attachCockpit\(def, rig, ck\.scene\);/);
  const part = main.slice(main.indexOf('function attachCockpit('), main.indexOf('/** Local transforms, visibility'));
  assert.match(part, /if \(late && state\.readyAt && \(inSteps \|\| cameraRig\.view === 'cockpit'\) && !backend\.isNode && renderer\.extensions\.has\('KHR_parallel_shader_compile'\)/);
  assert.match(part, /return bindDisplays\(/); assert.match(main, /return avionics\(\)\.then\(module/); assert.match(part, /warm\?\.\(cockpitScene, 'now'\)/);
  assert.match(part, /settle: \(\) => new Promise\(\(r\) => afterFrames\(2, r\)\)/, 'two frames for the rig to settle');
  assert.match(part, /view: \(\) => cameraRig\.view, current: \(\) => state\.rig === rig, shown: \(\) => \{\s*state\.cockpitGen\+\+; held = false; runDisplays\(\);[^\n]*\n\s*if \(looking\(\)\) displaysStale = true; else drawAhead\(rig, cockpitScene, true\);\s*\}/, 'the view and the aircraft of that moment; the displays are drawn anew where they are seen');
  assert.match(part, /return;\n {2}\}\n {2}attach\(\);\n {2}setUp\(\);/, 'at once in every other case');
  assert.match(fs.readFileSync(new URL('../src/world-sf/index.js', import.meta.url), 'utf8'), /warm: \(obj, soon\) => \(queue \? queue\.warm\(obj, soon\)/);
}
{   // made ready a few ms a frame: the driver links while the shadow copies are laid down and the displays painted, each of them in a frame of its own
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  {
    const text = main.match(/const pieces = async \(\) => \{[\s\S]*?\n {4}\};\n/)[0];
    const go = async ({ file = true, shadows = true, still = () => true } = {}) => {
      const log = [], run = new Function('compileInSteps', 'compileInScene', 'cockpitShadows', 'paint', 'wanted', 'cockpitScene', 'rig', `${text}; return pieces;`)(
        async () => { if (!file) throw new Error('lost'); log.push('programs'); return { done: Promise.resolve().then(() => log.push('linked')) }; }, () => { log.push('programs at once'); return Promise.resolve(); },
        async () => { log.push('shadows'); if (!shadows) throw new Error('shadows'); }, async () => { log.push('displays'); }, still, {}, {});
      await run().catch((e) => log.push(e.message)); return log.join();
    };
    assert.equal(await go(), 'programs,linked,shadows,displays');
    assert.equal(await go({ file: false }), 'programs at once,shadows,displays', 'the file of the programs is lost: the displays are painted all the same');
    assert.equal(await go({ shadows: false }), 'programs,linked,shadows,displays,shadows');
    assert.equal(await go({ still: () => false }), 'programs,linked,displays', 'another aircraft: the displays are let go');
  }
  assert.match(main, /setUp: inSteps \? begin : setUp/); assert.match(main, /compile: \(\) => \(inSteps \? pieces\(\) : compileInScene\(cockpitScene\)\)/);
  // (that no display stays off, whoever comes in between: cockpit-steps.test.mjs)
  const text = main.match(/const paintDisplays = [\s\S]*?\n};\n/)[0], view = {}, world = {};
  const go = async ({ costs, still = () => true, swap = false }) => {
    let frame = 0, clock = 0; const log = [], made = costs.map((ms, i) => ({ draws: ms === 0 ? 1 : 0, enabled: ms !== 0 ? false : true, texture: `t${i}`, update(dt, v, w, urgent) { assert.ok(this.enabled && v === view && w === world && urgent && dt === 0); clock += ms; this.draws++; log.push(`${frame} paint ${i}`); } }));
    const list = made.map((display) => ({ display })); if (made.length > 2) list.push({ display: made[1] });   // (two seats, one page)
    const state = { displays: list, view, world, halted: false }, renderer = { initTexture: (t) => log.push(`${frame} send ${t.slice(1)}`) };
    const paint = new Function('state', 'renderer', 'performance', 'nextFrame', `${text}; return paintDisplays;`)(state, renderer, { now: () => clock }, async () => { frame++; if (swap && frame === 2) state.displays = []; });
    await paint(list)(() => still(frame)); return { log, made };
  };
  const a = await go({ costs: [9, 2, 0, 5] });
  assert.equal(a.log.join(), '1 paint 0,2 send 0,2 paint 1,2 send 1,2 paint 3,3 send 3', 'a slow one is sent up in the next frame, and none is begun when 4 ms are over'); assert.ok(a.made.every((d) => d.enabled));
  for (const b of [await go({ costs: [9, 9, 9], still: (f) => f < 3 }), await go({ costs: [9, 9, 9], swap: true })]) assert.ok(b.made.every((d) => d.enabled) && b.log.filter((l) => l.includes('paint')).length <= 2, `another aircraft meanwhile: none stays switched off (they are shared): ${b.log}`);
}
console.log('ok cockpit-hold');
