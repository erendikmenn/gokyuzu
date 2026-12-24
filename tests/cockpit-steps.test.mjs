// A cockpit that arrives in flight and is made ready a few ms a frame (attachCockpit, bindDisplays, compileInSteps, cockpitShadows and paintDisplays of
// src/app/main.js, as they are, on a page of frames that this file turns): whatever comes in between, no display stays off and nothing is left out.
//   node tests/cockpit-steps.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { attachWhenReady } from '../src/app/cockpit-hold.js';
import { inSlices } from '../src/core/slices.js';
import { kinds } from '../src/core/program-switch.js';

const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = main.indexOf(from), b = main.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return main.slice(a, b + to.length); };
const code = [cut('function attachCockpit(', '\n}\n'), cut('const programKinds = ', '\n}\n'), cut('async function cockpitShadows(', '\n}\n'), cut('const runDisplays = ', '\n'), cut('function bindDisplays(', '\n}\n'), cut('const paintDisplays = ', '\n};\n')].join('\n');

/** One flight: the key was pressed, the cockpit's file is here. `at` is asked in every frame and may do anything. Times in ms, 16 a frame. */
async function flight({ avionicsAt = 0, programsAt = 0, bind = 0, steps = true, frames = 60, at = () => {}, shadowLink = 30, link = 20, shadows = true, kindsOf = 7, before = () => {}, broken = false } = {}) {
  let clock = 1000, n = 0, turn = []; const sleeps = [], log = [], seen = [], note = (what) => log.push(`${n} ${what}`);
  const sleep = (ms) => (ms <= 0 ? Promise.resolve() : new Promise((go) => sleeps.push([clock + ms, go]))), nextFrame = () => new Promise((go) => turn.push(go));
  const settle = async () => { for (let i = 0; i < 40; i++) await null; };
  const names = ['left', 'right', 'centre', 'clock'], def = { id: 'x', category: 'fighter', model: { displays: Object.fromEntries(names.map((k) => [k, k])) } };
  const deck = new THREE.Group(); deck.name = 'interior'; for (let i = 0; i < kindsOf; i++) deck.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: `m${i}` })));
  const screens = Object.fromEntries(names.map((k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ name: k })); m.name = k; deck.add(m); return [k, m]; }));
  const makeRig = (name) => { const object = new THREE.Group(), lite = new THREE.Group(); let view = 'cockpit', inside = null; object.add(lite);
    const apply = () => { lite.visible = !(view === 'cockpit' && inside); if (inside) inside.visible = view === 'cockpit'; };
    return { name, object, lite, screens: {}, eye: {}, attachCockpit(c) { object.add(c); inside = c; this.screens = screens; apply(); }, setView(v) { view = v; apply(); } }; };
  const rig = makeRig('simple'), full = makeRig('full'), state = { rig, def, readyAt: 1, displays: [], view: {}, world: { warm: async (o, soon) => { note(`warm ${soon}`); } }, halted: false, night: false }, cameraRig = { view: 'cockpit' };
  const linked = new Set(), painted = [];
  const env = {
    state, cameraRig, attachWhenReady, inSlices, sleep, nextFrame, inSteps: steps, params: new URLSearchParams(), backend: {}, NIGHTFX: {}, quality: {}, mobileShadows: false, RIG_CASTERS: true, DISPLAYS_BY_CPU: false, drawAhead() {}, camera: {}, scene: {}, displaysStale: false,
    performance: { now: () => clock }, renderer: { extensions: { has: () => true }, shadowMap: { enabled: shadows }, initTexture: (t) => note(`send ${t}`) }, detectDevice: () => ({}), prepareDaylightDeck() {}, isNetworkError: () => false,
    setupShadows: (o) => note(`flags ${o === deck}`), rigShadowProxies: (r, only) => note(`shadows at once ${r.name} ${only}`), afterFrames: (k, go) => { (async () => { for (let i = 0; i < k; i++) await nextFrame(); go(); })(); },
    compileInScene: async () => { note('programs at once'); }, compileAll: async (r, o) => { o.traverse((x) => { linked.add(x.material.name); }); clock += 3; note('programs'); await sleep(link); note('linked'); },
    inTime: (p, ms = 30000) => Promise.race([p, sleep(ms)]), loadCode: async () => { await sleep(programsAt); if (programsAt === Infinity) throw new Error('lost'); return { kinds }; },
    rigCasterSteps: function* (o) { note(`copies ${o === rig.object}`); for (let i = 0; i < 6; i++) { clock += 2; yield; } return { batches: [new THREE.Mesh()], place: () => { note(`placed on ${state.rig.name}`); if (broken) throw new Error('shape'); } }; },
    compileShadows: async () => { note('shadow programs'); await sleep(shadowLink); note('shadow programs there'); }, firstDraw: { draw: async (o, still) => { note(`first ${still()}`); } },
    avionics: () => avionics, deckFactory: () => (type) => shared[type], screenOptions: () => ({}), bindScreenMaterial: (d) => d.material, panelClock: () => ({}), console: { warn: (...a) => note(`warn ${a.join(' ')}`), log() {} },
  };
  const shared = Object.fromEntries(names.map((k) => [k, { draws: 0, enabled: true, texture: k, material: new THREE.MeshBasicMaterial({ name: `screen ${k}` }), update() { assert.ok(this.enabled, 'a display that stands still is not painted'); clock += 3; this.draws++; painted.push(`${n} ${k}`); } }]));
  before(shared);
  const avionics = sleep(avionicsAt).then(() => ({}));
  const attach = new Function(...Object.keys(env), `${code}; return attachCockpit;`)(...Object.values(env));
  // (what swapAircraft does with a cockpit the simple aircraft has already)
  const swap = () => { state.rig = full; attach(def, full, deck); note('full'); };
  // (another aircraft altogether, with the same displays in it: they are shared)
  const next = () => { full.name = 'next'; state.def = { ...def, id: 'y' }; state.displays = []; state.rig = full; attach(state.def, full, deck); };
  attach(def, rig, deck, true); await settle();
  for (n = 1; n <= frames; n++) {
    clock = Math.max(clock, 1000 + n * 16); at(n, { state, swap, next, cameraRig });
    const go = turn; turn = []; for (const f of go) f();
    for (let i = 0; i < sleeps.length;) if (sleeps[i][0] <= clock) sleeps.splice(i, 1)[0][1](); else i++;
    await settle();
    // the game's own frame: it paints what runs, then draws
    let shown = state.rig.object === deck.parent; for (let p = deck; p; p = p.parent) shown &&= p.visible;
    if (shown) for (const { display } of state.displays) if (display.enabled !== false && !display.draws) display.update();
    seen.push({ n, shown, off: state.displays.filter(({ display }) => display.enabled === false).length, blank: shown ? names.filter((k) => !shared[k].draws).length : 0 });
  }
  return { log, seen, state, shared, painted, linked, rig, full, first: seen.find((f) => f.shown)?.n ?? 0, blank: seen.filter((f) => f.blank).length, off: Object.values(shared).filter((d) => d.enabled === false).length };
}
const has = (r, what) => r.log.some((l) => l.slice(l.indexOf(' ') + 1) === what), when = (r, what) => +(r.log.find((l) => l.slice(l.indexOf(' ') + 1) === what)?.split(' ')[0] ?? NaN);

