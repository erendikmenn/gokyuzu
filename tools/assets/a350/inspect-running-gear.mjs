// node tools/serve.mjs 5845 --loopback
// node tools/assets/a350/inspect-running-gear.mjs <unique-label> [js|wasm]
// Compare identical local GLB views across builds. Write only to the ignored cache.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import layout from '../../../src/aircraft/a350/layout.json' with { type: 'json' };

const base = 'http://127.0.0.1:5845/';
const [label, backend = 'js'] = process.argv.slice(2);
assert.match(label, /^[a-z0-9-]+$/);
assert.ok(['js', 'wasm'].includes(backend));
if (!existsSync('.cache')) mkdirSync('.cache');
assert.ok(lstatSync('.cache').isDirectory());
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--mute-audio', '--disable-background-networking', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 560 } });
  const errors = [];
  const wasm = 'wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm';
  await page.route('**/*', (route) => {
    if (route.request().url() === base + '.cache/a350-wasm/' + wasm && !existsSync('.cache/a350-wasm/' + wasm)) {
      return route.fulfill({ path: 'rust/target/' + wasm, contentType: 'application/wasm' });
    }
    if (route.request().url().startsWith(base)) return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()); });
  const preview = base + 'src/aircraft/a350/preview.html?mute=1&telemetry=0&';
  await page.goto(preview + 'fdm=' + backend);
  await page.waitForFunction(() => window.__a350?.renderer.info.render.frame > 2, null, { timeout: 15000 });
  assert.ok((await page.locator('#status').textContent()).includes(backend.toUpperCase()));
  const shots = await page.evaluate(async (g) => {
    const { Vector3 } = await import('three');
    const { rig, renderer, camera } = __a350;
    renderer.setAnimationLoop(null);
    const root = rig.object, scene = root.parent;
    const at = (name) => root.getObjectByName(name);
    const result = {};
    const sleeve = at('reverser_1').position.z;
    function take(key, target, offset, gear = 1, reverser = 0) {
      rig.update(0, { gear, onGround: gear === 1, engines: [{ reverser }, { reverser }] });
      for (const leg of ['nose', 'main_L', 'main_R']) {
        if (at('gear_' + leg).visible !== (gear > .16)) throw Error('gear visibility ' + leg);
      }
      if (Math.abs(at('reverser_1').position.z - sleeve - .62 * reverser) > .0001) throw Error('sleeve travel');
      const p = new Vector3(...target).sub(new Vector3(0, g.datum, g.cg));
      camera.position.copy(root.localToWorld(p.clone().add(new Vector3(...offset))));
      camera.lookAt(root.localToWorld(p));
      camera.fov = 34;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      result[key] = renderer.domElement.toDataURL('image/png').split(',')[1];
    }
    at('fan_1').rotation.z = 0;
    take('fan', [-g.engineX, 2.73, g.engineFront + .65], [-1.1, .4, -7.9]);
    take('cowl', [-g.engineX, 2.9, g.engineFront + 3], [-9.7, .95, -3.4]);
    take('reverse', [-g.engineX, 2.7, g.engineFront + 4.1], [-8, -.2, 5.6], 1, 1);
    take('nozzle', [-g.engineX, 3.08, g.engineFront + 5.9], [-2.65, -.97, 5.27]);
    take('main', [-g.track / 2, 1.08, g.nose + g.wheelbase], [-5.8, .33, -1.8]);
    take('axle', [-g.track / 2, .96, g.nose + g.wheelbase - .96], [.55, .16, -3.45]);
    take('nose', [0, 1.2, g.nose], [-2.9, -.07, -3.1]);
    take('fold', [-3.6, 1.8, g.nose + g.wheelbase], [-6, -.8, -6], .55);
    take('up', [-3.6, 1.8, g.nose + g.wheelbase], [-6, -.8, -6], 0);
    take('nose-up', [0, 2.1, g.nose - 1], [-3.8, -.94, -4.4], 0);
    // Exercise the decoded hierarchy after a full gear cycle.
    rig.update(.1, { gear: 1, onGround: true, wheelSpeed: 7, lights: { taxi: true },
      engines: [{ n1: .4 }, { n1: .5 }] });
    if (!at('a350_lamps').visible || !at('fan_1').rotation.z) throw Error('taxi light or fan');
    for (const contact of rig.contacts) {
      const wheel = at(contact.name.replace('contact_', 'wheel_'));
      const r = contact.kind === 'nose' ? g.noseRadius : g.mainRadius;
      if (Math.abs(wheel.rotation.x + .7 / r) > .0001) throw Error('wheel rotation ' + wheel.name);
    }
    return result;
  }, layout);
  if (backend === 'js') {
    await page.goto(preview + 'lod=1');
    await page.waitForFunction(() => window.__a350?.renderer.info.render.frame > 2, null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => {
      let meshes = 0;
      __a350.rig.object.traverse((o) => { if (o.isMesh) meshes++; });
      return meshes;
    }), 1);
  }
  assert.deepEqual(errors, []);
  for (const [key, data] of Object.entries(shots)) {
    writeFileSync('.cache/' + label + '-' + key + '.png', Buffer.from(data, 'base64'), { flag: 'wx' });
  }
  console.log('PASS', backend, Object.keys(shots));
} finally {
  await browser.close();
}
