// After the local A350 build, run node tools/serve.mjs 5853 --loopback
// and node tests/a350-doors-webgl.mjs [--wasm].
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import layout from '../src/aircraft/a350/layout.json' with { type: 'json' };

async function inspect({ cargo }) {
  const { Vector3 } = await import('three');
  const { rig, renderer } = window.__a350;
  renderer.setAnimationLoop(null);
  const at = (name) => rig.object.getObjectByName(name);
  const pose = (doors) => rig.update(4, { onGround: true, gear: 1, doors });
  const p = new Vector3();
  const frame = at('airframe').geometry.attributes.position;
  pose(0);
  for (const [key, side, , , width] of cargo) {
    const node = at('door_' + key), hinge = node.position.clone();
    const skin = node.geometry.attributes.position;
    // Sample both ends of every pin and knuckle in the decoded mesh.
    const count = width > 1 ? 3 : 2;
    for (let j = 0; j < count; j++) {
      const z = width * .32 * (2 * j / (count - 1) - 1);
      for (const [vertices, radius, half] of [[frame, .026, .127], [skin, .048, .064]]) {
        let ends = 0;
        for (let i = 0; i < vertices.count; i++) {
          p.fromBufferAttribute(vertices, i);
          if (vertices === frame) p.sub(hinge);
          if (Math.abs(Math.abs(p.z - z) - half) > .002) continue;
          if (Math.abs(Math.hypot(p.x, p.y) - radius) < .002) ends |= p.z > z ? 1 : 2;
        }
        if (ends !== 3) throw Error(key + ' hinge at ' + z);
      }
    }
    let last = 0;
    for (let step = 0; step <= 120; step++) {
      pose({ [key]: step / 120 });
      const angle = side * node.rotation.z;
      if (!node.visible || !node.position.equals(hinge) || angle < last || angle - last > .04) {
        throw Error(key + ' hinge travel ' + step);
      }
      last = angle;
      for (let i = 0; i < skin.count; i++) {
        p.fromBufferAttribute(skin, i);
        if (p.y > -.25) continue;
        const x = p.x;
        p.applyQuaternion(node.quaternion);
        if (side * (p.x - x) < -.001 || (step === 120 && p.y < 0)) throw Error(key + ' clearance ' + step);
      }
    }
    pose(0);
    if (node.rotation.z !== 0) throw Error(key + ' return');
  }
}

const base = 'http://127.0.0.1:5853/';
const backend = process.argv.includes('--wasm') ? 'wasm' : 'js';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--mute-audio', '--disable-background-networking', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 660, height: 480 } });
  const errors = [];
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(base)) return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()); });
  await page.goto(base + 'src/aircraft/a350/preview.html?mute=1&telemetry=0&view=service&fdm=' + backend);
  await page.waitForFunction(() => window.__a350?.renderer.info.render.frame > 1, null, { timeout: 15000 });
  assert.ok((await page.locator('#status').textContent()).includes(backend.toUpperCase()));
  await page.click('#service');
  await page.waitForFunction(() => __a350.rig.object.getObjectByName('door_FWD').rotation.z > .02);
  await page.evaluate(inspect, layout);
  assert.deepEqual(errors, []);
  console.log('PASS', backend, 'A350 service, decoded hold hinges and overhead clearance');
} finally {
  await browser.close();
}
