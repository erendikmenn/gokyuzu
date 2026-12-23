// Start a local game server first. Usage: node tests/tr-ui.mjs [port]
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const port = Number(process.argv[2] || 5173);
assert.ok(Number.isSafeInteger(port) && port > 0 && port < 65536);
const base = 'http://127.0.0.1:'+port+'/?map=tr';
const browser = await chromium.launch({
  headless: true, channel: 'chromium', args: ['--mute-audio', '--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
});
try {
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1320, 820]]) {
    const phone = width < 900;
    const p = await newSilentPage(browser, { viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const problems = [];
    p.on('pageerror', e => problems.push(e.message));
    p.on('response', r => {
      if (r.status() >= 400 && r.url().startsWith('http://127.0.0.1:')) problems.push(r.status()+' '+r.url());
    });
    await p.goto(base, { waitUntil: 'domcontentloaded' });
    const route = p.locator('.gkm-route select');
    await route.first().waitFor({ timeout: 20000 });
    const dialog = p.getByText('Anladım, devam et', { exact: true });
    if (await dialog.count()) await dialog.first().click();
    await route.first().selectOption('ANK');
    await route.last().selectOption('IZM');
    await p.locator('.gkm-route-swap').click();
    assert.equal(await route.first().inputValue(), 'IZM');
    assert.equal(await route.last().inputValue(), 'ANK');
    const compact = p.locator('.gkm-region-start');
    if (await compact.isVisible()) {
      await compact.selectOption('TR-LTBJ-34R');
    } else {
      await p.locator('.gkm-spawn').first().click();
    }
    assert.equal(await compact.inputValue(), 'TR-LTBJ-34R');
    const fly = p.locator('.gkm-fly');
    const controls = await p.locator('.gkm-route select, .gkm-region-start, .gkm-fly').evaluateAll(items => items.map(el => {
      const r = el.getBoundingClientRect();
      return r.width === 0 || (r.left >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5);
    }));
    assert.ok(controls.every(Boolean));
    if (!phone) {
      await p.locator('.gkm-region-point').filter({ hasText: 'İstanbul' }).click();
      assert.equal(await route.first().inputValue(), 'IST');
      await p.locator('.gkm-maps button').filter({ hasText: 'İstanbul' }).click();
      await route.first().waitFor({ state: 'hidden' });
      await p.locator('.gkm-maps button').filter({ hasText: 'Türkiye' }).click();
      await route.first().waitFor();
      assert.equal(await route.last().inputValue(), 'ANK');
      await p.locator('.gkm-card').filter({ hasText: 'A320' }).first().click();
      await p.locator('.gkm-spawn').first().click();
      await fly.click();
      await p.waitForFunction(() => window.__game?.readyAt > 0, null, { timeout: 60000 });
      const state = await p.evaluate(() => {
        const { spawn, navRoute, world } = window.__game;
        return [spawn.id, navRoute.approach?.name, world.region.id, world.terrain.getHeight(spawn.x, spawn.z)];
      });
      assert.deepEqual(state.slice(0, 3), ['TR-LTFM-35L', 'LTAC 03R', 'tr']);
      assert.ok(state[3] > 50 && state[3] < 160);
    }
    assert.deepEqual(problems, []);
    await p.close();
    console.log('PASS route controls', width, height);
  }

  // Short landscape phones used to clip the zoom controls, waypoint list
  // and footer. Exercise touch buttons and rotate the fitted chart in place.
  const p = await newSilentPage(browser, { viewport: { width: 667, height: 320 }, isMobile: true, hasTouch: true });
  const problems = [];
  p.on('pageerror', e => problems.push(e.message));
  await p.goto(base+'&spawn=TR-AIR-IZM&to=ANK&quality=low&aircraft=kaan&device=phone&touch=1&telemetry=0',
    { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game?.readyAt > 0, null, { timeout: 60000 });
  await p.locator('.gkx-btn[data-id="map"]').tap();
  await p.locator('.gkn.open .gkn-fly').waitFor();
  await p.waitForFunction(() => getComputedStyle(document.querySelector('.gkn-win')).transform === 'none');
  const side = p.locator('.gkn-side');
  const last = p.locator('.gkn-foot button').last();
  const routeWidth = () => p.evaluate(() => {
    const { navMap, navRoute } = window.__game;
    const xs = navRoute.waypoints.map(w => navMap.project(w.x, w.z).x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const reachable = selector => p.locator(selector).evaluateAll(items => items.filter(el => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
      el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
  }).length);
  for (const [width, height] of [[667, 320], [480, 320], [568, 320], [844, 390], [932, 430]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await side.evaluate(el => { el.scrollTop = 0; });
    assert.equal(await reachable('.gkn-ctl button, .gkn-fly, .gkn-x'), 6);
    assert.ok(await side.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight > el.clientHeight &&
      getComputedStyle(el).overflowY === 'auto'));
    assert.ok(await p.evaluate(() => {
      const { navMap, navRoute, view } = window.__game;
      const r = document.querySelector('.gkn-map').getBoundingClientRect();
      return navRoute.waypoints.length > 2 && [view.position, ...navRoute.waypoints].every(w => {
        const q = navMap.project(w.x, w.z);
        return q.x > r.left + 8 && q.x < r.right - 8 && q.y > r.top + 8 && q.y < r.bottom - 8;
      });
    }));
    // Capture the next chart repaint. A label under a toolbar or cut off
    // at the edge is just as unusable as a missing label.
    const cities = await p.evaluate(async () => {
      const cv = document.querySelector('.gkn-map canvas'), r = cv.getBoundingClientRect();
      const ctx = cv.getContext('2d'), original = ctx.fillText, names = [];
      ctx.fillText = function (text, x, y, ...args) {
        if ((text === 'İzmir' || text === 'Ankara') && [x, x + this.measureText(text).width].every(px =>
          document.elementFromPoint(r.left + px, r.top + y) === cv)) names.push(text);
        original.call(this, text, x, y, ...args);
      };
      try {
        for (let i = 0; i < 30 && !names.length; i++) await new Promise(requestAnimationFrame);
      } finally { ctx.fillText = original; }
      return names.sort();
    });
    assert.deepEqual(cities, ['Ankara', 'İzmir']);
    const span = await routeWidth();
    await p.locator('.gkn-ctl button').first().tap();
    assert.ok(await routeWidth() > span * 1.4);
    await side.evaluate(el => { el.scrollTop = el.scrollHeight; });
    assert.equal(await reachable('.gkn-foot button, .gkn-list .gkn-wp:last-child'), 3);
    await last.tap();
    assert.ok(Math.abs(await routeWidth() - span) < 2);
    console.log('PASS touch map', width, height);
  }
  assert.deepEqual(problems, []);
  await p.close();
} finally {
  await browser.close();
}
