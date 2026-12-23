// Exercise the real stream, terrain anchoring and render batches at three flight distances.
// node tests/tr-mistral.mjs 5173 [--mobile] [--night] [--shots /tmp/mistral]
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { openGame, POSES, setPose, settle } from '../tools/perf/lib.mjs';

const port = Number(process.argv[2] || 5173);
assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
const mobile = process.argv.includes('--mobile'), night = process.argv.includes('--night');
const shots = process.argv.includes('--shots') && process.argv[process.argv.indexOf('--shots')+1];
const device = mobile ? 'phone' : 'desktop';
const dir = shots && join(shots, device+'-'+(night ? 'night' : 'day'));
if (dir) mkdirSync(dir, { recursive: true });
const pins = JSON.parse(readFileSync(new URL('../data/tr/landmarks.json', import.meta.url)));
const { x, z } = pins.landmarks.find(p => p.id === 'mistral');
// Target relative to site (east, south, altitude), azimuth, distance, eye height, FOV, LOD.
const views = {
  far: [1, 0, 100, 315, 9250, 815, 5.4, 2],
  mid: [1, 0, 96, 315, 2300, 412, 16, 1],
  north: [0, 0, 101, 1, 367, 158, 40, 0],
  south: [0, 0, 102, 169, 350, 153, 41, 0],
  sky: [17, -4, 85, 146, 236, 298, 48, 0],
  crown: [65, -8, 195, 146, 79, 232, 46, 0],
  terraces: [-66, 8, 81, 297, 119, 108, 62, 0],
  lattice: [-66, 8, 138, 197, 62, 166, 52, 0],
  arcade: [-2, 11, 6, 172, 49, 38, 59, 0],
  outbound: [2, 0, 92, 30, 2580, 386, 18, 1],
};
const browser = await chromium.launch({ headless: true, channel: 'chromium',
  args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
try {
  const page = await newSilentPage(browser, { viewport: mobile ? { width: 844, height: 390 } : { width: 1440, height: 865 },
    hasTouch: mobile, isMobile: mobile });
  const requests = [], errors = [], results = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (r.status() >= 400) errors.push(r.status()+' '+path);
    if (path.includes('/mistral')) requests.push(path);
  });
  await openGame(page, { base: 'http://127.0.0.1:'+port+'/', spawn: 'TR-AIR-IZM',
    quality: mobile ? 'medium' : 'ultra',
    extra: '&map=tr&look=cinema&sim=main&telemetry=0&device='+device+'&night='+Number(night) });
  await page.addStyleTag({ content: '#hud,#ui{display:none !important}' });
  for (const [key, [u, v, h, az, d, y, fov, lod]] of Object.entries(views)) {
    if (!dir && !['far', 'mid', 'south', 'outbound'].includes(key)) continue;
    const a = az*Math.PI/180, pos = [x+u+Math.sin(a)*d, y, z+v-Math.cos(a)*d];
    POSES[key] = { map: 'tr', ac: { x: x+9000, z: z+9000, alt: 2300, hdg: 0 },
      free: { pos, look: [x+u, h, z+v], fov } };
    await setPose(page, key);
    await page.waitForFunction(lod => {
      const w = window.__game.world;
      const layer = w.layers.find(l => l.object?.name === 'landmarks');
      const item = layer?.items.find(it => it.def.id === 'mistral');
      return item?.group.visible && item.lods[lod]?.visible;
    }, lod, { timeout: 45000 });
    assert.ok((await settle(page, { minMs: 2400, maxMs: 40000, quietMs: 1100 })).idle, key+' scene loading');
    const result = await page.evaluate(({ x, z }) => {
      const g = window.__game, w = g.world;
      const layer = w.layers.find(l => l.object?.name === 'landmarks');
      const item = layer.items.find(it => it.def.id === 'mistral');
      const visible = item.lods.filter(o => o?.visible);
      const meshes = [];
      item.group.traverseVisible(o => {
        if (o.isMesh && !o.userData.shadowProxy) meshes.push({ name: o.name,
          triangles: o.geometry.index.count/3, light: o.material.emissiveMap ? o.material.emissiveIntensity : null });
      });
      const ground = item.group.position.y;
      const heights = [[66.36, -8.09], [-66.36, 8.09], [0, 0]].map(([u, v]) => w.getObstacleHeight(x+u, z+v)-ground);
      return { device: g.quality.deviceClass, visible: visible.map(o => item.lods.indexOf(o)), ground,
        heights, meshes, tris: item.def.tris };
    }, { x, z });
    assert.equal(result.device, device);
    assert.deepEqual(result.visible, [lod]);
    assert.ok(result.meshes.length <= (lod === 2 ? 1 : 4), key+' colour-pass draws');
    assert.equal(result.meshes.reduce((n, m) => n+m.triangles, 0), result.tris[lod]);
    const lights = result.meshes.filter(m => m.light !== null);
    assert.equal(lights.length, lod === 2 ? 0 : 2);
    // The landmark layer keeps 2% of the emitted colour in daylight.
    for (const m of lights) assert.ok(night ? m.light > .9 : m.light < .06, key+' '+m.name+' night response');
    const [office, home, deck] = result.heights;
    assert.ok(Math.abs(office-216) < .1 && Math.abs(home-154) < .1 && deck > 9 && deck < 11);
    results.push({ key, ...result });
    if (dir) await page.screenshot({ path: join(dir, key+'.png') });
    console.log('PASS', key, device, night ? 'night' : 'day', 'LOD'+lod, result.meshes.length, 'colour meshes');
  }
  for (const suffix of ['', '_lod1', '_lod2']) {
    const file = '/assets/tr/landmarks/mistral'+suffix+'.glb';
    assert.equal(requests.filter(path => path === file).length, 1, file+' download count');
  }
  assert.deepEqual(errors, []);
  if (dir) writeFileSync(join(dir, 'metrics.json'), JSON.stringify({ requests, errors, results }, null, 2)+'\n');
} finally {
  await browser.close();
}
