// Local directory + node tools/serve.mjs 5822 --loopback, then node tests/world-catalog.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const base = 'http://127.0.0.1:5822';
const url = base + '/src/maps/world/?map=world&experimental=1&telemetry=0';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--mute-audio', '--disable-background-networking'] });
try {
  const page = await newSilentPage(browser, { serviceWorkers: 'block', viewport: { width: 1200, height: 780 } });
  page.setDefaultTimeout(6000);
  const requests = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== base || pathname === '/_e') { errors.push(origin + pathname); return route.abort(); }
    requests.push(pathname);
    return route.continue();
  });
  const wait = (id, text) => page.locator('#' + id).filter({ hasText: text }).waitFor();
  const data = () => requests.filter(p => p.includes('/.cache/world-airports/'));
  const seek = value => page.locator('#progress').evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input'));
  }, value);
  const open = async () => {
    await page.click('#catalog');
    await page.locator('dialog').waitFor();
  };
  const query = async (side, text) => {
    await page.fill('#' + side, text);
    await page.press('#' + side, 'Enter');
  };
  const choose = async (side, text, code) => {
    await query(side, text);
    await page.locator('form:has(#' + side + ') .results button').filter({ hasText: code }).click();
  };
  const checkWidth = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('dialog')].every(el => el.scrollWidth <= el.clientWidth)));
  };
  async function checkEnd(value, code) {
    await seek(value);
    await wait('mode', value ? 'Hedef üzeri' : 'Duraklatıldı');
    const count = (await page.textContent('#catalog-info')).match(new RegExp(code + ' · ([1-9]\\d*) pist'))[1];
    await wait('source', 'Hücrelerde ' + count + ' pist');
    // The turquoise runway strokes must actually reach the canvas, beyond the small fallback ring.
    const pixels = await page.locator('canvas').evaluate(c => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 155 && data[i + 1] === 223 && data[i + 2] === 255 && data[i + 3] === 255) n++;
      return n;
    });
    assert.ok(pixels > 30, code + ' runway pixels: ' + pixels);
  }
  await page.goto(url + '&catalog=true');
  await wait('leg', 'KSFO → KLAX');
  assert.ok(await page.isHidden('#catalog'));
  await page.goto(url + '&catalog=1');
  await wait('leg', 'KSFO → KLAX');
  assert.ok(!requests.some(p => p.includes('world-airports') || p.includes('catalog')));
  await page.selectOption('#rate', '1');
  await open();
  assert.deepEqual(data(), []);
  await choose('departure', 'ist', 'LTFM');
  await choose('arrival', 'KJFK', 'JFK');
  assert.equal(data().filter(p => p.includes('/tiles/')).length, 2);
  assert.ok(!data().some(p => p.endsWith('names.json')));
  await page.click('.fly');
  await wait('leg', 'LTFM → KJFK');
  await wait('mode', 'Rota takibi');
  await wait('catalog-info', 'İniş simüle edilmez');
  await wait('range', '10 km');
  await checkEnd(0, 'LTFM');
  await checkEnd(10000, 'KJFK');
  await page.click('#restart');
  await wait('mode', 'Rota takibi');
  await wait('source', /[1-9]\d* pist/);
  await page.selectOption('#route', 'LTFM-KJFK');
  await seek(10000);
  await wait('source', 'pist verisi yok');
  assert.ok(await page.isHidden('#catalog-info'));
  console.log('PASS  lazy opt-in, IST → KJFK runway strokes, restart and bundled KJFK without strips');

  await page.setViewportSize({ width: 390, height: 844 });
  await open();
  await choose('departure', 'Tokyo Haneda', 'RJTT');
  await choose('arrival', 'syd', 'YSSY');
  assert.equal(data().filter(p => p.endsWith('names.json')).length, 1);
  await checkWidth();
  await page.click('.fly');
  await wait('leg', 'RJTT → YSSY');
  await checkEnd(0, 'RJTT');
  await checkEnd(10000, 'YSSY');
  await checkWidth();
  await page.click('#overview');
  await wait('source', 'Büyük daire');
  assert.deepEqual(errors, []);
  console.log('PASS  mobile name and IATA selection, RJTT → YSSY runway strokes and overview');
} finally {
  await browser.close();
}
