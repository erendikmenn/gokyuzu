// TMPDIR="$PWD/.cache" node tests/world-airfield-webgl.mjs [--snapshot LTFM] [--capture] [--log-depth]
// Intercept the loopback origin in Chrome. No running server or remote tiles required.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { searchAirports } from '../src/maps/world/catalog.js';
import { chooseStrip } from '../src/maps/world/runway.js';
import spec from '../src/aircraft/a320neo/spec.js';

const base = 'http://127.0.0.1:5884';
const capture = process.argv.includes('--capture'), log = process.argv.includes('--log-depth');
const index = process.argv.indexOf('--snapshot');
let strip = { width: 45, length: 3000, margin: 100, extension: 300, elevation: 0, heading: .55,
  ends: [{ ident: '17R' }, { ident: '35L' }], field: { id: 'LOCAL', type: 'large_airport' } };
if (index >= 0) {
  const db = createWorldAirports({ baseURL: '.cache/world-airports',
    loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
  const [field] = await searchAirports(process.argv[index + 1] || 'LTFM', db);
  const result = chooseStrip(field, spec);
  assert.ok(result.strip, result.reason);
  strip = JSON.parse(JSON.stringify(result.strip));
}
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== base) { errors.push(origin); return route.abort(); }
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `
      <link rel="icon" href="data:,"><script type="importmap">{"imports":{
        "three":"/node_modules/three/build/three.module.js",
        "three/addons/":"/node_modules/three/examples/jsm/"}}</script>` });
    if (/^\/(src|node_modules\/three)\/[\w./-]+\.js$/.test(pathname)) {
      return route.fulfill({ path: '.' + pathname, contentType: 'text/javascript' });
    }
    if (/^\/surface\/(earth|v1\/\d+\/\d+\/\d+)\.webp$/.test(pathname)) {
      const path = pathname.slice(9).replace(/^v1\/(\d+)\/(\d+)\/(\d+)/, 'v1/$1-$2-$3');
      try {
        const body = await readFile('.cache/global/' + path);
        return route.fulfill({ contentType: 'image/webp', body });
      } catch (e) { if (e.code === 'ENOENT') return route.fulfill({ status: 204 }); throw e; }
    }
    errors.push(pathname);
    return route.abort();
  });
  await page.goto(base + '/?telemetry=0');
  const result = await page.evaluate(async ({ strip, log, capture }) => {
    const T = await import('three');
    const { runwaySurface } = await import('/src/maps/world/runway-surface.js');
    const { sky } = await import('/src/maps/world/runway-view.js');
    const renderer = new T.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: log });
    renderer.setSize(1120, 650);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(39, 1120 / 650, .65, log ? 118000 : 11000);
    scene.environment = scene.background = sky();
    scene.environmentIntensity = .76;
    scene.fog = new T.FogExp2(0xd1e2f0, .00018);
    const sun = new T.DirectionalLight(0xffefd0, 2.65);
    sun.position.set(-32, 58, 23);
    scene.add(sun, new T.HemisphereLight(0xdeedff, 0xb3ab99, .75));
    let floor;
    if (strip.origin) {
      const { createWorldFloor } = await import('/src/maps/world/surface-view.js');
      floor = createWorldFloor(renderer, scene, strip.elevation, strip.origin);
      for (let i = 0; i < 100; i++) {
        floor.update({ ...strip.origin, altitudeM: 300 }, .08);
        if (i > 35 && !floor.stats.pending) break;
        await new Promise(requestAnimationFrame);
      }
    } else {
      const ground = new T.Mesh(new T.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ color: 0x606547 }));
      ground.position.y = -.35;
      ground.renderOrder = 2;
      scene.add(ground);
    }
    const root = runwaySurface(strip);
    const local = (x, y, z) => root.localToWorld(new T.Vector3(x, y, z));
    const shots = {}, calls = [], length = strip.length;
    scene.add(root);
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const centre = () => {
      gl.readPixels(560, 325, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel];
    };
    const samples = [];
    for (const [name, x, y, z, tx, tz] of [
      ['approach', 0, 56, 275, 0, -180], ['touchdown', -5, 14, -246, 0, -318],
      ['descent', -310, 440, 350, 0, -380], ['apron', 95, 225, -length / 2 + 158, 0, -length / 2],
      ['reverse', 0, 60, -length - 285, 0, 180 - length],
    ]) {
      camera.position.copy(local(x, y, z));
      camera.lookAt(local(tx, 0, tz));
      // Warm the environment convolution before counting surface draws.
      if (!calls.length) renderer.render(scene, camera);
      root.visible = false;
      renderer.render(scene, camera);
      const baseCalls = renderer.info.render.calls, before = centre();
      root.visible = true;
      renderer.render(scene, camera);
      calls.push(renderer.info.render.calls - baseCalls);
      samples.push([before, centre()]);
      if (capture) shots[name] = renderer.domElement.toDataURL('image/jpeg', .95).split(',')[1];
    }
    return { calls, samples, shots, uploaded: floor?.stats.uploaded, glError: gl.getError() };
  }, { strip, log, capture });
  assert.deepEqual(errors, []);
  assert.equal(result.glError, 0);
  assert.deepEqual(result.calls, [3, 3, 3, 3, 3]);
  assert.ok(result.samples.every(([a, b]) => a.some((value, i) => value !== b[i])));
  if (strip.origin) assert.ok(result.uploaded > 0);
  if (capture) {
    await mkdir('.cache/airfield', { recursive: true });
    for (const [key, bytes] of Object.entries(result.shots)) {
      await writeFile('.cache/airfield/' + strip.field.id + '-' + key + '.jpg', Buffer.from(bytes, 'base64'));
    }
  }
  console.log('PASS  Chrome WebGL', strip.field.id, log ? 'log' : 'linear', 'depth, 3 draws, 5 views, tiles', result.uploaded ?? 0);
} finally {
  await browser.close();
}
