// A change of quality in flight (src/core/program-switch.js): the other programs are linked and used once while the picture
// goes on with the present ones, a few a tick, and nothing of the change is left behind between the ticks.
//   node tests/program-switch.test.mjs
import * as THREE from 'three';
import { kinds, linkAhead } from '../src/core/program-switch.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `: ${info}` : ''}`); };
const box = new THREE.BoxGeometry();

/** Programs as three keeps them: found by a key in which the shadows and the defines are, one map a material. */
function fake({ linkTicks = 3 } = {}) {
  const props = new Map(), programs = [], state = { ticks: 0, compiled: 0, longest: 0 };
  let clock = 0, target = null, tick = 0;
  const get = (m) => { if (!props.has(m)) props.set(m, { programs: new Map(), current: null }); return props.get(m); };
  const renderer = {
    isWebGLRenderer: true, shadowMap: { enabled: true }, info: { programs }, getRenderTarget: () => target, setRenderTarget: (t) => { target = t; },
    compile(obj, camera, scene) {
      let casts = false; scene.traverseVisible((o) => { if (o.isLight && o.castShadow) casts = true; });
      obj.traverse((o) => { if (!o.material) return; const m = o.material, key = `${m.type} ${!!o.isInstancedMesh} ${renderer.shadowMap.enabled && casts} ${m.defines?.SF_WATER}`, p = get(m);
        if (!p.programs.has(key)) { const born = state.ticks; let q = programs.find((x) => x.key === key); if (!q) programs.push(q = { key, program: {}, isReady: () => state.ticks >= born + linkTicks }); p.programs.set(key, q); clock += 1; tick += 1; state.longest = Math.max(state.longest, tick); }
        p.current = p.programs.get(key).key; state.compiled++; });
    },
  };
  return { renderer, state, get, wait: async () => { state.ticks++; tick = 0; }, now: () => clock };
}
function world() {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(); sun.castShadow = true;
  const land = new THREE.MeshStandardMaterial(); land.defines = { SF_WATER: 1 };
  const house = new THREE.MeshLambertMaterial(), sign = new THREE.MeshBasicMaterial(), hidden = new THREE.Mesh(box, new THREE.MeshPhongMaterial()); hidden.visible = false;
  const many = new THREE.InstancedMesh(box, house, 2), one = new THREE.Mesh(box, house); one.castShadow = many.castShadow = true;
  scene.add(sun, new THREE.Mesh(box, land), one, new THREE.Mesh(box, house), new THREE.Mesh(box.clone(), sign), new THREE.Mesh(box, sign), many, hidden);
  return { scene, sun, land, house, sign, mats: [land, house, sign, hidden.material] };
}
const change = (r, w) => { let was; return {
  on(some) { was = [r.shadowMap.enabled, w.sun.castShadow, []]; r.shadowMap.enabled = w.sun.castShadow = false; for (const o of some) if (o.material.defines?.SF_WATER === 1) { was[2].push(o.material); o.material.defines.SF_WATER = 0; } },
  off() { r.shadowMap.enabled = was[0]; w.sun.castShadow = was[1]; for (const m of was[2]) m.defines.SF_WATER = 1; } }; };

