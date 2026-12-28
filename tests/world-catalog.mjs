// Optional layout and keyboard complement to world-game-menu.test.mjs.
// The real menu runs on the game's page, without starting a renderer or a server.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { gameDirectory } from './world-game-directory.mjs';

const base = 'http://127.0.0.1:5822';
const html = (await readFile('index.html', 'utf8')).replace(/<script type="module"[^>]*><\/script>/, '');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--disable-component-update', '--disable-gpu',
  '--disable-webgl', '--disable-software-rasterizer', '--disable-features=WebGPU',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers: 'block' });
  const errors = [], directory = gameDirectory();
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin === base) {
      if (pathname === '/') return route.fulfill({ body: html, contentType: 'text/html' });
      if (pathname.startsWith('/js/dunya-2712-v1/')) {
        if (pathname.includes('/atlas/')) return route.fulfill({ status: 204 });
        const r = await directory.respond(pathname, route.request().headers().range);
        return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
      }
      if (/^\/(?:src\/data|data\/(?:sf|ist|tr))\/[\w./-]+\.json$/.test(pathname))
        return route.fulfill({ path: '.' + pathname, contentType: 'application/json' });
      if (/^\/(src|node_modules\/three|data\/world)\/[\w./-]+\.js$/.test(pathname))
        return route.fulfill({ path: '.' + pathname, contentType: 'text/javascript' });
      if (/^\/(build\.json|manifest\.json|favicon|assets\/|renders\/|apple-touch-icon)/.test(pathname))
        return route.fulfill({ status: 404 });
    }
    errors.push(pathname);
    return route.abort();
  });
  for (const staged of [false, true]) {
    await page.goto(base + '/?map=world&experimental=1&telemetry=0');
    await page.evaluate(async staged => {
      if (staged) globalThis.irtifaStageGame = true;
      localStorage.setItem('gokyuzu.onboarded', '1');
      const { MAPS, loadMap, pickMap } = await import('/src/maps/index.js');
      const { AIRCRAFT } = await import('/src/aircraft/registry.js');
      const { createMenu } = await import('/src/ui/menu.js');
      const id = pickMap(new URLSearchParams(location.search));
      const load = key => loadMap(key, { loadJSON: async path => (await fetch(path)).json() });
      const { spawns } = await load(id);
      window.choice = createMenu(document.getElementById('ui'), {
        aircraft: AIRCRAFT, spawns, maps: { id, list: Object.values(MAPS), load },
      });
    }, staged);
    assert.equal(new URL(page.url()).pathname, '/');
    const labels = ['San Francisco', 'İstanbul', 'Türkiye'];
    if (staged) labels.push('Dünya');
    assert.deepEqual(await page.locator('.gkm-maps button').allTextContents(), labels);
    if (!staged) {
      assert.deepEqual(directory.reads, []);
      assert.ok(await page.locator('.gkm-world-input').isHidden());
    }
  }
  const from = page.getByLabel('Kalkış meydanı ara'), to = page.getByLabel('Varış meydanı ara');
  for (const [width, height] of [[1200, 780], [390, 844], [320, 665]]) {
    await page.setViewportSize({ width, height });
    await from.fill('Tokyo Haneda');
    await page.locator('.gkm-world-input button').filter({ hasText: 'RJTT' }).waitFor();
    await from.press('Enter');
    await page.waitForFunction(() => document.querySelector('.gkm-world-input input').value.startsWith('RJTT'));
    await to.fill('syd');
    await page.locator('.gkm-world-dest button').filter({ hasText: 'YSSY' }).waitFor();
    await to.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.gkm-world-dest input').value.startsWith('YSSY'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.gkm-world-input, .gkm-world-dest')].every(el => el.scrollWidth <= el.clientWidth + 1)));
    await to.fill('rg v');
    await to.press('ArrowLeft');
    assert.equal(await to.inputValue(), 'rg v');
    await to.press('Escape');
    assert.match(await to.inputValue(), /^YSSY/);
  }
  await page.locator('.gkm-fly').click();
  const choice = await page.evaluate(() => window.choice);
  assert.equal(choice.map, 'world');
  assert.equal(choice.destination, 'YSSY');
  assert.deepEqual(errors, []);
  console.log('PASS  normal and staged menu, narrow picker, keyboard selection, Escape and no external requests');
} finally {
  await browser.close();
}
