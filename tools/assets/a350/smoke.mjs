// node tools/serve.mjs 5832 --loopback, then node tools/assets/a350/smoke.mjs [--wasm]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5832/';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--mute-audio', '--disable-background-networking', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.setDefaultTimeout(10000);
  const fetched = new Set();
  page.on('request', (r) => { if (r.url().endsWith('.glb') || r.url().includes('.glb?')) fetched.add(new URL(r.url()).pathname.split('/').pop()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('draw error')) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()); });
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(base)) return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  const variants = ['fdm=js', 'lod=1'];
  if (process.argv.includes('--wasm')) variants.push('fdm=wasm');
  for (const variant of variants) {
    fetched.clear();
    await page.goto(base + 'src/aircraft/a350/preview.html?mute=1&telemetry=0&' + variant);
    await page.waitForFunction(() => window.__a350?.renderer.info.render.frame > 2, null, { timeout: 12000 });
    const xyz = await page.evaluate(async () => {
      const { Box3, Vector3 } = await import('three');
      const { rig } = window.__a350;
      return new Box3().setFromObject(rig.object, true).getSize(new Vector3()).toArray();
    });
    assert.ok(Math.abs(xyz[0] - 64.75) < .02 && Math.abs(xyz[2] - 66.8) < .02, 'decoded bounds ' + xyz);
    assert.deepEqual([...fetched], [variant === 'lod=1' ? 'a350_lod.glb' : 'a350.glb']);
    if (variant !== 'lod=1') {
      await page.keyboard.press('l');
      await page.waitForFunction(() => !__a350.rig.object.getObjectByName('a350_lamps').visible);
      await page.keyboard.press('l');
      await page.waitForFunction(() => __a350.rig.object.getObjectByName('a350_lamps').visible);
      await page.keyboard.press('u');
      await page.waitForFunction(() => __a350.rig.object.getObjectByName('door_FWD').rotation.z > .05);
      await page.keyboard.press('0');
      await page.waitForFunction(() => __a350.input.state.throttle === 1 && !__a350.flight.parkingBrake);
      await page.click('#air');
      await page.keyboard.press('g');
      await page.keyboard.press('f');
      await page.waitForFunction(() => __a350.flight.gear > .01 && __a350.flight.getVisualState().slats > 0);
      assert.equal(await page.evaluate(() => __a350.rig.cockpitReady), false);
      await page.keyboard.press('t');
      await page.waitForFunction(() => __a350.rig.cockpitReady);
      const deck = await page.evaluate(() => {
        const { object, screens } = __a350.rig;
        return [object.getObjectByName('interior').parent.visible,
          Object.values(screens).filter((m) => m.material.map?.isCanvasTexture && m.geometry.attributes.uv).length];
      });
      assert.deepEqual(deck, [true, 8]);
      assert.equal(await page.evaluate(() => __a350.camera.fov), 100);
      await page.mouse.move(450, 280);
      await page.mouse.wheel(0, -1500);
      await page.waitForFunction(() => __a350.camera.fov === 22);
      await page.mouse.wheel(0, 1500);
      await page.waitForFunction(() => __a350.camera.fov === 100);
      await page.keyboard.press('c');
      await page.waitForFunction(() => __a350.camera.fov === 34 && __a350.rig.object.getObjectByName('interior').parent.visible);
      assert.equal(await page.evaluate(() => __a350.rig.object.children[0].visible), false);
      assert.deepEqual([...fetched], ['a350.glb', 'a350_cockpit.glb']);
      await page.keyboard.press('t');
      assert.equal(await page.evaluate(() => __a350.rig.object.getObjectByName('interior').parent.visible), false);
      await page.keyboard.press('p');
      const altitude = await page.evaluate(() => __a350.flight.altitude);
      assert.ok(altitude > 400);
      await page.click('#final');
      await page.waitForFunction(() => __a350.flight.autopilot.mode.includes('G/S') && __a350.flight.gear === 1);
      await page.keyboard.press('r');
      await page.waitForFunction(() => __a350.flight.onGround && __a350.flight.parkingBrake);
    }
    assert.deepEqual(errors, []);
    console.log('PASS Chrome', variant, 'decoded XYZ', xyz.map((n) => n.toFixed(3)).join(' × '));
  }
} finally {
  await browser.close();
}
