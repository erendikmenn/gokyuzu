// node tools/serve.mjs 5832 --loopback, then node tools/assets/a350/smoke.mjs [--wasm]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

async function inspectDeck() {
  const { Raycaster, Vector3 } = await import('three');
  const { object, screens, eye } = __a350.rig;
  object.updateMatrixWorld(true);
  const cabin = object.getObjectByName('interior');
  const origin = object.localToWorld(eye.pilot.clone());
  const ray = new Raycaster(), hidden = [], pages = [];
  const large = [];
  for (const seat of [eye.pilot, eye.copilot]) {
    ray.set(object.localToWorld(seat.clone()), new Vector3(0, -.07, -1).transformDirection(object.matrixWorld));
    if (ray.intersectObject(cabin, true).length) hidden.push('runway');
  }
  for (const [name, mesh] of Object.entries(screens)) {
    const { map } = mesh.material;
    if (map?.isCanvasTexture && mesh.geometry.attributes.uv) pages.push(map.name);
    if (map.image.width !== 1200 || map.image.height !== 750) continue;
    large.push(name);
    const pos = mesh.geometry.attributes.position;
    const center = new Vector3();
    for (let i = 0; i < pos.count; i++) center.add(new Vector3().fromBufferAttribute(pos, i));
    center.divideScalar(pos.count);
    // Look through the pilot's eye, including the upper mode strip below the brow.
    for (let i = 0; i < pos.count; i++) {
      const p = new Vector3().fromBufferAttribute(pos, i).lerp(center, .08);
      ray.set(origin, mesh.localToWorld(p).sub(origin).normalize());
      const hit = ray.intersectObject(cabin, true)[0]?.object;
      if (hit !== mesh) hidden.push([name, i, hit?.name]);
    }
  }
  return { visible: cabin.parent.visible, hidden, large: large.sort(), pages: pages.sort() };
}

async function inspectTravel(page) {
  const closed = await page.evaluate(() => {
    const { rig, flight } = __a350;
    const part = (name) => rig.object.getObjectByName(name);
    const wing = part('ctl_spoiler_L_3'), sleeve = part('reverser_1');
    const z = sleeve.position.z, flap = part('ctl_flap_R_1').rotation.x;
    document.getElementById('mechanics').click();
    return { z, flap, neutral: wing.rotation.x === 0 && sleeve.position.z === z,
      time: flight.getVisualState().time, flaps: flight.getVisualState().flaps };
  });
  assert.ok(closed.neutral);
  await page.waitForFunction((z) => {
    const part = (name) => __a350.rig.object.getObjectByName(name);
    const travel = part('reverser_1').position.z - z;
    return travel > .05 && travel < .57 && part('ctl_spoiler_L_3').rotation.x < -.03;
  }, closed.z);
  const waitTravel = (u) => page.waitForFunction(({ z, u }) => {
    const part = (name) => __a350.rig.object.getObjectByName(name);
    return Math.abs(part('reverser_1').position.z - z - .62 * u) < .00001
      && Math.abs(2 * Math.acos(part('ctl_spoiler_R_8').quaternion.w) - 51 * Math.PI / 180 * u) < .00001;
  }, { z: closed.z, u });
  await waitTravel(1);
  assert.ok(await page.evaluate(() => {
    const slider = document.getElementById('travel');
    const wing = __a350.rig.object.getObjectByName('ctl_spoiler_R_8');
    const angle = wing.rotation.x;
    slider.value = 40;
    slider.dispatchEvent(new Event('input'));
    return wing.rotation.x === angle;
  }));
  await waitTravel(.4);
  assert.deepEqual(await page.evaluate(() => {
    const { time, flaps } = __a350.flight.getVisualState();
    return [time, flaps];
  }), [closed.time, closed.flaps]);
  await page.selectOption('#presets', 'reverse');
  await page.waitForFunction(() => __a350.camera.position.y - __a350.flight.position.y < -3);
  await page.click('#mechanics');
  await page.waitForFunction((z) => {
    const travel = __a350.rig.object.getObjectByName('reverser_1').position.z - z;
    return travel > .01 && travel < .23;
  }, closed.z);
  await page.waitForFunction(() => !document.getElementById('pause').disabled);
  await waitTravel(0);
  assert.equal(await page.evaluate(() => __a350.rig.object.getObjectByName('ctl_flap_R_1').rotation.x), closed.flap);
  await page.selectOption('#presets', 'apron');
}

