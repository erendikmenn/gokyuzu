// Native world assembly, actual meshes and flight model. All I/O in memory.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { card, net, quality, seconds } from './small-world.mjs';
import { createSFWorld } from '../src/world-sf/index.js';
import { createWorldFeed } from '../src/sim/world-query.js';
import { createFixedWingModel } from './fdm.mjs';
import wide from '../src/aircraft/a350/spec.js';
import { approachGeometry, runwayEnds } from '../src/flight/fixedwing-autopilot.js';

globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {}, fillText() {}, fillRect() {},
  beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, stroke() {},
}) }) };
THREE.TextureLoader.prototype.load = () => new THREE.Texture();
globalThis.irtifaStage = {};
globalThis.irtifaEarth = 'earth.webp';
const materials=['assets/sf/terrain/detail.png','assets/sf/terrain/waves.png',globalThis.irtifaEarth];
for(const name of materials)net.files.set(name, new Uint8Array(8));
globalThis.irtifaWorldLive = true;
// A ridge north of the airport, a 24 m survey error along the runway.
const heights = new Uint16Array(1200 * 1200).fill(THREE.DataUtils.toHalfFloat(150));
heights.fill(THREE.DataUtils.toHalfFloat(865), 0, 500 * 1200);
heights.fill(0, 800 * 1200);
const dem = gzipSync(heights);
const n = 96 * 96, summit = new Uint8Array(n * 4);
summit.fill(16, 0, n);
summit.fill(27, n, 2 * n);
const asked = [];
globalThis.irtifaSurface = id => {
  asked.push(id);
  if (id === 'peaks/erciyes.gz') return gzipSync(summit);
  return id === 'v1/dem/208/48.gz' ? dem : null;
};
const renderer = card();
renderer.capabilities.maxTextureSize = 1024;
renderer.copyTextureToTexture = () => {};
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .5, 100000);
const origin = { lat: 41.5, lon: 28.5 };
const map = {
  id: 'world', region: { origin, originUTM: [0, 0] }, field: { id: 'TEST', elevationM: 126 },
  utm: { inv: (x, n) => ({ lon: origin.lon + x / 83000, lat: origin.lat + n / 111000 }) },
};
const elevation = 126, center = { x: 400, z: 300 };
const headingTrue = Math.atan2(.6, .8) * 180 / Math.PI;
const strips = [
  { id: '04/22', elevation, width: 45, length: 3010, ends: [
    { x: -500, z: 1500, ident: '04', headingTrue }, { x: 1300, z: -900, ident: '22', headingTrue: headingTrue + 180 },
  ] },
  { id: '27/09', elevation, width: 60, length: 2800, ends: [
    { x: 1800, z: 300, ident: '27', headingTrue: 270 }, { x: -1000, z: 300, ident: '09', headingTrue: 90 },
  ] },
];
const runways = { airports: [{ icao: 'TEST', elevation, center, runways: strips }] };
const progress = [];
const world = await createSFWorld({ renderer, scene, camera, map, runways, slowLine: null,
  quality: quality('low', 14, { shadows: false }), focus: center, night: true,
  onProgress: (p, name) => progress.push([p, name]) });
