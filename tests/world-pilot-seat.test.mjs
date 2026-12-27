// node tests/world-pilot-seat.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pilotSeat } from '../src/maps/world/pilot-seat.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48, 16/9, .5, 118000);
const object = new THREE.Group(), pilot = new THREE.Vector3(-.57, 1.37, -29.07);
const seatedEye = new THREE.Vector3(-.57, 1.45, -29.07);
const rig = { object, eye: { pilot } };
const point = { lat: 41, lon: 29, headingDeg: 130, altitudeM: 10668 };
scene.add(object);
object.position.set(0, point.altitudeM, 0);
object.rotation.set(.07, -point.headingDeg * Math.PI / 180, -.32, 'YXZ');
const projection = camera.projectionMatrix.clone();
const seat = pilotSeat(scene, {});
let requests = 0;
const pending = Promise.withResolvers();
globalThis.irtifaCockpit = () => { requests++; return pending.promise; };
const frame = enabled => seat.update(rig, camera, point, 1/60, enabled);

frame(false);
assert.equal(requests, 0);
assert.equal(object.visible, true);
frame(true);
assert.equal(requests, 1);
assert.equal(object.visible, false);
assert.ok(camera.near > 0 && camera.near < .1);
assert.equal(camera.far, 118000);
assert.ok(camera.fov > 60 && camera.fov < 100);
assert.ok(camera.position.distanceTo(object.localToWorld(seatedEye.clone())) < 1e-8);
assert.deepEqual(pilot.toArray(), [-.57, 1.37, -29.07], 'leave the model eye marker untouched');
assert.ok(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).distanceTo(camera.position) < 1e-8);
// The captain looks forward with a slight dip. The camera's right vector
// follows the wing even in a bank, which a world-up lookAt would lose.
const right = new THREE.Vector3(1, 0, 0).applyQuaternion(object.quaternion);
assert.ok(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).distanceTo(right) < 1e-8);
const local = camera.getWorldDirection(new THREE.Vector3()).applyQuaternion(object.quaternion.clone().invert());
assert.ok(local.z < -.95 && local.y < 0);
const projected = (x, y, z) => object.localToWorld(new THREE.Vector3(x, y, z)).project(camera);
// From the generated A350: upper and lower edges of the captain's EFIS.
for (const y of [projected(-.48, 1, -29.79).y, projected(-.48, .79, -29.72).y]) {
  assert.ok(y > -1 && y < 0, 'primary instruments in frame');
}
assert.ok(projected(-.57, 1.45, -300).y < .6, 'sky above the horizon');
object.position.y += 105;
object.rotation.z = .23;
frame(true);
assert.equal(requests, 1);
assert.ok(camera.position.distanceTo(object.localToWorld(seatedEye.clone())) < 1e-8);

// The route has already placed the next exterior camera before disabling.
camera.position.set(39, 105, 105);
camera.lookAt(0, 6, -17);
camera.updateMatrixWorld();
const exterior = camera.matrixWorld.clone();
frame(false);
assert.ok(camera.matrixWorld.equals(exterior));
assert.ok(camera.projectionMatrix.equals(projection));
assert.equal(object.visible, true);
frame(true);
assert.equal(requests, 1);
seat.dispose();
assert.equal(object.visible, true);
assert.ok(camera.projectionMatrix.equals(projection));
pending.resolve(new ArrayBuffer(0));
await new Promise(resolve => setImmediate(resolve));
frame(true);
assert.deepEqual(scene.children, [object]);
assert.equal(object.visible, true);
assert.equal(requests, 1);
delete globalThis.irtifaCockpit;
console.log('PASS A350 pilot eye, bank, framing, lazy loading, switching and in-flight disposal');

// A missing local GLB must never put the pilot inside the opaque exterior,
// or turn each animation frame into another request.
{
  const fetch = globalThis.fetch, warn = console.warn;
  const retry = pilotSeat(scene, {});
  const urls = [], warnings = [];
  let loading;
  globalThis.fetch = async (url, { signal }) => {
    urls.push(url);
    loading = signal;
    return { ok: false, status: 404 };
  };
  console.warn = (...args) => warnings.push(args);
  try {
    const draw = enabled => retry.update(rig, camera, point, .1, enabled);
    draw(true);
    await new Promise(resolve => setImmediate(resolve));
    draw(true);
    assert.equal(urls.length, 1);
    assert.match(urls[0], /\/a350_cockpit\.glb$/);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0][1].message, /404/);
    assert.equal(object.visible, false);
    draw(false);
    assert.equal(object.visible, true);
    draw(true);
    assert.equal(urls.length, 2);
    retry.dispose();
    assert.equal(loading.aborted, true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(warnings.length, 1);
    assert.ok(camera.projectionMatrix.equals(projection));
  } finally {
    globalThis.fetch = fetch;
    console.warn = warn;
  }
  console.log('PASS A350 missing model fallback, retry on re-entry and abort');
}

