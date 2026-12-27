// After the local A350 build, run node tools/serve.mjs 5853 --loopback
// and node tests/a350-doors-webgl.mjs [--wasm].
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import layout from '../src/aircraft/a350/layout.json' with { type: 'json' };

async function inspect({ cargo, passenger }) {
  const { Box3, Matrix4, Vector3 } = await import('three');
  const { rig, renderer, camera } = window.__a350;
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

  // Measure the actual pin centres after Draco quantisation. Work in aircraft
  // coordinates so the preview's parked attitude does not affect the result.
  function pin(vertices, origin, low, high) {
    const bounds = new Box3();
    for (let i = 0; i < vertices.count; i++) {
      p.fromBufferAttribute(vertices, i).sub(origin);
      if (Math.min(Math.abs(p.y - low), Math.abs(p.y - high)) > .002) continue;
      if (Math.abs(Math.hypot(p.x, p.z) - .043) < .002) bounds.expandByPoint(p);
    }
    if (bounds.isEmpty() || bounds.max.y - bounds.min.y < .55) throw Error('missing vertical pin');
    return bounds.translate(origin);
  }
  const plugs = passenger.flatMap((_, i) => ['L', 'R'].map((side) => {
    const node = at('door_' + (i + 1) + side);
    const fixed = pin(frame, node.position, -.28, .28);
    const guide = pin(node.geometry.attributes.position, new Vector3(0, 0, .77), -.32, .30);
    node.geometry.computeBoundingBox();
    return { node, fixed, guide, jamb: node.position.z + node.geometry.boundingBox.min.z };
  }));
  const arms = at('a350_swing_arms'), matrix = new Matrix4(), centre = new Vector3();
  let draws = 0;
  arms.onAfterRender = () => draws++;
  function render(expected) {
    draws = 0;
    renderer.render(rig.object.parent, camera);
    if (draws !== expected) throw Error('swing arm draws ' + draws);
  }
  render(0);
  let gap = 0;
  for (let step = 1; step <= 240; step++) {
    pose(step / 240);
    if (!arms.visible || arms.count !== 2 * plugs.length) throw Error('missing swing arms');
    if (step % 60 === 0) render(1);
    for (const { node, fixed, guide, jamb } of plugs) {
      if (!node.visible || node.rotation.y) throw Error(node.name + ' orientation');
      if (step === 240 && node.position.z + node.geometry.boundingBox.max.z >= jamb) {
        throw Error(node.name + ' obstructs opening');
      }
      let mates = 0;
      for (let i = 0; i < arms.count; i++) {
        arms.getMatrixAt(i, matrix);
        p.setFromMatrixPosition(matrix);
        if (!fixed.containsPoint(p)) continue;
        mates++;
        fixed.getCenter(centre);
        gap = Math.max(gap, Math.hypot(p.x - centre.x, p.z - centre.z));
        p.set(0, 0, .77).applyMatrix4(matrix).sub(node.position);
        if (!guide.containsPoint(p)) throw Error(node.name + ' guide travel ' + step);
        guide.getCenter(centre);
        gap = Math.max(gap, Math.hypot(p.x - centre.x, p.z - centre.z));
      }
      if (mates !== 2) throw Error(node.name + ' jamb travel ' + step);
    }
  }
  if (gap > .002) throw Error('arm alignment ' + gap);
  const triangles = arms.count * arms.geometry.attributes.position.count / 3;
  rig.update(4, { gear: 1, onGround: true, wheelSpeed: 1, doors: 1 });
  if (arms.visible || at('door_FWD').rotation.z) throw Error('service interlock');
  render(0);
  return { maxPinErrorMm: gap * 1000, armTriangles: triangles };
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
  const result = await page.evaluate(inspect, layout);
  assert.deepEqual(errors, []);
  console.log('PASS', backend, 'A350 service, decoded hold hinges, plug arms and clearance', result);
} finally {
  await browser.close();
}
