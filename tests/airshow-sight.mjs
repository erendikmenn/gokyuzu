// Use a local game server with the built aircraft and TR assets.
// node tests/airshow-sight.mjs [port] [--land]     (--land flies each approach in real time)
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const port = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) || 5173);
assert.ok(Number.isSafeInteger(port) && port > 0 && port < 65536);
const land = process.argv.includes('--land');
const browser = await chromium.launch({
  args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
});

async function sightlines(page, distances) {
  const blocked = await page.evaluate(async distances => {
    const { Raycaster, Vector3 } = await import('/__qa/three.core.js');
    const { camera, rig, view } = window.__game;
    const { rw } = view.assist.app;
    const solid = [];
    // Cast only into the aircraft. The transparent canopy and glass should
    // not count as obstructions, but the nose and the panel itself should.
    rig.object.traverseVisible(o => {
      if (o.isMesh && o.material.visible && o.material.colorWrite && !o.material.transparent) solid.push(o);
    });
    if (!solid.length || !rig.cockpitReady) throw Error('no cockpit geometry');
    const ray = new Raycaster();
    ray.near = camera.near;
    ray.far = 20;
    const failures = [];
    for (const distance of [...distances, rw.length - 50]) {
      const p = new Vector3(rw.x + rw.dx * distance, rw.elevation + .04, rw.z + rw.dz * distance).project(camera);
      if (!(Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) <= 1)) failures.push([distance, 'off-screen']);
      ray.setFromCamera(p, camera);
      const obstruction = ray.intersectObjects(solid, false)[0];
      if (obstruction) failures.push([distance, obstruction.object.name]);
    }
    return failures;
  }, distances);
  assert.deepEqual(blocked, []);
}

try {
  for (const [aircraft, city, width, height, night] of [
    ['kaan', 'ANK', 1366, 768, 0], ['f35', 'IZM', 844, 390, 1],
    ['f35', 'ANK', 1366, 768, 0], ['kaan', 'IZM', 568, 320, 1]
  ]) {
    const phone = width < 1000;
    const p = await newSilentPage(browser, {
      viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1
    });
    // The runway and distance checks use the active assisted approach.
    await p.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({
      assist: true, assistChosen: true, tutorial: false, muted: true, radio: 'off'
    })));
    // Bundled builds have no import map. Supply the test's raycaster only
    // inside this page and cast against the actual in-game mesh objects.
    await p.route('**/__qa/three.core.js', route => route.fulfill({
      path:fileURLToPath(new URL('../node_modules/three/build/three.core.js',import.meta.url)),
      contentType:'text/javascript',
    }));
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const spawn = 'TR-FINAL-' + city;
    const query = new URLSearchParams({ aircraft, spawn, map: 'tr', night, view: 'cockpit', telemetry: 0 });
    if (phone) { query.set('touch', '1'); query.set('device', 'phone'); }
    await p.goto('http://127.0.0.1:' + port + '/?' + query, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => {
      const g = window.__game;
      return g?.readyAt && g.rig.cockpitReady && g.view.assist?.app?.stage === 'final' && g.view.assist.app.along < 9100;
    }, null, { timeout: 60000 });
    assert.deepEqual(await p.evaluate(() => [__game.def.id, __game.spawn.id, __game.cameraRig.mode]), [aircraft, spawn, 'cockpit']);
    await sightlines(p, [0, 300, 1000]);
    if (land) {
      // The threshold naturally passes below the nose. Keep looking down
      // the runway beyond the aiming point right up to touchdown.
      await p.waitForFunction(() => __game.view.assist.app?.along < 320, null, { timeout: 240000 });
      await sightlines(p, [1000]);
      await p.waitForFunction(() => __game.view.onGround, null, { timeout: 45000 });
      assert.equal(await p.evaluate(() => __game.view.crashed), false);
      await p.keyboard.press('r');
      await p.click('.gk-flight-confirm .accept');
      // The freshly spawned nose starts high for about a second. The far
      // end must be visible immediately. Check the whole strip again at
      // the same point in the approach used before the reset.
      await p.waitForFunction(() => __game.view.assist.app?.along > 9100 && !__game.view.onGround);
      await sightlines(p, []);
      await p.waitForFunction(() => __game.view.assist.app?.along < 9100);
      await sightlines(p, [0, 300, 1000]);
    }
    assert.deepEqual(errors, []);
    await p.close();
    console.log('PASS cockpit sightlines', aircraft, spawn, width, height);
  }
} finally {
  await browser.close();
}