{
  const w = world(), list = kinds(w.scene);
  check('one object for each program: the same material twice only where the object is of another kind', list.length === 6 && new Set(list.map((o) => o.material)).size === 4, list.length);
  const two = new THREE.Mesh(box, [w.house, w.sign]), l2 = kinds(new THREE.Group().add(two));
  check('a mesh with two materials: seen once with each, itself unchanged', l2.length === 2 && l2[0].material === w.house && l2[1].material === w.sign && Array.isArray(two.material) && l2[1].isMesh);
}
{
  const f = fake(), w = world(), r = f.renderer;
  r.compile(w.scene, null, w.scene);
  const before = new Map(w.mats.map((m) => [m, f.get(m).current])), left = [];
  let used = 0, readyAtUse = true;
  const wait = async () => { left.push(r.shadowMap.enabled && w.sun.castShadow && w.land.defines.SF_WATER === 1 && w.mats.every((m) => f.get(m).current === before.get(m))); await f.wait(); };
  const out = await linkAhead({ renderer: r, scene: w.scene, camera: null, ...change(r, w), wait, now: f.now, use: async () => { used++; readyAtUse &&= r.info.programs.every((p) => p.isReady()); } });
  check('between the ticks everything is as it was, and every material has its present program', left.length > 2 && left.every(Boolean), `${left.filter(Boolean).length} of ${left.length}`);
  check('the other programs are linked before they are used', used >= 1 && readyAtUse && out.programs > 0, JSON.stringify(out));
  // the change itself: what the next frame asks for is there
  const n = r.info.programs.length, own = w.mats.map((m) => f.get(m).programs.size);
  r.shadowMap.enabled = w.sun.castShadow = false; w.land.defines.SF_WATER = 0;
  r.compile(w.scene, null, w.scene);
  check('the frame after the change finds every program', r.info.programs.length === n && w.mats.every((m, i) => f.get(m).programs.size === own[i]), `${n} programs`);
}
{
  const f = fake(), w = world(), r = f.renderer;
  for (let i = 0; i < 60; i++) { const m = new THREE.MeshStandardMaterial(); m.defines = { SF_WATER: 1, ['A' + i]: 1 }; m.type = 'T' + i; w.scene.add(new THREE.Mesh(box, m)); }
  r.compile(w.scene, null, w.scene); f.state.longest = 0; await f.wait();
  await linkAhead({ renderer: r, scene: w.scene, camera: null, ...change(r, w), wait: f.wait, now: f.now });
  check('sixty materials: a few begun a tick', f.state.longest > 0 && f.state.longest <= 12, f.state.longest);
  // (without parallel linking every program holds the page up: here one costs more than a tick has)
  const g = fake(), w2 = world(); g.renderer.extensions = { has: () => false }; let t = 0; const slow = g.renderer.compile; g.renderer.compile = (...a) => { const n = g.renderer.info.programs.length; slow(...a); t += 40 * (g.renderer.info.programs.length - n); };
  for (let i = 0; i < 20; i++) { const m = new THREE.MeshStandardMaterial(); m.type = 'S' + i; w2.scene.add(new THREE.Mesh(box, m)); }
  g.renderer.compile(w2.scene, null, w2.scene); g.state.longest = 0; await g.wait();
  await linkAhead({ renderer: g.renderer, scene: w2.scene, camera: null, ...change(g.renderer, w2), wait: g.wait, now: () => t });
  check('a browser that links while the page waits: one object a tick', g.state.longest > 0 && g.state.longest <= 2, g.state.longest);
  const q = fake(), w3 = world(); q.renderer.extensions = { has: () => false };   // (asking costs nothing there, only the wait for the answer does)
  for (let i = 0; i < 20; i++) { const m = new THREE.MeshStandardMaterial(); m.type = 'S' + i; w3.scene.add(new THREE.Mesh(box, m)); }
  q.renderer.compile(w3.scene, null, w3.scene); q.state.longest = 0; await q.wait();
  await linkAhead({ renderer: q.renderer, scene: w3.scene, camera: null, ...change(q.renderer, w3), wait: q.wait, now: () => 0 });
  check('... also where asking returns at once', q.state.longest > 0 && q.state.longest <= 2, q.state.longest);
  const h = fake(), w4 = world(); h.renderer.extensions = { has: () => false };   // (three hundred materials that share four programs)
  for (let i = 0; i < 300; i++) w4.scene.add(new THREE.Mesh(box, new THREE.MeshStandardMaterial()));
  h.renderer.compile(w4.scene, null, w4.scene); const t0 = h.state.ticks;
  await linkAhead({ renderer: h.renderer, scene: w4.scene, camera: null, ...change(h.renderer, w4), wait: h.wait, now: () => 0 });
  check('... and what needs no new program costs no tick', h.state.ticks - t0 < 40, h.state.ticks - t0);
}
{
  const f = fake(), w = world(), r = f.renderer;
  let k = 0, late = null;
  r.compile(w.scene, null, w.scene);
  await linkAhead({ renderer: r, scene: w.scene, camera: null, ...change(r, w), now: f.now, wait: async () => { await f.wait(); if (++k === 3) { late = new THREE.MeshPhysicalMaterial(); late.type = 'late'; w.scene.add(new THREE.Mesh(box, late)); r.compile(w.scene, null, w.scene); } } });
  check('what streamed in meanwhile is linked for both', f.get(late).programs.size === 2, f.get(late).programs.size);
}
{
  const f = fake(), w = world(), r = f.renderer;
  r.compile(w.scene, null, w.scene);
  const n = r.info.programs.length, out = await linkAhead({ renderer: r, scene: w.scene, camera: null, ...change(r, w), wait: f.wait, now: f.now, still: () => false });
  check('changed back at once: nothing is linked', r.info.programs.length === n && out.passes === 0);
  let clock = 0; const never = fake({ linkTicks: Infinity }), w2 = world();
  never.renderer.compile(w2.scene, null, w2.scene);
  await linkAhead({ renderer: never.renderer, scene: w2.scene, camera: null, ...change(never.renderer, w2), wait: async (ms) => { clock += ms; }, now: () => clock, most: 500 });
  check('a driver that never answers does not hold the change for ever', clock >= 500 && clock < 1200, clock);
}
{
  // three counts the changes of a scene's lights and looks every lit material's program up again after one: the drawn scene's count stays as it is
  const f = fake(), w = world(), r = f.renderer, plain = r.compile, at = new Set(); r.compile(w.scene, null, w.scene);
  r.compile = (o, c, s) => { if (!r.shadowMap.enabled) at.add(s); plain(o, c, s); };
  await linkAhead({ renderer: r, scene: w.scene, camera: null, ...change(r, w), wait: f.wait, now: f.now });
  check('the change is looked at through another scene', at.size > 0 && !at.has(w.scene), at.size);
  // a part that only the common draw shows: its own program for the view is not wanted, wherever the batch stands in the list
  const part = new THREE.Mesh(box, w.house), alone = new THREE.Mesh(box, w.house), root = new THREE.Group(), batch = new THREE.BatchedMesh(2, 100, 100, w.house); part.castShadow = alone.castShadow = true; batch.settled = () => [part];
  root.add(part, alone, batch);
  const list = kinds(root), of = (m) => list.find((o) => o === m || Object.getPrototypeOf(o) === m);
  check('a part of the common draw: only for its shadow', list.length === 3 && of(part)?.userData.shadowProxy === true && of(part).castShadow && !part.userData.shadowProxy && of(alone) === alone, list.length);
}
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('program-switch: all passed');
