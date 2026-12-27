// node tools/serve.mjs 5868 --loopback, then node tests/world-route-resume.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { ROUTE_KEY } from '../src/maps/world/route-save.js';

const base = 'http://127.0.0.1:5868';
const url = base + '/src/maps/world/?map=world&experimental=1&telemetry=0';
const scratch = resolve('.cache/world-resume-browser');
mkdirSync(scratch, { recursive: true });
process.env.TMPDIR = scratch;
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  env: { HOME: scratch, TMPDIR: scratch, PATH: process.env.PATH },
  args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1200, height: 780 } });
  context.setDefaultTimeout(5000);
  const errors = [], requests = [];
  const fields = [{ id: 'X-01', lat: 2, lon: 30, runways: [] }, { id: 'X-02', lat: 8, lon: 50, runways: [] }];
  fields[0].runways.push({ geometry: 'precise', a: { lat: 2, lon: 30 }, b: { lat: 2.01, lon: 30 },
    lengthM: 1110, widthM: 30 });
  const revision = 'a'.repeat(64);
  const fixtures = new Map([
    ['/data/tr/airfields.json', { airfields: [] }],
    ['/data/sf/region.json', { crs: 'EPSG:32610', originUTM: [0, 0] }],
    ['/data/sf/runways.json', { airports: [] }],
    ['/.cache/world-airports/manifest.json', { schema: 1, revision, tileDegrees: 4, tiles: { 1: 2 }, countries: {}, codes: ['X'] }],
    ['/.cache/world-airports/' + revision + '/codes/X.json', fields.map(f => [f.id, f.id, 'XX', 1, 0])],
    ['/.cache/world-airports/' + revision + '/tiles/1.json', fields],
  ]);
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    requests.push(pathname);
    if (origin === base) {
      if (fixtures.has(pathname)) return route.fulfill({ json: fixtures.get(pathname) });
      if (/^\/(src\/.*\.(js|mjs)|node_modules\/three\/.*\.js|src\/maps\/world\/|favicon.svg)$/.test(pathname))
        return route.continue();
    }
    errors.push(origin + pathname);
    return route.abort();
  });
  let page;
  async function open(flags) {
    if (page) await page.close();
    page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(url + flags);
    await page.locator('main').waitFor();
    await page.locator('#leg').filter({ hasText: /\S/ }).waitFor();
  }
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const wait = (id, text) => page.locator('#' + id).filter({ hasText: text }).waitFor();
  const raw = () => page.evaluate(key => localStorage.getItem(key), ROUTE_KEY);
  const pose = () => page.evaluate(() => ['leg', 'course', 'alt', 'lat', 'lon', 'left', 'start', 'end']
    .map(id => document.getElementById(id).textContent));
  const seek = value => page.getByRole('slider').evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input'));
    el.dispatchEvent(new Event('change'));
  }, value);
  async function resume() {
    await click('Kaydı aç');
    await wait('mode', 'Duraklatıldı');
    await wait('save-status', 'Kayıt açıldı');
    assert.equal(await page.inputValue('#rate'), '1');
  }
  await open('&route=LTFM-KJFK');
  await seek(5000);
  await wait('mode', 'Duraklatıldı');
  await click('Devam et');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await wait('mode', 'Elle uçuş');
  await click('Kaydet ve duraklat');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowRight');
  await wait('mode', 'Duraklatıldı');
  const manual = await pose(), saved = await raw();
  assert.ok(JSON.parse(saved).state.manual);
  assert.ok(JSON.parse(saved).state.altitudeM > 10668);
  await open('&route=date&catalog=1&runway=1');
  await wait('save-status', 'LTFM → KJFK');
  assert.equal(await page.inputValue('#route'), 'date');
  await click('Başa dön');
  await seek(10000);
  await wait('mode', 'Hedef üzeri');
  await open('&route=pole');
  assert.equal(await raw(), saved);
  await resume();
  assert.deepEqual(await pose(), manual);
  assert.ok(await page.getByRole('slider').isDisabled());
  await click('Devam et');
  await wait('mode', 'Elle uçuş');
  await click('Hedefe yönel');
  await seek(4321);
  await wait('mode', 'Duraklatıldı');
  const direct = await pose();
  await open('');
  await resume();
  assert.deepEqual(await pose(), direct);
  assert.equal(await page.inputValue('#progress'), '4321');
  await seek(10000);
  assert.equal(await raw(), null);
  assert.ok(!requests.some(p => p.includes('world-airports') || p.includes('catalog')));
  console.log('PASS  manual save, protected URL visits, paused 1× restore, direct-to seek and completion');

  await open('&catalog=1&route=date');
  await page.setViewportSize({ width: 320, height: 665 });
  await click('Meydan seç');
  for (const [name, code] of [['Kalkış', 'X-01'], ['Varış', 'X-02']]) {
    const input = page.getByLabel(name, { exact: true });
    await input.fill(code);
    await input.press('Enter');
    await page.getByRole('button', { name: new RegExp(code) }).click();
  }
  await click('Rotayı uç');
  await wait('leg', 'X-01 → X-02');
  await seek(6000);
  await wait('mode', 'Duraklatıldı');
  const custom = await pose();
  assert.doesNotMatch(await raw(), /runways|precise/);
  await open('&catalog=1&runway=1');
  await resume();
  await wait('catalog-info', 'X-01 · 1 pist');
  assert.deepEqual(await pose(), custom);
  await page.locator('#runway').waitFor();
  const directoryReads = () => requests.filter(p => p.startsWith('/.cache/')).length;
  const reads = directoryReads();
  await open('&route=LTFM-LGAV');
  await page.setViewportSize({ width: 320, height: 665 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(await fits());
  await resume();
  assert.deepEqual(await pose(), custom);
  assert.equal(directoryReads(), reads);
  assert.ok(await fits());
  await click('Başa dön');
  assert.equal(await raw(), null);
  await wait('mode', 'Rota takibi');
  await page.waitForFunction(() => Number(document.getElementById('progress').value) > 0);
  await page.goto('about:blank');
  await open('&route=date');
  assert.equal(JSON.parse(await raw()).id, 'catalog');
  assert.ok(JSON.parse(await raw()).state.alongM > 0);
  assert.deepEqual(errors, []);
  console.log('PASS  synthetic catalogue, narrow layout, restore without directory, restart and navigation autosave');
} finally {
  await browser.close();
}