async function checkBrakes(page) {
  // Release a long press during a paused inspection. Restore the pilot's
  // deployed pose first, then stow on resuming the flight clock.
  await page.keyboard.down('k');
  await page.waitForFunction(() => __a350.rig.object.getObjectByName('ctl_spoiler_L_3').quaternion.w < .947);
  await page.keyboard.press('p');
  const time = await page.evaluate(() => __a350.flight.getVisualState().time);
  await page.click('#mechanics');
  await page.keyboard.up('k');
  await page.waitForFunction(() => __a350.rig.object.getObjectByName('ctl_spoiler_R_1').rotation.x < -.08);
  await page.click('#mechanics');
  await page.waitForFunction(() => !document.getElementById('pause').disabled);
  assert.deepEqual(await page.evaluate(() => [__a350.flight.getVisualState().time, __a350.flight.speedbrake]), [time, 1]);
  await page.keyboard.press('p');
  await page.waitForFunction(() => !__a350.flight.speedbrake && __a350.rig.object.getObjectByName('ctl_spoiler_L_3').rotation.x < -.05);
  await page.waitForFunction(() => !__a350.rig.object.getObjectByName('ctl_spoiler_L_3').rotation.x);
  await page.click('#mechanics');
  await page.waitForFunction(() => __a350.rig.object.getObjectByName('ctl_spoiler_R_1').rotation.x < -.08);
  await page.click('#reset');
  await page.waitForFunction(() => document.getElementById('movement').hidden && __a350.flight.parkingBrake
    && !__a350.rig.object.getObjectByName('ctl_spoiler_R_1').rotation.x);
  await page.keyboard.press('k');
  await page.waitForFunction(() => __a350.rig.object.getObjectByName('ctl_spoiler_L_3').rotation.x < -.08);
  assert.ok(await page.evaluate(() => {
    document.getElementById('reset').click();
    document.getElementById('pause').click();
    return !__a350.rig.object.getObjectByName('ctl_spoiler_L_3').rotation.x && !__a350.flight.speedbrake;
  }));
  await page.keyboard.press('p');
}

