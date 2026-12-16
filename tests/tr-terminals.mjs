// Silent Chromium QA. Use --baseline <dir> to inject the original five GLBs
// from <dir>/{ist,tr} while keeping every other source and asset identical.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { attach, launch, measure, openGame, POSES, setPose, settle } from '../tools/perf/lib.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  baseline: { type: 'string' }, shots: { type: 'string' }, ids: { type: 'string' }, views: { type: 'string' },
  mobile: { type: 'boolean' }, night: { type: 'boolean' }, flight: { type: 'boolean' }, ms: { type: 'string' },
} });
const port = Number(positionals[0] || 5173);
const { mobile, night, flight } = values;
const duration = Number(values.ms || (flight ? 4050 : 0));
assert.ok(Number.isSafeInteger(port) && port > 0 && port < 65536);
assert.ok(Number.isSafeInteger(duration) && duration >= (flight ? 1000 : 0));
const profile = (mobile ? 'phone' : 'desktop')+'-'+(night ? 'night' : 'day');
const output = values.shots && join(values.shots, values.baseline ? 'before' : 'after', flight ? 'flight' : 'views', profile);
if (output) mkdirSync(output, { recursive: true });

// Aim (X, Z and height from airport datum), bearing, range, eye height and field of view.
const cameras = {
  ltfm: {
    hall: [478, 1434, 19, 337, 259, 54, 45],
    canopy: [711, 1857, 22, 178, 187, 46, 46],
    wing: [681, 1099, 14, 271, 241, 62, 47],
    overview: [671, 1465, 19, 334, 1465, 865, 45],
    apron: [658, 1414, 16, 327, 491, 148, 43],
    land: [705, 1805, 19, 190, 421, 82, 44],
    bridge: [648, 1118, 12, 273, 126, 26, 47],
    roof: [663, 1554, 35, 161, 157, 354, 50],
  },
  ltfj: {
    entrance: [9, -1469, 17, 334, 93, 29, 46],
    curve: [-28, -1454, 17, 328, 242, 94, 44],
    wave: [-65, -1432, 16, 288, 167, 46, 47],
    overview: [-21, -1341, 13, 181, 695, 326, 40],
    apron: [57, -1290, 14, 139, 280, 68, 44],
    land: [5, -1448, 15, 318, 248, 38, 44],
    bridge: [90, -1299, 9, 171, 106, 19, 51],
    roof: [-15, -1373, 18, 194, 185, 174, 58],
  },
  ltba: {
    overview: [-127, -657, 14, 164, 1065, 490, 43],
    apron: [-262, -579, 12, 186, 305, 61, 47],
    land: [-312, -752, 13, 346, 395, 105, 43],
    bridge: [-201, -590, 10, 184, 151, 29, 46],
    roof: [-236, -654, 20, 147, 184, 182, 54],
  },
  ltac: {
    overview: [-365, 986, 13, 315, 697, 346, 41],
    apron: [-385, 918, 14, 314, 248, 63, 47],
    land: [-316, 1014, 14, 137, 309, 66, 48],
    bridge: [-378, 911, 8, 310, 89, 17, 47],
    roof: [-392, 939, 18, 223, 259, 197, 57],
  },
  ltbj: {
    overview: [-583, -95, 14, 105, 682, 350, 44],
    apron: [-544, -107, 16, 65, 397, 90, 45],
    land: [-658, -168, 14, 258, 321, 69, 49],
    bridge: [-534, -44, 11, 100, 115, 22, 47],
    roof: [-676, -271, 18, 172, 232, 193, 61],
  },
};
const ids = (values.ids || 'ltac,ltbj,ltba,ltfj,ltfm').toLowerCase().split(',');
const views = (flight ? 'apron' : values.views || 'overview,apron,feature').split(',');
const feature = { ltfm: 'canopy', ltfj: 'entrance', ltba: 'roof', ltac: 'bridge', ltbj: 'land' };
for (const id of ids) assert.ok(Object.hasOwn(cameras, id), id);

const view = mobile ? { width: 844, height: 390, hasTouch: true, isMobile: true } : { width: 1440, height: 865 };
const { browser, page, log } = await launch({ ...view, extraArgs: ['--mute-audio'],
  settings: { muted: true, tutorial: false, radio: 'off' } });
