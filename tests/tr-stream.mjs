// Camera reprojection exercises real loaders, renderer, collision and the packed terrain in one browser session.
// For a complete unbroken flight with takeoff, descent and rollout use tr-flight.mjs.
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { openGame, setPose, POSES } from '../tools/perf/lib.mjs';

const port = Number(process.argv[2] || 5173);
assert.ok(Number.isSafeInteger(port) && port > 0 && port < 65536);
const mobile = process.argv.includes('--mobile');
const night = process.argv.includes('--night');
const browser = await chromium.launch({ headless: true, channel: 'chromium',
  args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
try {
  const page = await newSilentPage(browser, { viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 720 },
    hasTouch: mobile, isMobile: mobile });
  const issues = [], assets = [];
  page.on('pageerror', e => issues.push(e.message));
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (r.status() >= 400) issues.push(r.status()+' '+path);
    if (path.startsWith('/assets/')) assets.push(path);
  });
  await openGame(page, { base: 'http://127.0.0.1:'+port+'/', spawn: 'TR-LTAC-03R',
    quality: mobile ? 'medium' : 'high',
    extra: '&map=tr&sim=main&device='+(mobile ? 'phone' : 'desktop')+'&night='+(night ? 1 : 0) });
  if (night) {
    await page.waitForFunction(() => window.__gkNightGround?.state === 'loaded', null, { timeout: 45000 });
    const n = await page.evaluate(() => window.__gkNightGround);
    assert.equal(n.w, mobile ? 2048 : 4096);
    const maps = assets.filter(p => p.endsWith('/night_lights.png'));
    assert.deepEqual(maps, ['/assets/tr/terrain/'+(mobile ? 'packs/night/' : '')+'night_lights.png']);
    console.log('PASS night atlas', n.w, n.h);
  }
  const start = await page.evaluate(() => window.__game.readyAt);
  const sites = [
    ['anitkabir', 333053.30, 107620.16, 901.5, 'LTAC'],
    ['saat_kulesi', -154734.44, 291170.63, 2, 'LTBJ'],
    ['bogazici', 4998.78, -2344.16, 0, 'LTBA'],
    ['anitkabir', 333053.30, 107620.16, 901.5, 'LTAC'],
  ];
  for (const [i, [id, x, z, y, airport]] of sites.entries()) {
    POSES[id] = { map: 'tr', ac: { x, z, alt: 2500, hdg: 0 },
      free: { pos: [x+140, y+96, z+160], look: [x, y+34, z], fov: 52 } };
    await setPose(page, id);
    await page.waitForFunction(([id, h, airport]) => {
      const world = window.__game.world;
      const airfields = world.layers.find(l => l.airports).airports;
      const lm = world.layers.find(l => l.object?.name === 'landmarks');
      const site = lm.items.find(o => o.def.id === id);
      return site.group.visible && site.lods[0]?.visible && Math.abs(site.group.position.y-h) < 1 &&
        airfields.some(a => a.meta.icao === airport && !!a.buildings);
    }, [id, y, airport], { timeout: 90000 });
    const stats = await page.evaluate(([x, z]) => {
      const game = window.__game, w = game.world, terrain = w.terrain;
      const lm = w.layers.find(l => l.object?.name === 'landmarks');
      return { start: game.readyAt, places: lm.items.filter(it => it.group.visible).map(it => it.def.id),
        top: w.getObstacleHeight(x, z), h: terrain.getHeight(x, z), surface: terrain.isWater(x, z),
        towers: w.towers.length };
    }, [x, z]);
    assert.equal(stats.start, start);
    assert.equal(stats.surface, id === 'bogazici');
    assert.ok(stats.top > y+15, 'collider at '+id);
    assert.ok(stats.places.includes(id) && !stats.places.includes(sites[(i+1)%3][0]));
    if (i < 2) assert.ok(!assets.some(p => /\/ist\/(airports|city|landmarks)\/|\/sf\/landmarks\/cars/.test(p)));
    if (!i) assert.ok(!assets.some(p => /ltbj|saat_kulesi|folkart|mistral|asansor/.test(p)));
    if (i === 2) assert.ok(assets.includes('/assets/sf/landmarks/cars.glb'));
    console.log('PASS', id, airport, stats.places.length, 'local sites,', stats.towers, 'loaded towers');
  }
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
}
