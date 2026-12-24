// An aircraft seen from outside at night (src/aircraft/night-skin.js): the day's materials are not touched, its own lamps go out with the
// aircraft's lights, the city lights it from below and the sea does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import * as f16 from '../src/aircraft/f16/model.js';
import * as f4 from '../src/aircraft/f4/model.js';
import * as f35 from '../src/aircraft/f35/model.js';
import * as kaan from '../src/aircraft/kaan/model.js';
import * as f22 from '../src/aircraft/f22/model.js';
import * as nf5 from '../src/aircraft/nf5/model.js';
import * as a320neo from '../src/aircraft/a320neo/model.js';
import * as b737rig from '../src/aircraft/b737/model.js';
import * as b737night from '../src/aircraft/b737/night.js';
import { AIR, FIELD, REAR, SMALL, nightAir, nightCoat, nightSkin } from '../src/aircraft/night-skin.js';
import { groundLight, loadNightGround } from '../src/world-sf/night_ground.js';
import { graftLod } from '../src/app/aircraft-lod.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';
import { readGlb } from '../tools/assets/lib/glb.mjs';

setShadowRenderer({ shadowMap: { enabled: true, render() {} } });

const ink = new Proxy({}, { get: (_, k) => (/Gradient$|ImageData$/.test(String(k)) ? () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink }), createElementNS: () => ({ style: {} }) };
const OF = (type) => new RegExp(`^night-${type}(-\\d+)?$`);      // (-0, -1: the lamp that reaches this material, where a type has more than one)
const PLAIN = THREE.Material.prototype, TYPES = { f16, f4, f35, kaan, f22, nf5, a320neo, b737: { ...b737rig, ...b737night } }, JOIN = { f16: 2, f4: 2 };
const NOZZLES = { f16: 1, f35: 1, f4: 2, kaan: 2, nf5: 2 };      // (that glow by this file; the F-22 has plates of its own, an airliner none)

/** The nodes of the file, each mesh a small box with a material of the right name (one object per name, as the loader gives them). */
function model(type) {
  const url = new URL(`../assets/aircraft/${type}/${type}.glb`, import.meta.url); if (!fs.existsSync(url)) return null;
  const { json } = readGlb(fs.readFileSync(url)), mats = json.materials.map((m) => new THREE.MeshStandardMaterial({ name: m.name }));
  const parts = json.nodes.map((n) => {
    const o = n.mesh != null ? new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), mats[json.meshes[n.mesh].primitives[0].material]) : new THREE.Object3D(); o.name = n.name || ''; o.userData = { ...n.extras };
    if (n.translation) o.position.set(...n.translation); if (n.rotation) o.quaternion.set(...n.rotation); if (n.scale) o.scale.set(...n.scale); return o;
  });
  json.nodes.forEach((n, i) => n.children?.forEach((c) => parts[i].add(parts[c]))); const scene = new THREE.Group(); for (const i of json.scenes[0].nodes) scene.add(parts[i]);
  return { rig: TYPES[type].createRig(scene), node: (name) => parts.find((o) => o.name === name) };
}
const materials = (o) => { const s = new Set(); o.traverse((x) => { if (x.isMesh) for (const m of [].concat(x.material)) s.add(m); }); return [...s]; };
const coated = (o, key = /^night-/) => materials(o).filter((m) => key.test(m.customProgramCacheKey()));
/** What three hands to onBeforeCompile, and what comes back. */
const compiled = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh; };
const flying = (nav, afterburner = 0, n1 = .6) => ({ gear: 0, engines: [0, 1].map(() => ({ n1, throttle: n1, afterburner })), lights: { nav, strobe: false, beacon: false } });
const sprites = (o) => { let n = 0; o.traverse((x) => { let up = x; while (up && up.visible) up = up.parent; if (x.isSprite && !up) n++; }); return n; };

