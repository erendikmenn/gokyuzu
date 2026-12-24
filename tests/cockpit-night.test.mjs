// A cockpit at night (src/aircraft/cockpit-night.js): its lamps are a term in its own materials, on night pages alone; by day neither the
// materials nor the host's light change.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { batchParts, movingParts } from '../src/aircraft/cockpit-parts.js';
import { cabinLight, nightCockpit, nightCode } from '../src/aircraft/cockpit-night.js';
import { NIGHT as F4 } from '../src/aircraft/f4/night.js';
import { NIGHT as NF5 } from '../src/aircraft/nf5/night.js';
import { NIGHT as KAAN } from '../src/aircraft/kaan/night.js';
import { NIGHT as F35 } from '../src/aircraft/f35/night.js';
import { NIGHT as B737 } from '../src/aircraft/b737/night.js';
import { NIGHT as A320 } from '../src/aircraft/a320neo/night.js';
import { NIGHT as F22 } from '../src/aircraft/f22/night.js';
import { nightOf, nightVeil } from '../src/avionics/core.js';
import { createAirshowRig } from '../src/aircraft/airshow-rig.js';

const PLAIN = THREE.Material.prototype, LOOKS = { f4: F4, nf5: NF5, kaan: KAAN, f35: F35, f22: F22, b737: B737, a320neo: A320 };
const compiled = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh; };
function cockpit(print = 'ck_baked') {
  const cabin = new THREE.Group(), map = new THREE.Texture(), std = (name, o) => new THREE.MeshStandardMaterial({ name, map, ...o });
  const mats = { panel: std(print), crew: std('crew'), bare: std('solid', { map: null }), glass: std('gauge_glass', { transparent: true }), screen: new THREE.MeshBasicMaterial({ name: 'screen', map }) };
  for (const [name, m] of [['ck_main', mats.panel], ['stick', mats.panel], ['throttle', mats.panel], ['arm', mats.crew], ['frame', mats.bare], ['glass', mats.glass], ['screen_instruments', mats.screen]]) { const o = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), m); o.name = name; cabin.add(o); }
  const object = new THREE.Group(); object.add(cabin); return { cabin, mats, rig: { object, eye: { pilot: new THREE.Vector3(.1, 1.2, -5) } } };
}

test('by day: no material touched, the light as it always was', () => {
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), calls = main.split('\n').filter((l) => l.includes('nightCockpit'));
  assert.equal(calls.length, 1); assert.match(calls[0], /^\s*if \(state\.night && NIGHTFX\.cockpit && !backend\.isNode\) rig\.nightCockpit\?\.\(/);
  assert.ok(main.indexOf('rig.nightCockpit?.(cockpitScene)') < main.indexOf('rig.attachCockpit(cockpitScene)'), 'before the moving parts are joined');
  for (const look of Object.values(LOOKS)) for (const own of [false, true]) {
    const light = new THREE.PointLight(0xfff0dc, 0, 3.5, 2), was = light.clone(); light.position.set(1, 2, 3);
    cabinLight(light, 0, true, { pilot: new THREE.Vector3() }, look.fill, own); assert.equal(light.intensity, 2.5);
    assert.ok(light.color.equals(was.color)); assert.equal(light.distance, 3.5); assert.deepEqual(light.position.toArray(), [1, 2, 3]);
    cabinLight(light, 0, false, { pilot: new THREE.Vector3() }, look.fill, own); assert.equal(light.intensity, 0);
  }
});

test('at night the materials carry the lamps and the scene\'s light is out: no glint on the canopy', () => {
  for (const [id, look] of Object.entries(LOOKS)) {
    const { cabin, mats, rig } = cockpit(look.print), burn = nightCockpit(cabin, rig, look), sh = compiled(mats.panel), crew = compiled(mats.crew), bare = compiled(mats.bare);
    for (const m of [mats.glass, mats.screen]) assert.equal(m.onBeforeCompile, PLAIN.onBeforeCompile, 'glass and displays keep their own');
    assert.match(sh.fragmentShader, /totalEmissiveRadiance \+= diffuseColor\.rgb \* ckLight \* uCkNight/); if (look.ink) assert.match(sh.vertexShader, /vCkInk = [12](\.\d+)?;/);
    for (const s of [crew, bare]) { assert.match(s.fragmentShader, /ckLight \* uCkNight/); assert.doesNotMatch(s.fragmentShader, /vCkInk|vMapUv/, 'lit, without lettering or a texture of its own'); }
    assert.notEqual(mats.panel.customProgramCacheKey(), mats.crew.customProgramCacheKey()); assert.ok(mats.panel.customProgramCacheKey().includes(id));
    burn(.7); assert.equal(sh.uniforms.uCkNight.value, .7); assert.equal(crew.uniforms.uCkNight, sh.uniforms.uCkNight);
    const light = new THREE.PointLight(0xfff0dc, 0, 3.5, 2); cabinLight(light, 1, true, rig.eye, look.fill, true); assert.ok(Math.abs(light.intensity) < 1e-9);
    cabinLight(light, 1, true, rig.eye, look.fill, false); assert.ok(light.intensity > 0 && light.intensity < .3, 'without the shader: the bounce alone');
  }
});

