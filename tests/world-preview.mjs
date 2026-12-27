// Short, local-only integration smoke. With node tools/serve.mjs 5812 --loopback running:
//   node tests/world-preview.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5812';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--mute-audio', '--disable-background-networking'] });   // Playwright creates its own temporary profile
try {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1200, height: 780 } });
  page.setDefaultTimeout(6000);
  const requests = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.origin !== base) { errors.push(url.origin); return r.abort(); }
    requests.push(url.pathname);
    return r.continue();
  });
  await page.goto(base + '/?map=world&telemetry=0');
  await page.waitForSelector('#app canvas');
  assert.equal(new URL(page.url()).pathname, '/');
  assert.ok(!requests.some(p => p.includes('/maps/world/')));
  console.log('PASS  map=world alone stays on the normal page and requests no WORLD code');

  await page.goto(base + '/src/maps/world/?map=world&telemetry=0');
  assert.ok(await page.locator('main').isHidden());
  assert.ok(!requests.includes('/src/maps/world/demo.js'));
  requests.length = 0;
  await page.goto(base + '/?map=world&experimental=1&telemetry=0', { waitUntil: 'domcontentloaded' });
  const label = id => page.locator('#' + id).innerText();
  const wait = (id, s) => page.locator('#' + id).filter({ hasText: s }).waitFor();
  const select = route => page.selectOption('#route', route);
  const seek = value => page.locator('#progress').evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, value);
  await wait('leg', 'KSFO → KLAX');
  await wait('source', /[1-9]\d* pist/);
  assert.ok(await page.locator('canvas').evaluate(c => {
    const p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return p.some((v, i) => i % 4 === 3 && v > 0);
  }));
  await page.selectOption('#rate', '128');
  await page.waitForFunction(() => Number(document.querySelector('#rebases').textContent) > 0);
  await page.keyboard.press('Space');
  await wait('mode', 'Duraklatıldı');
  const lat = await label('lat');
  await page.waitForTimeout(150);
  assert.equal(await label('lat'), lat);
  await page.click('#in');
  await wait('range', '10 km');
  console.log('PASS  gated local chart, airport records, moving origin, pause and zoom');

  await page.route('**/data/tr/airfields.json', r => r.fulfill({ status: 503, body: '' }));
  await select('LTFM-LGAV');
  await wait('leg', 'LTFM → LGAV');
  await page.keyboard.press('Space');
  await wait('mode', 'Duraklatıldı');
  await wait('source', 'Veri eksik · Önceki hücreler');
  await page.unroute('**/data/tr/airfields.json');
  await page.click('#retry');
  await wait('source', /[1-9]\d* pist/);
  console.log('PASS  interrupted local data, visible previous-window warning and successful retry');
  await page.keyboard.press('Space');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await wait('mode', 'Elle uçuş');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowUp');
  assert.notEqual(await label('alt'), '10.668');
  await page.keyboard.press('g');
  await wait('mode', 'Rota takibi');
  await wait('start', 'Konum');
  await seek(10000);
  await wait('mode', 'Hedef üzeri');
  assert.equal(await label('left'), '0 m');
  await select('LTFM-KJFK');
  await wait('leg', 'LTFM → KJFK');
  await seek(5000);
  await wait('left', '4.012 km');
  await page.click('#overview');
  await wait('source', 'Büyük daire · 8.025 km');
  await page.keyboard.press('v');
  await wait('overview', 'Tüm rota');
  await seek(10000);
  await wait('mode', 'Hedef üzeri');
  await wait('lon', '73,77810° B');
  await wait('source', 'pist verisi yok');
  console.log('PASS  turn, climb, direct-to, Athens and New York overflights with no fake runway coverage');

  await page.setViewportSize({ width: 390, height: 844 });
  await select('date');
  await seek(4900);
  await wait('lon', '° D');
  await seek(5100);
  await wait('lon', '° B');
  await select('pole');
  await seek(5000);
  await wait('lat', '90,00000° K');
  assert.equal(await label('lon'), '—');
  assert.equal(await label('course'), '—');
  await page.click('#overview');
  await wait('source', 'Büyük daire · 222 km');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(!requests.includes('/_e'));
  assert.deepEqual(errors, []);
  console.log('PASS  mobile width, dateline, pole, no page errors, telemetry or off-origin requests');
} finally {
  await browser.close();
}
