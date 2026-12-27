// Opt-in local snapshot smoke. Run after build.py against node tools/serve.mjs 5815 --loopback.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const origin = 'http://127.0.0.1:5815';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking'] });
try {
  const page = await newSilentPage(browser, { serviceWorkers: 'block' });
  const requested = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname === '/_e') return route.abort();
    if (url.pathname.includes('/world-airports/')) requested.push(url.pathname);
    return route.continue();
  });
  await page.goto(origin + '/index.html?gate=off&telemetry=0', { timeout: 15000 });
  await page.waitForSelector('.gkm-fly', { timeout: 10000 });
  const maps = await page.evaluate(async () => {
    const { MAPS, pickMap } = await import('/src/maps/index.js');
    return { ids: Object.keys(MAPS), selected: pickMap(new URLSearchParams(location.search)) };
  });
  assert.deepEqual(maps, { ids: ['sf', 'ist', 'tr'], selected: 'sf' });
  assert.deepEqual(requested, []);
  console.log('PASS  normal menu, original map defaults, no WORLD imports or assets');

  const result = await page.evaluate(async () => {
    const { createWorldAirports, runwayStart, runwaySuitability } = await import('/src/maps/world-airports/index.js');
    const { default: spec } = await import('/src/aircraft/a320neo/spec.js');
    const db = createWorldAirports();
    const [iata, icao, near] = await Promise.all([db.search('ist'), db.search('LTFM'),
      db.nearby({ lat: 41.27, lon: 28.75, radiusKm: 8, country: 'TR' })]);
    const start = runwayStart(iata[0], spec);
    return { ids: [iata[0].id, icao[0].id, near[0].id, start?.airportId], heading: start?.headingDeg,
      warnings: runwaySuitability(iata[0], spec).warnings };
  });
  assert.deepEqual(result.ids, Array(4).fill('LTFM'));
  assert.ok(Number.isFinite(result.heading));
  assert.deepEqual(result.warnings, []);
  assert.equal(requested.filter(path => path.includes('/tiles/')).length, 1);
  assert.ok(!requested.some(path => path.endsWith('/names.json')));
  const names = await page.evaluate(async () => {
    const { createWorldAirports } = await import('/src/maps/world-airports/index.js');
    const db = createWorldAirports();
    return (await db.search('gokcen', { by: 'name', country: 'TR' })).map(f => f.id);
  });
  assert.ok(names.includes('LTFJ'));
  assert.deepEqual(errors, []);
  console.log('PASS  Chrome fetched one shared tile for IST, LTFM and nearby, then resolved Gökçen by name');
} finally {
  await browser.close();
}
