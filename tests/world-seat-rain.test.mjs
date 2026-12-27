// node tests/world-seat-rain.test.mjs [--chrome]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRouteRain } from '../src/maps/world/route-rain.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 16 / 9, .035, 118000);
const cloud = { uFade: { value: 1 }, uNight: { value: 0 } };
const rain = createRouteRain(scene, cloud, 2100, 65536, new THREE.Vector2(1280, 720));
const point = { headingDeg: 65, speedMps: 0 };
const deck = new THREE.Group();
deck.position.y = 1500;
deck.rotation.set(.07, -1.3, -.25, 'YXZ');
deck.updateMatrixWorld();
camera.position.copy(deck.localToWorld(new THREE.Vector3(-.57, 1.45, -29.07)));
camera.quaternion.copy(deck.quaternion);
camera.rotateX(-.225);
camera.updateMatrixWorld();
const drops = scene.getObjectByName('route-rain-streaks');
const { uGlass, uFilm, uFlow, uDeckView } = drops.material.uniforms;
rain.update(point, 0, camera, 0);
assert.equal(uGlass.value, 0);
rain.update(point, .1, camera, 0, deck);
assert.equal(uGlass.value, 1);
assert.equal(uFlow.value, 0, 'parked runoff');
assert.ok(uDeckView.value.equals(new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, deck.matrixWorld)));
const phase = uFilm.value;
assert.ok(phase > 0);
rain.update(point, 0, camera, 0, deck);
assert.equal(uFilm.value, phase);
point.speedMps = 240;
for (let i = 0; i < 10000; i++) rain.update(point, 16 / 60, camera, 0, deck);
assert.ok(uFilm.value >= 0 && uFilm.value < 1);
assert.equal(uFlow.value, 1);
assert.equal(scene.children.length, 2);
assert.equal(drops.geometry.instanceCount, 2048);
rain.update(point, .1, camera, 0);
assert.equal(uGlass.value, 0);
rain.dispose();
assert.equal(scene.children.length, 0);
console.log('PASS bounded glass animation, bank, zero airframe motion and exterior switch');

if (process.argv.includes('--chrome')) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
    '--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ] });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' }), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/*', r => {
      const { origin, pathname } = new URL(r.request().url());
      if (origin !== 'http://127.0.0.1') return r.abort();
      if (pathname === '/') return r.fulfill({ contentType: 'text/html', body:
        '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>' });
      const match = /^\/(?:src|node_modules\/three|assets\/aircraft\/a350)\/[\w./-]+\.(js|json|wasm|glb)$/.exec(pathname);
      if (!match) return r.abort();
      const types = { js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', glb: 'model/gltf-binary' };
      return r.fulfill({ path: '.' + pathname, contentType: types[match[1]] });
    });
    await page.goto('http://127.0.0.1/?telemetry=0');
    const result = await page.evaluate(async () => {
      const T = await import('three');
      const { pilotSeat } = await import('/src/maps/world/pilot-seat.js');
      const { createRouteRain } = await import('/src/maps/world/route-rain.js');
      const w = 1280, h = 720;
      const renderer = new T.WebGLRenderer({ logarithmicDepthBuffer: true, antialias: true });
      renderer.setSize(w,h);
      const gl = renderer.getContext(), scene = new T.Scene(), camera = new T.PerspectiveCamera(48,w/h,.5,118000);
      scene.background = new T.Color(0x263041);
      scene.add(new T.HemisphereLight(0x99bfff,0xf2a36d,.21));
      const seat = pilotSeat(scene,renderer);
      if (!await seat.preload()) throw Error('A350 panel unavailable');
      const rig = { object: new T.Group(), eye: { pilot: new T.Vector3(-.57,1.37,-29.07) } };
      const point = { lat: 38, lon: 12, headingDeg: 60, altitudeM: 900 };
      rig.object.position.y = point.altitudeM;
      rig.object.rotation.set(.04,-Math.PI/3,-.1,'YXZ');
      const cockpit = seat.update(rig,camera,point,0,true,null,true);
      const rain = createRouteRain(scene,{ uFade:{ value:1 },uNight:{ value:1 } },2100,65536,new T.Vector2(w,h));
      const drops = scene.getObjectByName('route-rain-streaks');
      function draw() {
        renderer.render(scene,camera);
        const pixels = new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return pixels;
      }
      function changed(a,b,first,last) {
        let count = 0;
        for (let i = first*w*4; i < last*w*4; i += 4) if (Math.abs(a[i]-b[i])>3) count++;
        return count;
      }
      function wet(dt) {
        rain.update(point,dt,camera,0,cockpit);
        scene.getObjectByName('route-rain-shafts').visible = false;
        return draw();
      }
      // Two backgrounds identify every opaque part of the cabin, including
      // the pillars and wipers. The quarter window extends below the EFIS top.
      scene.background.set(0xffffff);
      const mask = draw();
      scene.background.set(0x263041);
      const dry = draw(), calls = renderer.info.render.calls;
      const all = wet(.03), extra = renderer.info.render.calls-calls;
      let panel = 0;
      for (let i = 0; i < all.length; i += 4) {
        if (mask[i] === dry[i] && Math.abs(dry[i]-all[i]) > 3) panel++;
      }
      // The first instances live on the panes. Isolate them without changing
      // depth testing. WebGL reads pixels from the bottom of the frame.
      drops.geometry.instanceCount = 960;
      const beads = wet(0), paused = wet(0), later = wet(.05);
      rain.dispose();
      seat.update(rig,camera,point,0,true,null,false);
      const unlit = draw();
      seat.dispose();
      const error = gl.getError();
      renderer.dispose();
      renderer.forceContextLoss();
      return { extra, error, pane: changed(dry,beads,h/2,h), panel,
        pause: changed(beads,paused,0,h), motion: changed(beads,later,0,h),
        legends: changed(dry,unlit,0,h/3) };
    });
    console.log(result);
    assert.deepEqual(errors, []);
    assert.equal(result.error, 0);
    assert.equal(result.extra, 1);
    assert.equal(result.panel, 0, 'no rain over the controls');
    assert.ok(result.pane > 500 && result.pane < 18000, 'glass remains transparent');
    assert.equal(result.pause, 0);
    assert.ok(result.motion > 500);
    assert.ok(result.legends > 100, 'backlight reaches the panel lettering');
    console.log('PASS Chrome A350 glass coverage, depth, motion, legend lighting and draw budget');
  } finally { await browser.close(); }
}