test('metres from the pilot\'s eye, far from the map\'s origin; the full model takes the cockpit over from the stand-in', () => {
  const { cabin, mats, rig } = cockpit(), burn = nightCockpit(cabin, rig, F4), sh = compiled(mats.panel), key = mats.panel.customProgramCacheKey(), compile = mats.panel.onBeforeCompile;
  const check = (r) => {
    r.object.position.set(-312000, 4100, 287000); r.object.rotation.set(.3, 2, -.7); r.object.updateMatrixWorld(true);
    const cam = new THREE.PerspectiveCamera(), at = new THREE.Vector3(.2, -.4, -.66); cam.position.copy(r.eye.pilot).applyMatrix4(r.object.matrixWorld); cam.quaternion.copy(r.object.quaternion); cam.updateMatrixWorld(true);
    mats.panel.onBeforeRender(null, null, cam);
    const seen = at.clone().add(r.eye.pilot).applyMatrix4(r.object.matrixWorld).applyMatrix4(cam.matrixWorldInverse); assert.ok(seen.applyMatrix4(sh.uniforms.uCkView.value).distanceTo(at) < 1e-6);
  };
  check(rig);
  const full = { object: new THREE.Group(), eye: { pilot: new THREE.Vector3(.1, 1.25, -5.1) } }, again = nightCockpit(cabin, full, F4);
  assert.equal(mats.panel.onBeforeCompile, compile, 'patched once'); assert.equal(mats.panel.customProgramCacheKey(), key); check(full); again(1); assert.equal(sh.uniforms.uCkNight.value, 1); burn(0); assert.equal(sh.uniforms.uCkNight.value, 0);
  // the joined moving parts have a twin of the material: the same program, and the same place
  const parts = batchParts(cabin, movingParts(cabin, ['stick', 'throttle'])), twin = parts.meshes.find((m) => m.name === 'moving_ck_baked').material;
  assert.equal(twin.onBeforeRender, mats.panel.onBeforeRender); assert.equal(twin.onBeforeCompile, compile);
});