// HOME="$PWD/.cache" TMPDIR="$PWD/.cache" node tests/world-pilot-seat.test.mjs --chrome
// Serve the actual, locally generated A350 and Draco in memory, without a server.
if (process.argv.includes('--chrome')) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/*', route => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== 'http://127.0.0.1') return route.abort();
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body:
        '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>' });
      const match = /^\/(?:src|node_modules\/three|assets\/aircraft\/a350)\/[\w./-]+\.(js|json|wasm|glb)$/.exec(pathname);
      if (!match) return route.abort();
      const types = { js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', glb: 'model/gltf-binary' };
      return route.fulfill({ path: '.' + pathname, contentType: types[match[1]] });
    });
    await page.goto('http://127.0.0.1/?telemetry=0');
    const result = await page.evaluate(async () => {
      const T = await import('three');
      const { exterior, sky } = await import('/src/maps/world/runway-view.js');
      const { model, createRig } = await import('/src/aircraft/a350/model.js');
      const { pilotSeat } = await import('/src/maps/world/pilot-seat.js');
      const scene = new T.Scene(), camera = new T.PerspectiveCamera(48, 16/9, .5, 118000);
      const renderer = new T.WebGLRenderer({ logarithmicDepthBuffer: true });
      renderer.setSize(960, 540);
      scene.environment = scene.background = sky();
      const rig = createRig(await exterior(renderer, new AbortController().signal, model));
      scene.add(rig.object);
      const seat = pilotSeat(scene, renderer);
      const point = { lat: 41, lon: 29, headingDeg: 90, altitudeM: 10668 };
      rig.object.position.y = point.altitudeM;
      rig.object.rotation.set(.04, -Math.PI / 2, -.3, 'YXZ');
      let loads = 0;
      globalThis.irtifaCockpit = async () => {
        loads++;
        return (await fetch(model.cockpitUrl)).arrayBuffer();
      };
      function frame(enabled) {
        camera.updateMatrixWorld();
        seat.update(rig, camera, point, .1, enabled);
        renderer.render(scene, camera);
      }
      frame(true);
      frame(false);
      const until = performance.now() + 12000;
      while (!scene.getObjectByName('interior')) {
        if (performance.now() > until) throw Error('A350 deck did not load');
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      const deck = scene.getObjectByName('interior').parent;
      const hidden = !deck.visible && rig.object.visible;
      frame(true);
      const inside = deck.visible && !rig.object.visible;
      const ray = new T.Raycaster();
      const blocked = [.12, 0, -.2].filter(y => {
        ray.set(camera.position, new T.Vector3(0, y, -1).normalize().applyQuaternion(rig.object.quaternion));
        return ray.intersectObject(deck, true).length;
      });
      const screen = deck.getObjectByName('screen_efis_capt'), map = screen.material.map;
      const vertices = screen.geometry.attributes.position;
      const clipped = [];
      for (const aspect of [16/9, 390/620]) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        for (let i = 0; i < vertices.count; i++) {
          const p = screen.localToWorld(new T.Vector3().fromBufferAttribute(vertices, i)).project(camera);
          if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) clipped.push([aspect, i]);
        }
      }
      const before = map.version;
      frame(true);
      const unchanged = map.version === before;
      rig.object.rotation.z = .24;
      frame(true);
      const changed = map.version > before;
      frame(false);
      const outside = !deck.visible && rig.object.visible && camera.fov === 48 && camera.near === .5;
      frame(true);
      let released = 0;
      for (const resource of [map, screen.geometry, screen.material]) resource.addEventListener('dispose', () => released++);
      seat.dispose();
      const disposed = !deck.parent && rig.object.visible && camera.far === 118000;
      const error = renderer.getContext().getError();
      renderer.dispose();
      renderer.forceContextLoss();
      return { loads, hidden, inside, blocked, clipped, unchanged, changed, outside, released, disposed, error };
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(result, { loads: 1, hidden: true, inside: true, blocked: [], clipped: [],
      unchanged: true, changed: true, outside: true, released: 3, disposed: true, error: 0 });
    console.log('PASS Chrome A350 GLBs, windshield clearance, EFIS bounds and uploads, deck reuse and disposal');
  } finally { await browser.close(); }
}