/** The sprite that hangs at a lamp of the file. */
const lampAt = (o, node) => { const at = node.getWorldPosition(new THREE.Vector3()), p = new THREE.Vector3(); let best = null, d = 1e-3; o.traverse((x) => { if (x.isSprite && x.getWorldPosition(p).distanceTo(at) < d) { best = x; d = p.distanceTo(at); } }); return best; };

for (const type of Object.keys(TYPES)) {
  test(`${type}: by day nothing is touched, the same programs as before`, (t) => {
    const m = model(type); if (!m) return t.skip('no model'); for (let i = 0; i < 3; i++) m.rig.update(.1, flying(true));
    for (const x of materials(m.rig.object)) assert.ok(!/^night/.test(x.customProgramCacheKey())); assert.equal(coated(m.rig.object).length, 0);
    for (const x of materials(m.rig.object).filter((q) => TYPES[type].NIGHT_SKIN.skin.test(q.name))) assert.equal(x.onBeforeCompile, PLAIN.onBeforeCompile);
  });
  test(`${type}: at night the air and the flame light it, the lights are its own`, (t) => {
    const m = model(type); if (!m) return t.skip('no model'); const { rig } = m; rig.update(.1, flying(true)); const day = sprites(rig.object); rig.nightLamps(); rig.update(.1, flying(true));
    const skins = coated(rig.object, OF(type)), sh = compiled(skins[0]); assert.ok(skins.length && skins.every((x) => TYPES[type].NIGHT_SKIN.skin.test(x.name)));
    assert.equal(sh.vertexShader, THREE.ShaderLib.physical.vertexShader); assert.match(sh.fragmentShader, /uNightSky/);
    assert.ok(!coated(rig.object).some((x) => /^(navlens|lamp_|ck_|canopy_glass|f22_(lens|canopy$|cockpit|formation))/.test(x.name)), 'lenses, glass and cockpit stay as they are');
    assert.equal(sprites(rig.object), day + (JOIN[type] || 0), 'the lamps that burn at night alone; no glow in the nozzle but from behind'); assert.equal(sh.uniforms.uFlame.value, 0);
    const run = (ab) => { for (let i = 0; i < 40; i++) rig.update(.1, flying(true, ab)); return sh.uniforms.uFlame.value; }, { burner } = TYPES[type].NIGHT_SKIN; if (burner) assert.ok(run(1) > .6 * burner.power); else assert.doesNotMatch(sh.fragmentShader, /if \( uFlame/); assert.equal(run(0), 0);      // (some light and go out softly)
    assert.equal(sh.uniforms.uLamp.value, 1); rig.update(.1, flying(false)); assert.equal(sh.uniforms.uLamp.value, 0, 'the lights are switched off'); assert.equal(sprites(rig.object), 0);
  });
}
for (const type of Object.keys(TYPES)) {
  test(`${type}: from behind its skin, its lights and the nozzle stand out; from the side, from below and in the cockpit all is as it was`, (t) => {
    const m = model(type); if (!m) return t.skip('no model'); const { rig, node } = m, o = rig.object; rig.nightLamps(); const [skin] = coated(o, OF(type)), sh = compiled(skin), others = coated(o, /^night-air/).filter((x) => !TYPES[type].NIGHT_SKIN.skin.test(x.name)).map((x) => compiled(x).uniforms.uNightView.value), { look = {} } = TYPES[type].NIGHT_SKIN, edge = look.edge ?? 1;
    const red = lampAt(o, node('light_nav_L')), cam = new THREE.PerspectiveCamera(); o.position.set(4000, 900, -7000); o.rotation.set(.2, 1.1, -.4); o.updateMatrixWorld(true);
    const from = (...p) => { cam.position.set(...p).applyMatrix4(o.matrixWorld); cam.lookAt(o.position); cam.updateMatrixWorld(true); skin.onBeforeRender(null, null, cam); rig.update(.02, flying(true)); return [...sh.uniforms.uNightView.value.toArray(), red.scale.x]; };
    const size = from(-18, 5, -17)[3], near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`); for (const p of [[-18, 5, -17], [20, 0, 0], [14, -11, -18], [0, 1, -4], [0, 25, 0]]) assert.deepEqual(from(...p), [1, 0, edge, size]);
    const plain = sprites(o), [k, sheen, same, big] = from(0, 4, 20); near(k, look.rear ?? REAR.skin); near(sheen, REAR.rim - 1); assert.equal(same, edge); near(big / size, type === 'a320neo' ? 1 : REAR.halo);
    const hot = []; o.traverse((x) => { if (x.isSprite && x.visible && x.material.color.getHex() === 0xd82408) hot.push(x); }); assert.equal(hot.length, NOZZLES[type] ?? 0); assert.equal(sprites(o), plain + hot.length, 'a glow in each nozzle');
    const heat = (n1) => { rig.update(.02, flying(true, 0, n1)); return hot[0].material.opacity; }; if (hot.length) { near(heat(.2), .04); near(heat(.65), .04); assert.ok(heat(.9) > .1 && heat(.9) < .2); near(heat(1), .3); }      // (dark at idle, a dull red at full dry power)
    for (let i = 0; i < 10; i++) rig.update(.1, flying(true, 1)); assert.equal(sprites(o), plain, 'not with the afterburner');
    assert.ok(others.length); for (const u of others) { assert.equal(u.x, 1); assert.equal(u.y, 0, 'wheels, missiles, nozzles: nothing more from behind'); assert.ok(u.z <= SMALL); }
  });
}

for (const type of Object.keys(TYPES)) {
  test(`${type}: on its wheels the pavement lights it from below and a jet's own beam its nose; in the air nothing is added`, (t) => {
    const m = model(type); if (!m) return t.skip('no model'); const { rig } = m, o = rig.object; rig.nightLamps(); o.position.set(4000, 900, -7000); o.rotation.set(.05, 1.1, 0); o.updateMatrixWorld(true);
    const fly = (onGround, taxi, n = 1) => { for (let i = 0; i < n; i++) rig.update(.1, { ...flying(true), gear: 1, onGround, lights: { nav: true, strobe: false, beacon: false, landing: false, taxi } }); };
    fly(false, false, 60); const [skin] = coated(o, OF(type)), sh = compiled(skin), plain = compiled(nightCoat(new THREE.MeshStandardMaterial())).uniforms.uNightGround.value, below = sh.uniforms.uNightGround.value, up = () => below.x - plain.x, { look = {} } = TYPES[type].NIGHT_SKIN, full = FIELD.ground[0] * (look.field ?? 1);
    assert.notEqual(below, plain, 'its own: parked aircraft and the tanker do not change when the player lands'); assert.deepEqual(below.toArray(), plain.toArray(), 'in the air: the air alone');
    fly(true, false); assert.ok(up() > 0 && up() < full / 5, 'it comes in over a second and a half, no step at touchdown'); fly(true, false, 30); assert.ok(Math.abs(up() - full) < 1e-6);
    const { uBeam, uBeamOn } = sh.uniforms, jet = !!TYPES[type].NIGHT_SKIN.burner; assert.equal(jet, /if \( uBeamOn > 0\.0 \)/.test(sh.fragmentShader), 'an airliner does not pay for it'); const f = sh.fragmentShader; assert.ok(f.includes('mix( nightB, uNightSky,') && f.indexOf('vec3 nightB = uNightGround;') < f.indexOf('mix( nightB') && (!jet || /beamK = max\( dot\( uBeam\.xyz, vViewPosition \) \+ uBeam\.w, 0\.0 \); nightB \*= 1\.0 \+ beamK \* beamK;/.test(f)), 'the pixel reads the ramp as below'); if (jet) assert.equal(uBeamOn.value, 0, 'the lamp is off');
    fly(true, true, 5); if (jet) for (const eye of [[-9, 3, -14], [6, 2, 15]]) {      // (the ramp as a pixel reads it, from two places)
      const cam = new THREE.PerspectiveCamera(); cam.position.set(...eye).applyMatrix4(o.matrixWorld); cam.lookAt(o.position); cam.updateMatrixWorld(true); skin.onBeforeRender(null, null, cam); assert.ok(uBeamOn.value > FIELD.beam * .5 && uBeamOn.value < FIELD.beam * 1.2);
      const spot = o.getObjectByProperty('isSpotLight', true), nose = o.worldToLocal(spot.getWorldPosition(new THREE.Vector3())).z - FIELD.ahead, b = uBeam.value, k = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse).negate(); return (b.x * v.x + b.y * v.y + b.z * v.z + b.w) ** 2 * below.x / uBeamOn.value; };
      assert.ok(nose < -3 && nose > -13, `at the nose: ${nose}`); assert.ok(Math.abs(k(0, 0, nose) - 1) < 1e-6 && Math.abs(k(2, 1, nose) - 1) < 1e-6 && Math.abs(k(-1, 0, nose + FIELD.reach)) < 1e-6); }
    fly(false, true, 40); assert.equal(up(), 0); if (jet) assert.equal(uBeamOn.value, 0, 'the beam of an approach is not on the pavement yet');
  });
}