assert.equal(world.region, map.region);
assert.equal(world.runways, runways);
assert.deepEqual(world.layers, []);
assert.deepEqual(world.landmarks.landmarks, []);
assert.equal(createWorldFeed(world), null);
assert.ok(progress.every(([p, name], i) => name && (!i || p >= progress[i-1][0])));
assert.equal(progress.at(-1)[0], 1);
const { object } = world.terrain;
assert.equal(object.parent, scene);
assert.equal(object.children.length, 3, 'one relief mesh and two strips, no second sky');
const [mesh, ...surfaces] = object.children, u = mesh.material.uniforms;
assert.equal(u.uNight.value, 1);
assert.equal(mesh.material.name,'sf-terrain');
assert.ok(mesh.material.isMeshStandardMaterial);
assert.ok(mesh.geometry.isInstancedBufferGeometry);
assert.ok(mesh.geometry.instanceCount>0);
const program={...THREE.ShaderLib.standard,uniforms:{}};
mesh.material.onBeforeCompile(program);
assert.ok(program.fragmentShader.includes('worldPhoto()') && program.fragmentShader.includes('sfWaveSlope'));
assert.ok(program.vertexShader.includes('iGroundBox') && program.vertexShader.includes('uHeights'));
assert.ok(!program.fragmentShader.includes('texture2D(uImg,'));
// Native opaque terrain renders first. The transparent survey fades by
// alpha, retaining depth across its own overlapping near/far skirts.
assert.ok(program.fragmentShader.includes('diffuseColor.a*=(1.-uSurfaceFade)'));
const programKey=mesh.material.customProgramCacheKey();
for (const weight of [0, .0000475385297, .15, .75, 1, .5, .0001, 0]) {
  world.terrain.showGlobe(weight<1);
  world.terrain.setRegionBlend(weight);
  assert.equal(u.uSurfaceFade.value, weight, 'night and day share the same district fade');
  assert.equal(mesh.material.transparent,true);
  assert.equal(mesh.material.depthTest,true,'native opaque terrain must still occlude the survey');
  assert.equal(mesh.material.depthWrite,true,'no far skirts in front of the near survey');
  assert.equal(mesh.material.customProgramCacheKey(),programKey,'one program across the blend');
  const visible=[];
  object.traverseVisible(node=>visible.push(node));
  assert.equal(visible.includes(mesh),weight<1,'fully hidden globe contributes no depth');
}
// Preserve the existing edge blend when the global survey takes over.
// In the interior let the higher-detail regional photo carry the ridges.
const daylight=u.uNight.value;
u.uNight.value=0;
let last=1;
for(let i=0;i<=1000;i++){
  const weight=i/1000;
  world.terrain.setRegionBlend(weight);
  const alpha=(1-weight)*mesh.material.opacity;
  assert.ok(alpha>=0 && alpha<=last && last-alpha<.0022,'smooth reversible regional fade');
  if(weight<=.08)assert.equal(alpha,1-weight);
  if(weight===.5)assert.ok(alpha>=.18&&alpha<=.22,'about four fifths local colour at midpoint');
  if(weight===.9)assert.ok(alpha<.01,'the original photo dominates inside the native survey');
  assert.equal(u.uSurfaceFade.value,weight,'geometric ownership and depth use the physical blend');
  last=alpha;
}
u.uNight.value=1;
for (const weight of [.09,.5,.9,.995]) {
  world.terrain.setRegionBlend(weight);
  assert.equal(mesh.material.opacity,1,'keep the illuminated night transition unchanged');
}
u.uNight.value=daylight;
world.terrain.setRegionBlend(0);
assert.equal(mesh.material.opacity,1);
assert.equal(u.uHeadroom.value, 10000);
for (const [k, r] of strips.entries()) {
  const pavement = surfaces[k].children[1];
  assert.equal(pavement.geometry.parameters.width, r.width);
  for (const [i, end] of r.ends.entries()) {
    const p = pavement.localToWorld(new THREE.Vector3(0, 0, (.5 - i) * pavement.geometry.parameters.height));
    assert.ok(Math.hypot(p.x - end.x, p.z - end.z, p.y - elevation) < 1e-6);
    assert.equal(world.getGroundHeight(p.x, p.z), elevation);
    assert.ok(!world.isWater(p.x, p.z));
  }
}
assert.ok(world.isOnRunway(-470, 1460));
assert.ok(!world.isOnRunway(-440, 1460));
assert.equal(world.getGroundHeight(15000, 0), 0);
assert.equal(world.terrain.levelAt(15000, 0), -1);
assert.equal(world.isWater(15000, 0), false);
assert.equal(world.terrain.levelAt(center.x, center.z), 2);
world.setPlayable();
camera.position.set(15000, 150, -20000);
await seconds(1);
world.update(2, camera);
assert.equal(world.getGroundHeight(15000, -20000), 865, 'a ridge stays above a low camera');
assert.equal(world.terrain.levelAt(15000, -20000), 2);
assert.ok(world.isWater(15000, 25000));
assert.ok(Math.abs(world.getGroundHeight(15000, -100.5 / 1200 * 111000) - 507.5) < 1e-6,
  'the DEM transition is interpolated between the same two pixel centres');
assert.ok(Math.abs(world.getGroundHeight(.498 * 83000, -20000) - 432.5) < 1e-6,
  'feather a missing neighbour at the one-degree boundary');
