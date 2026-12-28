// Optional layout and keyboard complement to world-game-menu.test.mjs.
// The real menu runs on the game's page, without starting a renderer or a server.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withWorldDOM } from '../tools/qa/world-page.mjs';
import { SEEN_KEY } from '../src/retention/news.js';
import { gameDirectory } from './world-game-directory.mjs';

const base = 'http://127.0.0.1:5822';
const html = (await readFile('index.html', 'utf8')).replace(/<script type="module"[^>]*><\/script>/, '');
await withWorldDOM(async page=>{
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
      if (/^\/(?:src\/(?:data|ui\/assets|aircraft\/a350)|data\/(?:sf|ist|tr))\/[\w./-]+\.json$/.test(pathname))
        return route.fulfill({ path: '.' + pathname, contentType: 'application/json' });
      if (/^\/src\/ui\/assets\/(bay|ist|tr)-map\.jpg$/.test(pathname))
        return route.fulfill({ path: '.' + pathname, contentType: 'image/jpeg' });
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
      // Trace the source image through the native projection and the
      // menu's canvas copy. Leave the browser's real 2D draws in place.
      const source = new WeakMap(), proto = CanvasRenderingContext2D.prototype;
      const draw = proto.drawImage;
      proto.drawImage = function (image,...args) {
        const result = draw.call(this,image,...args);
        const url = source.get(image) || image.currentSrc;
        if (url) source.set(this.canvas,url);
        return result;
      };
      window.mapSource = canvas => source.get(canvas);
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
      // The muted test profile counts as a return visit. Finish the normal
      // menu's news cycle before testing Escape in the airport picker.
      await page.waitForFunction(key=>localStorage.getItem(key),SEEN_KEY);
      if (await page.locator('.gkr-news').isVisible()) await page.keyboard.press('Escape');
      assert.deepEqual(directory.reads, []);
      assert.ok(await page.locator('.gkm-world-input').isHidden());
      await page.waitForFunction(()=>document.querySelector('img.gkm-map-img')?.naturalWidth>0);
      assert.match(await page.locator('img.gkm-map-img').first().getAttribute('src'),/\/bay-map\.jpg$/);
    }
  }
  const from = page.getByLabel('Kalkış meydanı ara'), to = page.getByLabel('Varış meydanı ara');
  async function artwork(field,name) {
    await page.waitForFunction(id=>{
      const input = document.querySelector('.gkm-world-input input');
      return !input.disabled && input.value.startsWith(id+' · ');
    },field);
    const card = page.locator('canvas.gkm-map-img');
    await card.waitFor({state:'attached'});
    const result = await card.evaluate(c=>{
      // The centre of the Bay is open water. Sample the whole map.
      const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const colours = new Set();
      let opaque = 0, total = 0;
      for (let y=8; y<c.height; y+=16) for (let x=8; x<c.width; x+=16) {
        const k = (y*c.width+x)*4;
        total++;
        if (pixels[k+3]!==255) continue;
        opaque++;
        colours.add(pixels[k]*65536+pixels[k+1]*256+pixels[k+2]);
      }
      return {source:window.mapSource(c),colours:colours.size,coverage:opaque/total};
    });
    assert.equal(new URL(result.source).pathname,'/src/ui/assets/'+name+'-map.jpg');
    assert.ok(result.colours>100 && result.coverage>.8,JSON.stringify(result));
    console.log('PASS  native artwork',field,name,result.colours,Math.round(result.coverage*100)+'%');
  }
  await artwork('LTFM','ist');
  await from.fill('KSFO');
  await page.locator('.gkm-world-input button').filter({ hasText: 'KSFO' }).waitFor();
  await from.press('Enter');
  await artwork('KSFO','bay');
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
});