test('the light of the pavement is there in the first picture on the ground, and it leaves the side away from the moon darker than the other', () => {
  const start = (down) => { const o = new THREE.Group(), m = new THREE.MeshStandardMaterial({ name: 'skin' }), spot = new THREE.SpotLight(0xffffff, FIELD.taxi); spot.position.set(0, -1, -8); o.add(new THREE.Mesh(new THREE.BoxGeometry(), m), spot);
    const run = nightSkin(o, nf5.NIGHT_SKIN); o.updateMatrixWorld(true); run(true, 0, .016, 0, down); const u = compiled(m).uniforms; return { u, own: u.uNightGround.value.x - compiled(nightCoat(new THREE.MeshStandardMaterial())).uniforms.uNightGround.value.x }; };
  const there = start(true), up = start(false); assert.ok(Math.abs(there.own - FIELD.ground[0]) < 1e-9); assert.ok(Math.abs(there.u.uBeamOn.value - FIELD.beam) < 1e-9); assert.equal(up.own, 0); assert.equal(up.u.uBeamOn.value, 0);
  // a flank in open country (what looks at the moon takes .83 of the sky's light, the other .17): brighter than before, and still the darker one
  const side = (k, i) => k * AIR.sky[i] + (1 - k) * (AIR.dark[i] + FIELD.ground[i]), before = .17 * AIR.sky[0] + .83 * AIR.dark[0]; assert.ok(side(.17, 0) > 1.8 * before && side(.17, 0) < .95 * side(.83, 0), `${before} ${side(.17, 0)} ${side(.83, 0)}`);
  assert.ok(FIELD.beam > .04 && FIELD.beam < .15 && FIELD.ground[0] >= FIELD.ground[2], 'a glow at the nose, not a lamp; pavement is no bluer than the sky');
});

