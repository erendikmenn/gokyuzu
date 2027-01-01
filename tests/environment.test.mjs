// Sky, sun, moon and exposure (src/world-sf/environment.js) without a card: every height of the sun gives usable numbers (a NaN
// in a light's colour turns the whole picture black), night and day set the lights they should, the quality menu reaches the
// shadows, and the view goes as far as the height asks for.  node tests/environment.test.mjs [seed]
import assert from 'node:assert/strict';

globalThis.location = { search: '', origin: 'http://localhost', pathname: '/', href: 'http://localhost/' };
const THREE = await import('three');
const { card } = await import('./small-world.mjs');
const { createEnvironment } = await import('../src/world-sf/environment.js');
const { farPlane } = await import('../src/world-sf/environment-atmosphere.js');

let seed = Number(process.argv[2]) || 20261223;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const D2R = Math.PI / 180;

async function world(search = '', ctx = {}) {
  location.search = search;
  const scene = new THREE.Scene(), renderer = card(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.5, 80000);
  camera.position.set(0, 300, 0);
  const own = { scene, renderer, camera, ...ctx };
  return { scene, renderer, camera, ctx: own, env: await createEnvironment(own) };
}
/** Every number that goes to the card: finite. */
function finite({ scene, renderer, env }, at) {
  const see = (name, v) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${at}: ${name} = ${v}`);
    else if (Array.isArray(v)) v.forEach((x, i) => see(`${name}[${i}]`, x));
    else if (v && typeof v.toArray === 'function' && !v.isTexture) see(name, v.toArray());
  };
  see('exposure', renderer.toneMappingExposure);
  assert.ok(renderer.toneMappingExposure > 0.2 && renderer.toneMappingExposure < 6, `${at}: exposure ${renderer.toneMappingExposure}`);
  see('fog', [scene.fog.near, scene.fog.far]); see('fog colour', scene.fog.color);
  scene.traverse((o) => { if (o.isLight) { see(`${o.name} colour`, o.color); see(`${o.name} intensity`, o.intensity); see(`${o.name} position`, o.position); assert.ok(o.intensity >= 0, `${at}: ${o.name}`); if (o.groundColor) see(`${o.name} ground`, o.groundColor); } });
  for (const [k, u] of Object.entries(env.skyUniforms)) see(k, u.value);
  assert.ok(Math.abs(env.sunDirection.length() - 1) < 1e-9 && Math.abs(env.lightDirection.length() - 1) < 1e-9, at);
}
const lights = (scene) => { const l = []; scene.traverse((o) => { if (o.isDirectionalLight || o.name === 'sf-sun') l.push(o); }); return l; };

// ---- the default day: the sun 20° up in the west-south-west, with shadows
{
  const w = await world('?fogbank=0'), { env, scene, renderer } = w;
  finite(w, 'day');
  assert.equal(env.night, 0);
  assert.ok(Math.abs(Math.asin(env.sunDirection.y) / D2R - 20) < 1e-6);
  assert.ok(env.sunDirection.x < 0 && env.sunDirection.z > 0, 'azimuth 255° is west-south-west (-X, +Z)');
  assert.ok(env.sun.castShadow && env.sun.intensity > 0.5);
  assert.equal(lights(scene).length, 1, 'one directional light');
  assert.equal(env.lightDirection, env.sunDirection);
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping);
  assert.ok(scene.environment, 'reflections of the sky');
  assert.equal(env.bank, null);
}

// ---- night: the moon is the light, no shadow pass, far less light from everywhere, and still one directional light
{
  const day = await world('?fogbank=0'), w = await world('?fogbank=0', { night: true, map: { id: 'ist' } }), { env, scene, renderer } = w;
  finite(w, 'night');
  assert.equal(env.night, 1);
  assert.equal(scene.userData.nightK, 1);
  assert.ok(env.sunDirection.y < 0, 'the sun is down');
  assert.ok(env.lightDirection.y > 0.5, 'the moon is up');
  assert.equal(env.sun.castShadow, false);
  assert.equal(lights(scene).length, 1, 'the same number of lights as by day (one more would be a new program for every material)');
  assert.ok(env.sun.intensity > 0 && env.sun.intensity < 0.05 * day.env.sun.intensity);
  assert.ok(env.hemi.color.r < 0.1 * day.env.hemi.color.r);
  assert.equal(renderer.toneMapping, THREE.NeutralToneMapping);
  // (the caller's decision stands above the address: a mission by day opened from a night link)
  assert.equal((await world('?night=1&fogbank=0', { night: false })).env.night, 0);
  assert.equal((await world('?night=1&fogbank=0')).env.night, 1);
  // the quality menu must not switch the sun's shadows on at night
  env.setQuality({ shadows: true, shadowMapSize: 2048, shadowCascades: 2 });
  assert.equal(env.sun.castShadow, false);
}

// ---- every height and side of the sun, both looks, and addresses with nonsense in them
for (let el = -90; el <= 90; el += 3) finite(await world(`?fogbank=0&sunEl=${el}`), `sunEl ${el}`);
let last = 2;
for (let el = 0; el >= -12; el -= 0.5) { const { env } = await world(`?fogbank=0&sunEl=${el}`); assert.ok(env.night <= 1 && env.night >= 0); if (last <= 1) assert.ok(env.night >= last, 'darker and darker'); last = env.night; }
for (let i = 0; i < 60; i++) {
  const search = `?fogbank=${rnd() < 0.5 ? 0 : 1}&sunEl=${(rnd() * 180 - 90).toFixed(2)}&sunAz=${(rnd() * 720 - 360).toFixed(1)}&haze=${(rnd() * 3).toFixed(2)}${rnd() < 0.4 ? `&look=${rnd() < 0.5 ? 'cinema' : 'golden'}` : ''}`;
  const w = await world(search, { map: { id: ['sf', 'ist', 'tr'][i % 3] } });
  finite(w, search);
  w.camera.position.set(rnd() * 2e5 - 1e5, rnd() ** 2 * 16000 - 5, rnd() * 2e5 - 1e5);
  if (!w.env.bank) for (let k = 0; k < 5; k++) w.env.update(0.1, w.camera);   // (the bank's map comes from the server)
  finite(w, `${search} in flight`);
}
{
  const plain = await world('?fogbank=0'), odd = await world('?fogbank=0&sunEl=abc&sunAz=&exposure=x&envI=&haze=--');
  assert.deepEqual(odd.env.sunDirection.toArray(), plain.env.sunDirection.toArray());
  assert.equal(odd.renderer.toneMappingExposure, plain.renderer.toneMappingExposure);
  assert.equal(odd.scene.fog.near, plain.scene.fog.near);
}

// ---- the quality menu: shadows off and on, a smaller map, a short range with one cascade
{
  const { env } = await world('?fogbank=0', { quality: { shadows: false } });
  assert.equal(env.sun.castShadow, false, 'a low preset starts without a shadow pass');
  env.setQuality({ shadows: true, shadowMapSize: 2048, shadowCascades: 1 });
  assert.equal(env.sun.castShadow, true);
  assert.equal(env.sun.shadow.mapSize.x, 2048);
  assert.equal(env.sun.shadow.camera.far, 500);
  env.setQuality({ shadowCascades: 2 });
  assert.equal(env.sun.shadow.mapSize.x, 4096);
  assert.equal(env.sun.shadow.camera.far, 1600);
  env.setQuality(null);
  assert.equal(env.sun.shadow.camera.far, 1600);
  const off = await world('?fogbank=0&shadows=0');
  off.env.setQuality({ shadows: true });
  assert.equal(off.env.sun.castShadow, false, '?shadows=0 stays');
}

// ---- in flight: the sky follows the camera, its picture is drawn again when the height has changed, the far plane grows and comes back
{
  const w = await world('?fogbank=0&look=cinema'), { env, camera, renderer } = w;
  assert.ok(env.daylight);
  env.update(0.3, camera);
  const start = camera.far, before = renderer.draws;
  env.update(0.3, camera);
  assert.equal(renderer.draws, before, 'the same height: nothing drawn again');
  camera.position.y = 11000;
  env.update(0.3, camera);
  assert.ok(renderer.draws > before);
  assert.equal(env.skyUniforms.uCamH.value, 11000);
  assert.ok(camera.far > start && Math.abs(camera.far - farPlane(11000, start)) < 1);
  camera.position.y = 100;
  env.update(0.3, camera);
  assert.equal(camera.far, start);
  env.dome.onBeforeRender(renderer, w.scene, camera);
  assert.ok(env.dome.scale.x <= 60000 && env.dome.scale.x < camera.far && env.dome.position.y === 100, 'the dome goes along, inside the far plane');
}

// ---- the fog bank belongs to San Francisco, and a mission can take it away
{
  const sf = await world('?fogbank=1', { map: { id: 'sf', fogBank: true } }), ist = await world('?fogbank=1', { map: { id: 'ist' } });
  assert.ok(sf.env.bank && sf.env.fogBankEnabled);
  sf.env.setFogBank(false); assert.equal(sf.env.fogBankEnabled, false);
  sf.env.setFogBank(true); assert.equal(sf.env.fogBankEnabled, true);
  assert.equal(ist.env.bank, null);
  assert.equal(ist.ctx.sunTurns, false);
  assert.equal((await world('?fogbank=0', { map: { id: 'world' } })).ctx.sunTurns, false);
  // (WebGPU keeps the sun fixed in the grid, with surveys too)
  assert.equal((await world('?fogbank=0', { map: { id: 'world', regions: {} }, renderer: Object.assign(card(), { isWebGPURenderer: true }) })).ctx.sunTurns, false);
  ist.env.setFogBank(true); assert.equal(ist.env.fogBankEnabled, false);
}
// Day, night, and both directions of a great-circle journey. A changed
// chart angle should not invalidate the baked sky or accumulate rotation.
for (const night of [false, true]) {
  const w = await world('?fogbank=0', { map: { id: 'world', regions: {} }, night });
  const { env, camera, scene } = w, sun = env.sunDirection.clone(), light = env.lightDirection.clone();
  const sky = scene.environment, axis = new THREE.Vector3(0, 1, 0), source = env.lut.uniforms.uSunDir.value.clone();
  const key = env.lightDirection, disk = env.sunDirection;
  assert.equal(w.ctx.sunTurns, true);   // (the landmarks bake their light by it)
  for (const yaw of [0, 2.43, 3.14, -3.14, -1.07, 0]) {
    env.update(.016, camera, { id: null, yaw });
    const wantSun = sun.clone().applyAxisAngle(axis, yaw), wantLight = light.clone().applyAxisAngle(axis, yaw);
    assert.ok(wantSun.distanceTo(disk) < 1e-9 && wantSun.distanceTo(env.skyUniforms.uSunDir.value) < 1e-9);
    assert.ok(wantLight.distanceTo(key) < 1e-9 && wantLight.distanceTo(env.sun.position) < 1e-9);
    assert.equal(scene.environmentRotation.y, yaw);
    assert.equal(scene.environment, sky);
    assert.ok(env.lut.uniforms.uSunDir.value.equals(source));
    assert.equal(scene.fog.color.b, night ? .8 : yaw);
    if (night) {
      assert.ok(wantLight.distanceTo(env.skyUniforms.uMoonDir.value) < 1e-9);
      assert.ok(wantSun.distanceTo(env.skyUniforms.uRealSun.value) < 1e-9);
    }
  }
}
// The World flight crosses the Bay in the rotated arrival frame. The fog
// footprint and camera-in-cloud test must follow the very same transform.
{
  const w = await world('?fogbank=1', { map:{id:'world',regions:{}} });
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(-24000, 10, -22000);
  const matrix = new THREE.Matrix4().makeRotationY(1.94).setPosition(5800000, 0, -8200000);
  const frame = { id:'sf', camera, matrix, blend:1 };
  w.camera.position.copy(camera.position).applyMatrix4(matrix);
  w.env.update(0, w.camera, {...frame,id:'tr'});
  assert.equal(w.env.bank,null);
  w.env.update(0, w.camera, frame);
  const bank = w.env.bank, inside=w.scene.fog.color.r;
  assert.ok(inside > .8);
  assert.ok(bank.mesh.matrix.equals(matrix));
  assert.ok(bank.uniforms.uCamPos.value.equals(camera.position));
  w.env.update(0, w.camera, {...frame,blend:.25});
  assert.equal(bank.uniforms.uCoverage.value,.25);
  assert.equal(w.scene.fog.color.r,inside*.25);
  w.env.update(.1, w.camera, {...frame,id:null});
  assert.equal(w.env.fogBankEnabled,false);
  assert.equal(w.scene.fog.color.r,0);
  w.env.update(.1, w.camera, frame);
  assert.equal(w.env.bank,bank);
  assert.equal(w.env.fogBankEnabled,true);
}
console.log('PASS sky, sun, moon, exposure and shadows at every height of the sun');
process.exit(0);   // (the small world's clock never stops)