{   // as it should go: everything done, nothing seen before it is
  const r = await flight();
  assert.ok(has(r, 'flags true') && r.state.cockpitGen === 2 && has(r, 'copies true') && has(r, 'warm now') && has(r, 'first true') && !has(r, 'programs at once') && !r.log.some((l) => /at once|warn/.test(l)), r.log.join('\n'));
  assert.equal(r.linked.size, 7 + 4, 'every kind of material is asked for, those of the displays too');
  assert.ok(r.log.filter((l) => l.endsWith(' programs')).length > 3 && new Set(r.log.filter((l) => l.endsWith(' programs')).map((l) => l.split(' ')[0])).size > 1, 'over several frames');
  assert.ok(when(r, 'shadow programs there') <= when(r, 'placed on simple') && when(r, 'shadow programs there') > when(r, 'shadow programs'), 'the shadow copies take over when their programs are linked');
  assert.ok(r.painted.length === 4 && r.painted.every((p) => +p.split(' ')[0] <= r.first) && ['left', 'right', 'centre', 'clock'].every((k) => when(r, `send ${k}`) <= r.first), `painted and sent up before it shows (frame ${r.first}): ${r.painted}`);
  assert.ok(r.first > 0 && r.first < 30 && r.blank === 0 && r.off === 0);
}
{   // the switch: as before, all of it in the frame it came in
  const r = await flight({ steps: false });
  assert.ok(has(r, 'flags true') && has(r, 'shadows at once simple true') && has(r, 'programs at once') && !has(r, 'copies true') && r.state.cockpitGen === 2 && r.off === 0 && r.first > 0);
}
// the full aircraft takes a held cockpit over from the simple one, in any frame, and with the displays' code late as well: they run, and nothing is laid on the one that left
for (const avionicsAt of [0, 200]) for (let f = 1; f < 24; f++) {
  const r = await flight({ avionicsAt, at: (n, { swap }) => { if (n === f) swap(); } });
  assert.ok(r.off === 0 && r.state.displays.length === 4 && r.seen.at(-1).shown && r.seen.at(-1).blank === 0, `taken over in frame ${f}, displays' code after ${avionicsAt} ms: ${r.off} of ${r.state.displays.length} off, seen ${r.seen.at(-1).shown}`);
  assert.ok(!has(r, 'placed on full'), 'the copies made for the simple aircraft are dropped');
  const last = r.log.findLastIndex((l) => l.endsWith(' programs')); assert.ok(last < 0 || +r.log[last].split(' ')[0] <= f, 'and no more of its programs are asked for');
}
// what does not come: after four seconds it is shown as it is, and what is not painted yet is painted in that frame
for (const [what, o] of Object.entries({ 'displays\' code after 5 s': { avionicsAt: 5000 }, 'program list after 6 s': { programsAt: 6000 }, 'program list lost': { programsAt: Infinity }, 'shadow programs never': { shadowLink: 1e9 } })) {
  const r = await flight({ ...o, frames: 420 });
  assert.ok(r.first > 0 && r.first <= 255 && r.off === 0 && r.seen.at(-1).blank === 0, `${what}: shown in frame ${r.first}, ${r.off} off`);
  const bound = r.seen.find((s) => s.n >= r.first && s.off); assert.ok(!bound, `${what}: a display stands still in frame ${bound?.n} in front of the player`);
  if (what.startsWith('program')) assert.ok(when(r, 'programs at once') < 110 && r.first < 150, `${what}: all programs at once after a second and a half, not in the frame that shows it: ${when(r, 'programs at once')}, ${r.first}`);
}
{   // nothing that is new to the card while the driver is still at the programs: neither the shadow copies nor the displays, whichever is slow
  const frameOf = (l) => +l.split(' ')[0], last = (r, what) => r.log.findLastIndex((l) => l.slice(l.indexOf(' ') + 1) === what), firstOf = (r, test) => r.log.findIndex((l) => test(l.slice(l.indexOf(' ') + 1)));
  for (const o of [{}, { link: 800 }, { link: 800, shadowLink: 5 }, { shadowLink: 1200 }, { link: 2500, shadowLink: 2500 }]) {
    const r = await flight({ ...o, frames: 300 }), done = last(r, 'linked'), what = JSON.stringify(o);
    assert.ok(done > 0 && firstOf(r, (l) => l.startsWith('placed')) > done && firstOf(r, (l) => l.startsWith('send')) > done && r.painted.every((p) => frameOf(p) >= frameOf(r.log[done])), `${what}: ${r.log.join(' | ')}`);
    assert.ok(firstOf(r, (l) => l.startsWith('placed')) > last(r, 'shadow programs there') && r.blank === 0 && r.off === 0 && r.first > 0 && r.first < 255, `${what}: shown in frame ${r.first}`);
  }
  // shadow programs that take longer than anybody waits: the cockpit is there, the copies follow when they can, and after half a minute as they are
  const slow = await flight({ shadowLink: 3000, frames: 400 }); assert.ok(slow.first > 95 && slow.first < 130 && when(slow, 'placed on simple') > slow.first && when(slow, 'placed on simple') >= when(slow, 'shadow programs there') && slow.blank === 0 && slow.off === 0, `shown in ${slow.first}, copies in ${when(slow, 'placed on simple')}`);
  const never = await flight({ shadowLink: 1e9, frames: 2100 }); assert.ok(never.first < 130 && when(never, 'placed on simple') > 1870 && when(never, 'placed on simple') < 1960, `never: placed in frame ${when(never, 'placed on simple')}`);
  const gone = await flight({ shadowLink: 3000, frames: 400, at: (n, { swap }) => { if (n === 150) swap(); } }); assert.ok(gone.first < 130 && !gone.log.some((l) => / placed on /.test(l)) && gone.seen.at(-1).shown, 'the full aircraft came after it showed and before the copies: they are dropped');
  const bad = await flight({ broken: true }); assert.ok(bad.first > 0 && bad.off === 0 && bad.blank === 0 && bad.log.some((l) => / warn \[app\] shadow copies/.test(l)), 'copies that fail are told, the cockpit comes all the same');
}
{   // the limit ends in the middle of the painting
  for (const late of [3930, 3950, 3970, 3990]) { const r = await flight({ avionicsAt: late, frames: 300 }); assert.ok(r.off === 0 && !r.seen.some((s) => s.shown && s.off), `displays' code after ${late} ms`); }
}
{   // the player looks outside and back in meanwhile; another aircraft altogether; a display that the last aircraft left standing still
  const r = await flight({ at: (n, { cameraRig, state }) => { if (n === 4 || n === 9) { cameraRig.view = n === 4 ? 'exterior' : 'cockpit'; state.rig.setView(cameraRig.view); } } });
  assert.ok(r.off === 0 && r.first > 0 && has(r, 'placed on simple') && r.blank === 0);
  for (let f = 1; f < 20; f++) { for (const avionicsAt of [0, 200]) { const other = await flight({ avionicsAt, at: (n, { next }) => { if (n === f) next(); } }); assert.ok(!has(other, 'placed on next') && other.off === 0 && other.state.displays.length === 4 && other.seen.at(-1).blank === 0, `another aircraft in frame ${f}: ${other.off} shared displays off`); } }
  const left = await flight({ before: (d) => { d.left.enabled = false; d.left.draws = 3; } }); assert.ok(left.off === 0 && !left.painted.some((p) => p.endsWith('left')), 'one that has its picture runs on and is not painted again');
  const slow = await flight({ link: 800 }); assert.ok(slow.first > 50 && slow.first < 70, `not shown before the driver has its programs: frame ${slow.first}`);
  const dark = await flight({ shadows: false }); assert.ok(has(dark, 'shadows at once simple true') && !has(dark, 'copies true') && dark.blank === 0, 'no shadows: nothing to lay down');
}
assert.match(cut('const loadCockpit = async () => {', 'attachCockpit(def, rig, g.scene, true);'), /if \(inSteps && state\.readyAt && !backend\.isNode\) programKinds\(\)\.catch\(\(\) => \{\}\);[\s\S]*const g = await loadingDeck;/, 'the list of programs is asked for with the cockpit, not after it');
assert.match(main, /if \(cpu > 50 \|\| firstDraw\?\.busy\) fpsHitch = true;/, 'its frames say nothing about how many pixels the card can draw');
console.log('ok cockpit-steps');