test('main asks for it on night pages alone', () => {
  const calls = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('nightLamps'));
  assert.equal(calls.length, 2); for (const l of calls) assert.match(l, /^\s*if \(state\.night\) rig\.nightLamps\?\.\(/);
});

test('f16: a signal flashes the position lights, the fin stays lit', (t) => {
  // (T.O. 1F-16A-1 fig. 1-55: the floodlights are on the FUSELAGE switch, FLASH is WING/TAIL)
  const m = model('f16'); if (!m) return t.skip('no model'); const { rig, node } = m; rig.nightLamps(); const sh = compiled(coated(rig.object, /^night-f16$/)[0]);
  const red = () => node('light_nav_L').children.some((x) => x.isSprite && x.visible);
  rig.update(.1, flying(true)); assert.equal(red(), true); rig.darkNav(true); rig.update(.1, flying(true)); assert.equal(red(), false); assert.equal(sh.uniforms.uLamp.value, 1);
  // the place of a pixel: from the camera's space into the aircraft's, far from the map's origin and turned
  const o = rig.object, cam = new THREE.PerspectiveCamera(), at = new THREE.Vector3(...f16.NIGHT_SKIN.lamps[0].at), skin = coated(o, /^night-f16$/)[0]; o.position.set(-312000, 4100, 287000); o.rotation.set(.3, 2, -.7); o.updateMatrixWorld(true);
  cam.position.copy(o.position).add(new THREE.Vector3(9, 3, -14)); cam.lookAt(o.position); cam.updateMatrixWorld(true); skin.onBeforeRender(null, null, cam);
  const seen = at.clone().applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse); assert.ok(seen.applyMatrix4(sh.uniforms.uLampView.value).distanceTo(at) < 1e-6);
});