test('the lamps hang where they say: in the cabin, under the eye or beside it; every box in the atlas is one', () => {
  for (const look of Object.values(LOOKS)) {
    for (const l of [...look.lamps, look.fill]) for (const p of [l.from ?? l.at, l.to ?? l.from ?? l.at]) {
      const mid = look.fill.at[0], [half, top] = mid ? [1, .55] : [.5, .1];      // (two seats abreast: the deck's middle, and an overhead panel)
      assert.ok(Math.abs(p[0] - mid) < half && p[1] > -.6 && p[1] < top && p[2] > -.8 && p[2] < .4, JSON.stringify(p));
    }
    for (const r of [...['plates', 'sheets', 'captions', 'signals'].flatMap((k) => look.ink?.[k] ?? []), ...(look.dark ?? []), ...(look.quiet ?? [])]) assert.ok((r.length === 4 || (r.length === 5 && r[4] > 0 && r[4] < 4)) && r[0] < r[2] && r[1] < r[3] && r.slice(0, 4).every((v) => v >= -.01 && v <= 1.01), JSON.stringify(r));
    const code = nightCode(look, true); for (const part of Object.values(code)) assert.doesNotMatch(part, /NaN|undefined|\[object/);
  }
});

test('the short sum of the lamps is the plain one: each lamp by itself, at places and normals all over the cabin', async () => {
  const { NIGHT: UH60 } = await import('../src/aircraft/uh60/night.js');
  const clamp = (x, a, b) => Math.min(Math.max(x, a), b), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // lamp by lamp, as the look describes it
  const plain = (lamps, P, M) => lamps.reduce((sum, { from, to = from, down = [0, -1, 0], color, power, size = .1, both = false, mid = 0, spot = null }) => {
    const fold = both && P[0] < mid, q = fold ? [2 * mid - P[0], P[1], P[2]] : P, n = fold ? [-M[0], M[1], M[2]] : M, d = [0, 1, 2].map((i) => clamp(q[i], Math.min(from[i], to[i]), Math.max(from[i], to[i])) - q[i]);
    const r = dot(d, d) + 1e-5, l = d.map((x) => x / Math.sqrt(r)), c = -dot(l, down) / Math.hypot(...down), t = spot && clamp((c - spot[0]) / (spot[1] - spot[0]), 0, 1);
    return sum.map((x, i) => x + color[i] * power * Math.max(dot(n, l), 0) * (spot ? t * t * (3 - 2 * t) : Math.max(c, 0)) / (r + size * size));
  }, [0, 0, 0]);
  // the shader's own lines, read as JavaScript
  const short = (lamps) => {
    const code = nightCode({ id: 'x', lamps }, false).light, body = code.slice(code.indexOf('float ckS0'), code.indexOf('vec3 ckLight')).replace(/\bfloat /g, 'let '), sums = [...code.match(/vec3 ckLight = (.*);/)[1].matchAll(/ckS(\d) \* vec3\( (.*?) \)/g)].map((m) => m[2].split(',').map(Number));
    const run = new Function('ckP', 'ckM', 'clamp', 'max', 'abs', 'inversesqrt', 'smoothstep', `${body}\nreturn [ ${sums.map((_, i) => `ckS${i}`)} ];`), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    return ([x, y, z], [a, b, c]) => run({ x, y, z }, { x: a, y: b, z: c }, clamp, Math.max, Math.abs, (v) => 1 / Math.sqrt(v), smooth).reduce((sum, s, i) => sum.map((v, k) => v + s * sums[i][k]), [0, 0, 0]);
  };
  let seed = 11; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
  for (const [id, look] of Object.entries({ ...LOOKS, uh60: UH60 })) {
    const sum = short(look.lamps); let lit = 0;
    for (let i = 0; i < 3000; i++) {
      const P = [rnd(-1.6, 1.6), rnd(-1, .6), rnd(-1, .5)], v = [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], k = Math.hypot(...v), M = v.map((x) => x / k), a = plain(look.lamps, P, M), b = sum(P, M); lit += a[1] > 1e-3;
      for (const c of [0, 1, 2]) assert.ok(Math.abs(a[c] - b[c]) < 1e-5 + 1e-3 * a[c], `${id} at ${P}: ${a} is ${b}`);
    }
    assert.ok(lit > 300, id);
  }
  // both edges of the print, whichever kind of panel the aircraft has: some triangles of the 737 cross a box's edge
  for (const look of [F4, F22, B737]) assert.match(nightCode(look, true).light, /vec2 ckRim = vCkInk < 1\.5 \? vec2\([^?:]*\) : vec2\(/);
});

test('the place in the cabin is worked out once for a picture, not for every part drawn', () => {
  const { cabin, mats, rig } = cockpit(); nightCockpit(cabin, rig, F4); const sh = compiled(mats.panel), cam = new THREE.PerspectiveCamera(), renderer = { info: { render: { frame: 1 } } }, at = () => sh.uniforms.uCkView.value.elements[12];
  rig.object.updateMatrixWorld(true); mats.panel.onBeforeRender(renderer, null, cam); const first = at(); cam.position.x = 5; cam.updateMatrixWorld(true);
  mats.crew.onBeforeRender(renderer, null, cam); assert.equal(at(), first, 'the same picture'); renderer.info.render.frame = 2; mats.crew.onBeforeRender(renderer, null, cam); assert.ok(Math.abs(at() - first - 5) < 1e-9, 'the next one');
  const full = { object: new THREE.Group(), eye: { pilot: new THREE.Vector3(1.1, 1.2, -5) } }; nightCockpit(cabin, full, F4); mats.panel.onBeforeRender(renderer, null, cam); assert.ok(Math.abs(at() - first - 4) < 1e-9, 'another aircraft around it in the same picture');
});

test('a material with a colour of its own at night, lettering brighter or weaker than the rest', () => {
  const glow = nightCode(F35, false, 'glow'), other = nightCode(F35, false, 'shell'); assert.match(glow.light, /mix\( totalEmissiveRadiance, vec3\(/); assert.doesNotMatch(other.light, /mix\( totalEmissiveRadiance/);
  assert.match(nightCode(B737, true).vertex, /vCkInk = 2\.075;/, '1.6 times as bright: an eighth of the difference above its kind'); assert.match(nightCode(B737, true).light, /1\.0 \+ 8\.0 \* \( vCkInk - floor\( vCkInk \+ 0\.5 \) \)/);
  assert.match(nightCode(A320, true).light, /vMapUv.*totalEmissiveRadiance \*= 1\.0 - 0\.9 \* uCkNight/); assert.doesNotMatch(nightCode(A320, false).light, /vMapUv/);
});

test('F-4: the consoles have an edge of their own for their small print, and their figures its red; the panels in front keep theirs', () => {
  const { light, vertex } = nightCode(F4, true), [box] = F4.ink.sheets, edge = (list) => `vec2\\( ${list[0]}, `, on = (u, v) => [...F4.ink.plates, ...F4.ink.sheets].filter((b) => u > b[0] && u < b[2] && v > b[1] && v < b[3]);
  assert.match(light, new RegExp(`vCkInk < 1\\.5 \\? ${edge([.07])}.* : ${edge(F4.ink.grey)}`)); assert.ok(F4.ink.grey[0] > .06 && F4.ink.grey[1] < .3, 'above the paint of the frames, below that of the plates');
  const [, ratio, red, blue, green] = light.match(/vCkInk > 1\.5 && diffuseColor\.r > ([\d.]+) \* diffuseColor\.g \) ckBack = max\( ckBack, clamp\( min\( ([\d.]+) \* diffuseColor\.r - ([\d.]+) \* diffuseColor\.b, ([\d.]+) \* diffuseColor\.g \)/).map(Number), burns = (r, g, b) => (r > ratio * g ? Math.max(0, Math.min(red * r - blue * b, green * g, 1)) : 0);
  // (colours read from the atlas as it is packed: a figure and the parts of N, the point and the 7 that came out yellowish; then grey paint, the yellow and the red of the warning stripes, a frame with red in it)
  for (const c of [[.28, .064, .028], [.259, .105, .055], [.137, .079, .021], [.118, .065, .016], [.068, .033, .006]]) assert.ok(burns(...c) >= c[0], `the figure's ${c}`); for (const c of [[.09, .07, .07], [.19, .131, .017], [.07, .0035, .0035], [.064, .029, .022]]) assert.ok(burns(...c) < .06, `not a figure: ${c}`);
  assert.match(light, /if \( vCkInk < 1\.5 \) totalEmissiveRadiance \+= .*ckRed/); assert.match(vertex, /vCkInk = 2\.0125;/);
  assert.deepEqual([on(.6, .05), on(.6, .15)], [[box], [box]], 'left and right console'); assert.ok(on(.2, .1).every((b) => F4.ink.plates.includes(b)), 'the main panel');
  for (const look of [B737, A320, KAAN, F35]) assert.doesNotMatch(nightCode(look, true).light, /ckRed/);
});

test('displays: by day the veil draws nothing; at night sky, ground and map stay under the figures', () => {
  const calls = [], g = { set fillStyle(v) { calls.push(v); }, fillRect: (...a) => calls.push(a) };
  for (const world of [null, {}, { environment: { night: 0 } }]) nightVeil(g, world, .6, 0, 0, 10, 10); assert.deepEqual(calls, []);
  nightVeil(g, { environment: { night: 1 } }, .6, 0, 0, 10, 10); assert.deepEqual(calls, ['rgba(0,0,0,0.600)', [0, 0, 10, 10]]);
  assert.equal(nightOf(undefined), 0); assert.equal(nightOf({ environment: { night: 3 } }), 1);
  const src = (f) => fs.readFileSync(new URL('../src/avionics/' + f, import.meta.url), 'utf8');
  for (const f of ['airshow.js', 'f35.js', 'f22.js']) assert.match(src(f), /nightOf\((ctx\.)?world\) \? 'night' : 'dark'/, f); assert.match(src('uh60.js'), /night \? 'night' : 'chart'/);
});

test('KAAN and the F-35 (airshow-rig.js): by day the host\'s light as before; at night out, with their own lamps', () => {
  const lit = (lamps, night) => {
    const scene = new THREE.Group(); for (const name of ['eye_pilot', 'contact_nose', 'contact_main_L', 'contact_main_R']) { const o = new THREE.Group(); o.name = name; o.position.set(0, 1, -6); scene.add(o); }
    const rig = createAirshowRig(scene, { id: 'x', bounds: { length: 20, span: 14, height: 5, radius: 12 }, night: lamps }), { cabin } = cockpit('placards'); cabin.name = 'interior';
    if (lamps) rig.nightCockpit(cabin); rig.attachCockpit(cabin); rig.setView('cockpit'); const light = new THREE.PointLight(0xffffff, 0, 3.5, 2); rig.illuminateCockpit(light, night); return light;
  };
  const was = lit(null, 0), day = lit(KAAN, 0); assert.equal(day.intensity, was.intensity); assert.ok(day.color.equals(was.color)); assert.deepEqual(day.position.toArray(), was.position.toArray());
  assert.ok(lit(null, 1).intensity > 1 && lit(KAAN, 1).intensity === 0);
});