const base = 'http://127.0.0.1:' + Number(process.env.A350_PORT || 5832) + '/';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--mute-audio', '--disable-background-networking', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.setDefaultTimeout(10000);
  const fetched = new Set();
  const modules = new Set();
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (/\/a350\/(displays|efis)\.js$/.test(path)) modules.add(path);
  });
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
    modules.clear();
    await page.goto(base + 'src/aircraft/a350/preview.html?mute=1&telemetry=0&' + variant);
    await page.waitForFunction(() => window.__a350?.renderer.info.render.frame > 2, null, { timeout: 12000 });
    const xyz = await page.evaluate(async () => {
      const { Box3, Vector3 } = await import('three');
      const { rig } = window.__a350;
      return new Box3().setFromObject(rig.object, true).getSize(new Vector3()).toArray();
    });
    assert.ok(Math.abs(xyz[0] - 64.75) < .02 && Math.abs(xyz[2] - 66.8) < .02, 'decoded bounds ' + xyz);
    assert.deepEqual([...fetched], [variant === 'lod=1' ? 'a350_lod.glb' : 'a350.glb']);
    assert.equal(modules.size, 0);
    if (variant !== 'lod=1') {
      await inspectTravel(page);
      await checkBrakes(page);
      await page.keyboard.press('l');
      await page.waitForFunction(() => !__a350.rig.object.getObjectByName('a350_lamps').visible);
      await page.keyboard.press('l');
      await page.waitForFunction(() => __a350.rig.object.getObjectByName('a350_lamps').visible);
      await page.keyboard.press('u');
      await page.waitForFunction(() => __a350.rig.object.getObjectByName('door_FWD').rotation.z > .05);
      await page.keyboard.press('0');
      await page.waitForFunction(() => __a350.input.state.throttle === 1 && !__a350.flight.parkingBrake);
      await page.keyboard.down('b');
      await page.waitForFunction(() => __a350.flight.brakes === 1);
      assert.equal(await page.evaluate(() => Math.abs(__a350.rig.object.getObjectByName('ctl_spoiler_L_3').rotation.x)), 0);
      await page.keyboard.up('b');
      await page.waitForFunction(() => __a350.flight.brakes === 0);
      await page.click('#air');
      await page.waitForFunction(() => !__a350.flight.onGround && document.getElementById('mechanics').textContent==='Takımı incele');
      await page.click('#mechanics');
      const frozen = await page.evaluate(()=>[...__a350.flight.position.toArray(), __a350.flight.gear]);
      await page.waitForFunction(() => document.getElementById('service').disabled &&
        Math.abs(__a350.rig.object.getObjectByName('gear_main_L').rotation.z) < .04);
      await page.waitForTimeout(220);
      assert.deepEqual(await page.evaluate(()=>[...__a350.flight.position.toArray(), __a350.flight.gear]), frozen);
      assert.equal(await page.inputValue('#presets'),'retract');
      await page.click('#mechanics');
      await page.waitForFunction(()=>!document.getElementById('pause').disabled && __a350.flight.gear===0);
      await page.keyboard.press('g');
      await page.keyboard.press('f');
      await page.waitForFunction(() => __a350.flight.gear > .01 && __a350.flight.getVisualState().slats > 0);
      assert.equal(await page.evaluate(() => __a350.rig.cockpitReady), false);
      await page.keyboard.press('t');
      await page.waitForFunction(() => __a350.rig.cockpitReady);
      const deck = await page.evaluate(inspectDeck);
      assert.equal(modules.size, 2);
      assert.deepEqual(deck, { visible: true, hidden: [],
        large: ['screen_ecam', 'screen_efis_capt', 'screen_efis_fo', 'screen_mfd', 'screen_ois_capt', 'screen_ois_fo'],
        pages: ['capt', 'chart', 'data', 'ecam', 'fcu', 'fo', 'isis', 'mfd'].map((id) => 'a350.' + id) });
      assert.equal(await page.evaluate(() => __a350.camera.fov), 100);
      await page.keyboard.press('k');
      await page.waitForFunction(() => {
        const lever = __a350.rig.object.getObjectByName('lever_L').rotation.x;
        return __a350.flight.speedbrake === 1 && lever > -.7 && lever < .65 && __a350.flight.spoilers > 0;
      });
      await page.keyboard.press('k');
      await page.waitForFunction(() => !__a350.flight.speedbrake && !__a350.flight.spoilers
        && __a350.rig.object.getObjectByName('lever_L').rotation.x === -.75);
      // Project the actual lower tab row of the slanted captain's OIS to CSS pixels.
      await page.keyboard.press('p');
      const tabPositions = await page.evaluate(async () => {
        const { Vector3 } = await import('three');
        const { camera, rig } = __a350;
        const mesh = rig.screens.screen_ois_capt;
        const { uv, position } = mesh.geometry.attributes;
        return [.375, .625].map((u) => {
          const pt = new Vector3();
          for (let i = 0; i < uv.count; i++) {
            const w = (uv.getX(i) ? u : 1 - u) * (uv.getY(i) ? .046 : .954);
            pt.addScaledVector(new Vector3().fromBufferAttribute(position, i), w);
          }
          mesh.localToWorld(pt).project(camera);
          return [(pt.x + 1) * innerWidth / 2, (1 - pt.y) * innerHeight / 2];
        });
      });
      for (const [i, name] of ['a350.perf', 'a350.chart'].entries()) {
        await page.mouse.click(...tabPositions[i]);
        assert.equal(await page.evaluate(() => __a350.rig.screens.screen_ois_capt.material.map.name), name);
        assert.equal(await page.evaluate(() => __a350.rig.screens.screen_mfd.material.map.name), 'a350.mfd');
      }
      await page.keyboard.press('p');
      await page.mouse.move(450, 280);
      await page.mouse.wheel(0, -1500);
      await page.waitForFunction(() => __a350.camera.fov === 22);
      await page.mouse.wheel(0, 1500);
      await page.waitForFunction(() => __a350.camera.fov === 100);
      await page.keyboard.press('c');
      await page.waitForFunction(() => __a350.camera.fov === 34 && __a350.rig.object.getObjectByName('interior').parent.visible);
      for (const fov of [44, 78, 73]) {
        await page.keyboard.press('c');
        await page.waitForFunction((n) => __a350.camera.fov === n, fov);
      }
      assert.equal(await page.evaluate(() => __a350.rig.object.children[0].visible), false);
      assert.deepEqual([...fetched], ['a350.glb', 'a350_cockpit.glb']);
      await page.keyboard.press('t');
      assert.equal(await page.evaluate(() => __a350.rig.object.getObjectByName('interior').parent.visible), false);
      assert.equal(await page.evaluate(() => __a350.renderer.getPixelRatio()), 1);
      const versions = () => page.evaluate(() => Object.fromEntries(Object.entries(__a350.rig.screens).map(([k, m]) => [k, m.material.map.version])));
      const stopped = await versions();
      const frame = await page.evaluate(() => __a350.renderer.info.render.frame);
      await page.waitForFunction((n) => __a350.renderer.info.render.frame > n + 2, frame);
      assert.deepEqual(await versions(), stopped, 'hidden displays must stop uploading');
      await page.keyboard.press('p');
      const altitude = await page.evaluate(() => __a350.flight.altitude);
      assert.ok(altitude > 400);
      await page.click('#final');
      await page.waitForFunction(() => __a350.flight.autopilot.mode.includes('G/S') && __a350.flight.gear === 1);
      await page.keyboard.press('r');
      await page.waitForFunction(() => __a350.flight.onGround && __a350.flight.parkingBrake);
      await page.keyboard.press('t');
      await page.waitForFunction(() => __a350.rig.object.getObjectByName('park_brake').rotation.y === 0);
      const parked = await versions();
      await page.keyboard.press('0');
      await page.waitForFunction(() => {
        const part = (name) => __a350.rig.object.getObjectByName(name);
        return part('park_brake').rotation.y > 1 && part('throttle_L').rotation.x < -.5
          && part('throttle_R').rotation.x < -.5;
      });
      await page.waitForFunction((v) => __a350.rig.screens.screen_ecam.material.map.version > v, parked.screen_ecam);
      assert.deepEqual((await page.evaluate(inspectDeck)).hidden, [], 'TOGA sight lines');
    }
    assert.deepEqual(errors, []);
    console.log('PASS Chrome', variant, 'decoded XYZ', xyz.map((n) => n.toFixed(3)).join(' × '));
  }
} finally {
  await browser.close();
}