test('f4: the strip on the left wing tip is red, the others green', (t) => {      // (T.O. 1F-4E-1 p. 1-63)
  const m = model('f4'); if (!m) return t.skip('no model'); m.rig.update(.1, flying(true)); const day = materials(m.rig.object).find((x) => x.name === 'formation').emissiveIntensity;
  m.rig.nightLamps(); m.rig.update(.1, flying(true)); const [strip] = coated(m.rig.object, /^night-strips$/), c = strip.emissive;
  assert.equal(strip.name, 'formation'); assert.ok(c.g > c.r && c.r > c.b); assert.ok(strip.emissiveIntensity > day); assert.match(compiled(strip).fragmentShader, /\.x < -5\.00 \) totalEmissiveRadiance = totalEmissiveRadiance\.g \* vec3\( 1\.0/);
});

test('f35: green strips on the fins and above the intakes, on both sides, off with the lights', (t) => {      // (DVIDS 7385681)
  const m = model('f35'); if (!m) return t.skip('no model'); const { rig } = m, find = () => rig.object.getObjectByName('night_strips'); assert.equal(find(), undefined); rig.nightLamps(); rig.update(.1, flying(true)); const s = find(), p = s.geometry.attributes.position, c = s.material.color;
  assert.ok(s.visible && c.g > 2 * c.r && c.g > 2 * c.b); let left = 0; for (let i = 0; i < p.count; i++) { assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))); left += p.getX(i) < 0; } assert.equal(left * 2, p.count); assert.equal(p.count, 24);
  const [a, b] = [0, 1].map((i) => new THREE.Vector3().fromBufferAttribute(p, i)); assert.ok(Math.abs(a.distanceTo(b) - .05) < 1e-6); rig.update(.1, flying(false)); assert.equal(s.visible, false);
});