const strike = createFixedWingModel(wide, { contacts: wide.contacts });
strike.reset({ x: 15000, z: -20000, altitude: 860, heading: 0 }, world);
strike.step(1 / 60, { throttle: .5, brake: 0, pitch: 0, roll: 0, yaw: 0 }, world);
assert.ok(strike.crashed, 'the flight model detects contact inside the ridge');
strike.dispose?.();
assert.equal(world.getGroundHeight(-470, 1460), elevation, 'DEM cannot bury the strip');
assert.equal(world.getGroundHeight(3 * 83000 + 15000, -20000), 0, 'no stale modulo slot');
assert.equal(world.terrain.levelAt(3 * 83000 + 15000, -20000), -1);
assert.equal(u.uAirfield.value.x + mesh.position.x, center.x);
assert.equal(u.uAirfield.value.y + mesh.position.z, center.z);
assert.deepEqual(u.uWorldAnchor.value.toArray(), [15000, -20000, ...Object.values(map.utm.inv(15000, 20000))]);
camera.position.set(90000, 6500, 4000);
world.update(1, camera);
await seconds(.5);
assert.ok(asked.includes('v1/dem/209/48.gz'));
assert.ok(asked.some(id => id.startsWith('v1/20/')));
const textures=()=>net.log.filter(path=>!path.endsWith('/build.json')).sort();
assert.deepEqual(textures(), materials, 'one shared globe and only the original wave and detail textures outside surveyed cities');
assert.equal(u.uEarth.value.name,'earth-overview');
assert.equal(u.uEarth.value.wrapS,THREE.RepeatWrapping);
assert.equal(u.uEarth.value.wrapT,THREE.ClampToEdgeWrapping);
assert.equal(scene.getObjectByName('sf-ships'), undefined);
console.log('PASS native world tiles, field elevation, orientation, night and main-thread fallback');

// Both phases use the game's world directly, including the approach ray.
const rw = runwayEnds(runways)[2];
for (const final of [false, true]) {
  const flight = createFixedWingModel(wide, { contacts: wide.contacts });
  const start = { x: rw.x + (final ? 1800 : -55), z: rw.z, heading: rw.course };
  if (final) start.altitude = approachGeometry(rw, start.x, start.z).gsAlt;
  let event;
  flight.on(final ? 'touchdown' : 'takeoff', e => { event = e; });
  flight.reset(start, world, { approach: final });
  if (final) flight.command('autopilot');
  const input = { throttle: 0, brake: 0, pitch: 0, roll: 0, yaw: 0 };
  for (let i = 0; i < 60 * 70 && !event; i++) {
    if (flight.pendingThrottle != null) { input.throttle = flight.pendingThrottle; flight.pendingThrottle = null; }
    if (!final) {
      input.throttle = 1;
      input.brake = i < 180 ? 1 : 0;
      if (flight.ias >= flight.vSpeeds.vr) input.pitch = Math.min(1, input.pitch + .03);
    }
    flight.step(1 / 60, input, world);
    assert.ok(!flight.crashed, flight.crashReason);
  }
  assert.ok(event && world.isOnRunway(flight.position.x, flight.position.z));
  if (final) assert.ok(event.onRunway);
  flight.dispose?.();
}
const x = (35.447 - origin.lon) * 83000, z = (origin.lat - 38.531) * 111000;
camera.position.set(x, 4200, z);
world.update(1, camera);
await seconds(1);
world.update(1, camera);
assert.equal(world.terrain.stats.summit, null, 'one band cannot replace the full DEM');
world.update(1, camera);
assert.equal(world.terrain.stats.summit, 'erciyes');
assert.equal(world.getGroundHeight(x, z), 16 * 256 + 27 - 500);
assert.equal(world.terrain.levelAt(x, z), 3);
camera.position.set(center.x, 200, center.z);
world.update(1, camera);
assert.equal(world.terrain.stats.summit, null);
assert.equal(world.getGroundHeight(x, z), 0);
assert.deepEqual(textures(), materials, 'crossing a boundary never reloads the shared textures');
world.terrain.dispose();
assert.ok(!scene.children.includes(object));
console.log('PASS A350 lift-off and touchdown on game pavement');
process.exit(0); // small-world has its own clock