const frames = [], requests = [];
try {
  await page.addInitScript(() => {
    // Block both output paths before the game starts. No system controls are involved.
    const connect = AudioNode.prototype.connect;
    Object.defineProperty(AudioNode.prototype, 'connect', { value(destination, ...args) {
      if (destination instanceof AudioDestinationNode) return destination;
      return Reflect.apply(connect, this, [destination, ...args]);
    } });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', { value() {
      this.defaultMuted = this.muted = true;
      return Promise.resolve();
    } });
    window.__terminalMuted = true;
  });
  page.on('response', r => {
    if (r.url().includes('_buildings.glb')) requests.push(new URL(r.url()).pathname);
  });
  await page.route('**/*_buildings.glb*', async route => {
    const path = new URL(route.request().url()).pathname;
    const m = path.match(/\/(tr|ist)\/airports\/(ltfm|ltfj|ltba|ltac|ltbj)_buildings\.glb$/);
    if (values.baseline && m) {
      await route.fulfill({ path: join(values.baseline, m[1], m[2]+'_buildings.glb'), contentType: 'model/gltf-binary' });
    } else await route.continue();
  });
  const city = ids[0] === 'ltac' ? 'ANK' : ids[0] === 'ltbj' ? 'IZM' : 'IST';
  await openGame(page, { base: 'http://127.0.0.1:'+port+'/', aircraft: 'a320neo', spawn: 'TR-AIR-'+city,
    quality: mobile ? 'medium' : 'ultra', pr: 1,
    extra: '&map=tr&sim=main&look=cinema&telemetry=0&night='+(night ? 1 : 0)+'&device='+(mobile ? 'phone' : 'desktop') });
  assert.equal(await page.evaluate(() => window.__terminalMuted), true);
  await page.addStyleTag({ content: '#hud,#ui{display:none !important}' });
  if (duration) await attach(page);

  for (const id of ids) {
    const map = ['ltac', 'ltbj'].includes(id) ? 'tr' : 'ist';
    const meta = JSON.parse(readFileSync(new URL('../assets/'+map+'/airports/'+id+'.json', import.meta.url)));
    const [ox, oz] = meta.origin;
    for (const requested of views) {
      const name = requested === 'feature' ? feature[id] : requested, key = id+'-'+name;
      const [x, z, h, az, d, y, fov] = cameras[id][name], a = az*Math.PI/180;
      const pos = [ox+x+Math.sin(a)*d, meta.elevation+y, oz+z-Math.cos(a)*d];
      const look = [ox+x, meta.elevation+h, oz+z];
      const ac = { x: ox+x+Math.sin(a)*1495, z: oz+z-Math.cos(a)*1495,
        alt: meta.elevation+76, hdg: (az+180)%360 };
      POSES[key] = flight ? { map: 'tr', ac, cam: 'cockpit' } : { map: 'tr',
        ac: { x: ox+x+3600, z: oz+z+2800, alt: meta.elevation+2700, hdg: 0 }, free: { pos, look, fov } };
      await setPose(page, key, { hold: !flight && duration ? 'step' : 'pause' });
      await page.waitForFunction(id => window.__game.world.layers.find(l => l.airports)?.airports
        .some(k => k.meta.icao === id.toUpperCase() && k.buildings?.object.visible), id, { timeout: 60000 });
      const idle = await settle(page, { minMs: duration ? 3100 : 2050, maxMs: 42000, quietMs: duration ? 1500 : 1050 });
      assert.ok(idle.idle, key+' loading');
      const info = await page.evaluate(id => {
        const g = window.__game, w = g.world;
        const apt = w.layers.find(l => l.airports).airports.find(k => k.meta.icao === id.toUpperCase());
        const meshes = apt.buildings.object.children.filter(o => o.isMesh && !o.userData.shadowProxy);
        return { device: g.quality.deviceClass, draws: meshes.length, materials: meshes.map(o => o.material.name),
          triangles: meshes.reduce((n, o) => n+o.geometry.index.count/3, 0),
          lights: apt.buildings.emissive.map(m => [m.name, m.emissiveIntensity]) };
      }, id);
      assert.equal(info.device, mobile ? 'phone' : 'desktop');
      assert.ok(info.lights.some(([m]) => m === 'fac_terminal'));
      assert.ok(info.lights.every(([, v]) => night ? v > 0 : v === 0), key+' terminal light level');
      if (flight) await page.evaluate(() => { window.__game.paused = false; });
      const perf = duration ? await measure(page, duration) : null;
      if (flight) {
        const result = await page.evaluate(() => {
          const g = window.__game;
          return { xyz: g.flight.position.toArray(), mode: g.cameraRig.mode, paused: g.paused, crash: g.flight.crashed };
        });
        const [x, , z] = result.xyz;
        assert.ok(result.mode === 'cockpit' && !result.paused && !result.crash);
        assert.ok(Math.hypot(x-ac.x, z-ac.z) > 20, key+' moving in cockpit');
        info.flight = result;
      }
      if (output) await page.screenshot({ path: join(output, key+'.png') });
      frames.push({ key, ...info, perf });
      console.log('PASS', key, profile, info.draws, 'colour meshes,', info.triangles, 'triangles',
        perf ? perf.perSec.drawnFps+' rendered fps' : '');
    }
  }
  for (const id of ids) assert.ok(requests.some(r => r.endsWith('/'+id+'_buildings.glb')), id+' GLB');
  assert.deepEqual([...log.errors, ...log.http], []);
} finally {
  if (output) writeFileSync(join(output, 'results.json'), JSON.stringify({ frames, requests, errors: log.errors,
    http: log.http, browserWarnings: log.warnings.slice(-4) }, null, 2)+'\n');
  await browser.close();
}