test('f35: from its own cockpit the strips above the intakes are a quarter as bright, from the next aircraft all of it', (t) => {
  const m = model('f35'); if (!m) return t.skip('no model'); const { rig } = m, o = rig.object; rig.nightLamps(); o.position.set(4000, 900, -7000); o.rotation.set(.2, 1.1, -.4); o.updateMatrixWorld(true); const { material } = o.getObjectByName('night_strips'), full = material.color.g, cam = new THREE.PerspectiveCamera();
  const from = (p) => { cam.position.copy(p).applyMatrix4(o.matrixWorld); cam.updateMatrixWorld(true); material.onBeforeRender(null, null, cam); return material.color.g / full; }, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`);
  near(from(rig.eye.pilot), .25); near(from(new THREE.Vector3(-13, 2.5, -11)), 1); near(from(rig.eye.pilot), .25); near(from(new THREE.Vector3(0, 4, 20)), 1);
});

test('nf5: the lamp in the wing tip comes up along the fuselage; no other type has that in its program', () => {
  const text = (type) => { const o = new THREE.Group(), names = ['skin', 'wing', 'tail'], mats = names.map((name) => new THREE.MeshStandardMaterial({ name })); for (const m of mats) o.add(new THREE.Mesh(new THREE.BoxGeometry(), m)); nightSkin(o, TYPES[type].NIGHT_SKIN); return mats.filter((m) => /^night/.test(m.customProgramCacheKey())).map((m) => compiled(m).fragmentShader).join('').split('if ( uFlame')[0]; };
  const [{ front, soft }] = nf5.NIGHT_SKIN.lamps; assert.ok(soft > 1.5); assert.ok(text('nf5').includes(`max( dot( lampN, lampL ), 0.0 ) * smoothstep( ${front.toFixed(2)}, ${(front + soft).toFixed(2)}, lampP.z ) / ( lampR + 0.6 )`), 'nothing at the plane where the beam begins');
  for (const type of ['f16', 'a320neo', 'b737']) { const f = text(type); assert.ok(f.includes('max( dot( lampN, lampL ), 0.0 ) / ( lampR + 0.6 )')); assert.doesNotMatch(f, /smoothstep\( [-\d.]+, [-\d.]+, lampP\.z/); }
});

test('f22: the strips of the model burn brighter than by day, and go out with the lights', (t) => {
  const m = model('f22'); if (!m) return t.skip('no model'); const { rig } = m, strip = () => materials(rig.object).find((x) => x.name === 'f22_formation').emissiveIntensity; rig.update(.1, flying(true)); const day = strip();
  rig.nightLamps(); rig.update(.1, flying(true)); assert.ok(strip() > 2 * day); rig.update(.1, flying(false)); assert.equal(strip(), 0);
});

test('each paint has its own numbers, all of them one program; one that loses its colour has a second', () => {
  const m = () => new THREE.MeshStandardMaterial(), a = m(), b = m(); nightCoat(a); nightCoat(b, { paint: .16, edge: .2 }); const [p, q] = [a, b].map(compiled), n = (u) => u.value.toArray();
  assert.equal(p.fragmentShader, q.fragmentShader); assert.equal(a.customProgramCacheKey(), 'night-air'); assert.equal(b.customProgramCacheKey(), 'night-air');
  assert.deepEqual([n(p.uniforms.uNightPaint), n(p.uniforms.uNightView)], [[.45, 0, 0], [1, 0, 1]]); assert.deepEqual([n(q.uniforms.uNightPaint), n(q.uniforms.uNightView)], [[.16, 0, 0], [1, 0, .2]]);
  const c = m(); nightCoat(c, { grey: .6 }); assert.equal(c.customProgramCacheKey(), 'night-air-grey'); const f = compiled(c).fragmentShader, line = 'nightC = mix( nightC, vec3( dot( nightC, vec3( 0.3333 ) ) ), uNightPaint.y );'; assert.ok(f.includes(line)); assert.equal(f.replace('    ' + line + '\n', ''), p.fragmentShader);
});

test('an airliner: the fuselage does not pay for lamps that do not reach it, each other material has its own', () => {
  for (const [type, want] of [['b737', { fuselage: 'night-air', tail: 'night-b737-0', stab: 'night-b737-0', wing: 'night-b737-1', nacelle: 'night-b737-1' }], ['a320neo', { fuselage: 'night-air', belly: 'night-air', tail: 'night-air', wing: 'night-a320neo', nacelle: 'night-a320neo' }]]) {
    const o = new THREE.Group(), mats = Object.fromEntries(Object.keys(want).map((name) => [name, new THREE.MeshStandardMaterial({ name })])); for (const m of Object.values(mats)) o.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
    nightSkin(o, TYPES[type].NIGHT_SKIN); assert.deepEqual(Object.fromEntries(Object.entries(mats).map(([n, m]) => [n, m.customProgramCacheKey()])), want);
    const beams = (m) => compiled(m).fragmentShader.split('if ( uLamp > 0.0 && ').length - 1; assert.deepEqual([beams(mats.fuselage), beams(mats.wing)], [0, 1]); assert.equal(typeof mats.fuselage.onBeforeRender, 'function'); assert.notEqual(mats.fuselage.onBeforeRender, PLAIN.onBeforeRender, 'seen from behind it stands out like the wing');
  }
});

test('the city does not shine into the cockpit: posts, sill and mirrors around the pilot stay dark, nothing from outside changes', () => {
  const f = compiled(nightCoat(new THREE.MeshStandardMaterial())).fragmentShader, [, a, b] = f.match(/clamp\( ([\d.]+) \* dot\( vViewPosition, vViewPosition \) - ([\d.]+), 0\.0, 1\.0 \)/), k = (d) => Math.min(1, Math.max(0, a * d * d - b));
  assert.equal(k(1.7), 0); assert.equal(k(2.65), 1); const at = (x) => f.indexOf(x); assert.ok(at('float nightN') < at('nightR = uNightRim * ( nightG * nightG * uNightView.z * nightN )') && at('( uNightView.x * nightN )') > 0, 'all of it');
});

test('bare metal shows less of the air where its type asks for it: the F-4 has its nozzles in the material of its paint', () => {
  const m = nightCoat(new THREE.MeshStandardMaterial(), f4.NIGHT_SKIN.look), { uniforms, fragmentShader: f } = compiled(m); assert.ok(uniforms.uNightPaint.value.z > .5); assert.equal(f16.NIGHT_SKIN.look.metal, undefined);
  assert.ok(f.indexOf('#include <metalnessmap_fragment>') < f.indexOf('uNightPaint.z * metalnessFactor'), 'read before it is used');
});

test('a start with the far model: its skin has the lamps, the parked ones keep theirs', () => {
  const m = new THREE.MeshStandardMaterial({ name: 'skin_lod' }), far = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), m), new THREE.Mesh(new THREE.BoxGeometry(), m)), own = new THREE.Group();
  graftLod(own, far); nightSkin(own, f16.NIGHT_SKIN)(true); const [mine, ...more] = coated(own);
  assert.equal(more.length, 0); assert.notEqual(mine, m); assert.equal(compiled(mine).uniforms.uLamp.value, 1);
  assert.equal(m.onBeforeCompile, PLAIN.onBeforeCompile); assert.equal(m.customProgramCacheKey, PLAIN.customProgramCacheKey);
});

test('from below the city lights it, the sea does not', async () => {
  const N = 256, box = [-32000, -32000, 32000, 32000], px = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N / 2; x++) px.set([140, 60, 0, 255], (y * N + x) * 4);      // (the west is a city, the east the sea)
  const png = new Uint8Array(26); png.set([137, 80, 78, 71, 13, 10, 26, 10]); const dv = new DataView(png.buffer); dv.setUint32(8, 13); png.set([73, 72, 68, 82], 12); dv.setUint32(16, N); dv.setUint32(20, N); png[25] = 2;
  const meta = { size: N, box }, io = { assetData: async (u) => (u.endsWith('json') ? meta : new Blob([png])), createImageBitmap: async () => ({ width: N, height: N, close() {} }), OffscreenCanvas: class { getContext() { return { drawImage() {}, getImageData: () => ({ data: px }) }; } } };
  assert.equal(groundLight(-9000, 0), 0); const shared = { uNightXform: { value: new THREE.Vector4() }, uNightTex: { value: null } };
  assert.ok(await loadNightGround('', { initTexture() {} }, shared, 'desktop', io)); assert.ok(groundLight(-9000, 0) > .3); assert.equal(groundLight(9000, 0), 0); assert.equal(groundLight(9e6, 0), 0);
  const below = compiled(nightCoat(new THREE.MeshStandardMaterial())).uniforms.uNightGround.value, over = (x) => { for (let i = 0; i < 400; i++) nightAir(x, 500, 0, 1 / 30); return below.toArray(); };
  const city = over(-12000), sea = over(12000); assert.ok(city[0] > 8 * sea[0]); assert.ok(city[0] > 1.5 * city[2], 'warm over the city'); assert.ok(sea[2] > sea[0]);
  sea.forEach((v, i) => assert.ok(Math.abs(v - AIR.dark[i]) < 1e-3)); assert.ok(over(0)[0] > sea[0] && over(0)[0] < city[0], 'between them at the shore');
});
