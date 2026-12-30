// TMPDIR="$PWD/.cache" node tests/world-game-webgl.mjs [--capture] [--night] [--reversed]
// Local catalog and surface snapshots only. Intercept every request in Chrome.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { searchAirports } from '../src/maps/world/catalog.js';

const directory = createWorldAirports({ baseURL: '.cache/world-airports',
  loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
const [field] = await searchAirports('LTFM', directory);
assert.ok(field.runways.length > 1);
const base = 'http://127.0.0.1:5893';
const reversed = process.argv.includes('--reversed');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== base) { errors.push(origin); return route.abort(); }
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `
      <link rel="icon" href="data:,"><script type="importmap">{"imports":{
        "three":"/node_modules/three/build/three.module.js",
        "three/addons/":"/node_modules/three/examples/jsm/"}}</script>` });
    if (['/data/world/airfield-plans.js','/data/world/airfield-gates.js'].includes(pathname) ||
        /^\/(src|node_modules\/three)\/[\w./-]+\.js$/.test(pathname))
      return route.fulfill({ path: '.' + pathname, contentType: 'text/javascript' });
    if (/^\/(earth\.webp|relief\.gz|stone\/\w+\.jpg|v1\/(dem|\d+)\/\d+\/\d+\.(webp|gz))$/.test(pathname)) {
      const path = pathname.replace(/^\/v1\/(\w+)\/(\d+)\/(\d+)/, '/v1/$1-$2-$3');
      try {
        const body = await readFile('.cache/global' + path);
        return route.fulfill({ body, contentType: path.endsWith('.jpg') ? 'image/jpeg' :
          path.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' });
      } catch (e) { if (e.code === 'ENOENT') return route.fulfill({ status: 204 }); throw e; }
    }
    errors.push(pathname);
    return route.abort();
  });
  await page.goto(base + '/?telemetry=0');
  const result = await page.evaluate(async ({ field, capture, night, reversed }) => {
    const T = await import('three');
    const { createSFWorld } = await import('/src/world-sf/index.js');
    const { localFrame } = await import('/src/maps/world/geo.js');
    const frame = localFrame(field);
    const elevation = field.elevationM;
    const map = { id: 'world', field, region: { origin: field, originUTM: [0, 0] },
      utm: { inv: (x, n) => frame.toGlobal(new T.Vector3(x, 0, -n)) } };
    const strips = field.runways.map(r => {
      const { x, z } = frame.toLocal(r.a), b = frame.toLocal(r.b);
      const heading = Math.atan2(b.x - x, z - b.z) * 180 / Math.PI;
      return { width: r.widthM, length: r.lengthM, elevation, id: r.aIdent + '/' + r.bIdent, ends: [
        { x, z, ident: r.aIdent, headingTrue: heading },
        { x: b.x, z: b.z, ident: r.bIdent, headingTrue: heading + 180 },
      ] };
    });
    const runways = { airports: [{ icao: field.id, center: { x: 0, z: 0 }, elevation, runways: strips }] };
    globalThis.irtifaStage = {};
    globalThis.irtifaWorldLive = true;
    globalThis.irtifaEarth = '/earth.webp';
    globalThis.irtifaStone = name => '/stone/' + name + '.jpg';
    globalThis.irtifaSurface = async (id, signal) => {
      if (id === 'istanbul-lamps.gz') return null;
      const r = await fetch('/' + id, { signal });
      return r.status === 200 ? r.arrayBuffer() : null;
    };
    const renderer = new T.WebGLRenderer(reversed ? { reversedDepthBuffer: true, depth: false } :
      { logarithmicDepthBuffer: true, antialias: false });
    let floatDepth;
    if (reversed) {
      const { installFloatDepthTarget } = await import('/src/core/float-depth-target.js');
      floatDepth = installFloatDepthTarget(renderer);
    }
    renderer.setSize(960, 540);
    const camera = new T.PerspectiveCamera(46, 16 / 9, .5, 100000), scene = new T.Scene();
    const world = await createSFWorld({ scene, camera, renderer, map, runways, night, focus: strips[0].ends[0] });
    world.setPlayable();
    const [ground, first, ...others] = world.terrain.object.children;
    const local = (y, z) => first.localToWorld(new T.Vector3(0, y, z));
    const length = first.children[1].geometry.parameters.height;
    const gl = renderer.getContext(), pixel = new Uint8Array(4);
    const draw = () => {
      renderer.render(scene, camera);
      gl.readPixels(480, 270, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel];
    };
    async function settle() {
      for (let i = 0; i < 150; i++) {
        world.update(.1, camera);
        if (i >= 24 && world.terrain.stats.dem && world.terrain.stats.globalRelief && !world.terrain.stats.pending) return;
        await new Promise(requestAnimationFrame);
      }
    }
    const samples = [], shots = {};
    for (const [name, z, target] of [['approach', 400, -210], ['reverse', -length - 400, 210 - length]]) {
      camera.position.copy(local(57, z));
      camera.lookAt(local(0, target));
      await settle();
      first.children[1].visible = false;
      const before = draw();
      first.children[1].visible = true;
      const after = draw();
      samples.push({ before, after });
      if (capture) shots[name] = renderer.domElement.toDataURL('image/jpeg', .92).split(',')[1];
    }
    const { stats } = world.terrain;
    const dem = stats.dem, firstCell = stats.center;
    camera.position.set(32000, 2800, 9000);
    camera.lookAt(38000, 0, 9000);
    await settle();
    // As in main.js the clouds read logarithmic depth only.
    let clouds;
    if (!reversed) {
      const { installClouds } = await import('/src/world-sf/clouds.js');
      clouds = installClouds({ renderer, state: { scene, camera, world, choice: { map: 'world' } },
        wanted: { kind: 'parcali', seed: 5 }, params: new URLSearchParams(location.search) });
    }
    draw();
    if (capture) shots.cruise = renderer.domElement.toDataURL('image/jpeg', .92).split(',')[1];
    return { samples, shots, dem, firstCell, current: stats.center, uploads: stats.uploaded, nextDem: stats.dem,
      global: stats.globalRelief, strips: others.length + 1, depth: ground.material.depthWrite,
      reversed: renderer.capabilities.reversedDepthBuffer && floatDepth?.target?.depthTexture.type === T.FloatType,
      clouds: clouds?.stage.frames, fog: ground.material.fog, glError: gl.getError() };
  }, { field, reversed, capture: process.argv.includes('--capture'), night: process.argv.includes('--night') });
  const { shots, ...stats } = result;
  for (const [name, bytes] of Object.entries(shots))
    await writeFile('.cache/world-game-' + name + '.jpg', Buffer.from(bytes, 'base64'));
  console.log(JSON.stringify(stats));
  assert.deepEqual(errors, []);
  assert.equal(result.glError, 0);
  assert.equal(result.strips, field.runways.length);
  assert.equal(result.dem, '1/208/48');
  assert.equal(result.nextDem, '1/209/48');
  assert.ok(result.global && result.depth && result.uploads > 1);
  assert.ok(result.fog);
  if (reversed) assert.equal(result.reversed, true);
  else assert.ok(result.clouds > 0);
  assert.notEqual(result.firstCell, result.current);
  for (const sample of result.samples) assert.notDeepEqual(sample.before, sample.after);
  console.log('PASS native WebGL LTFM thresholds, depth, overflight and DEM crossing');
} finally { await browser.close(); }
