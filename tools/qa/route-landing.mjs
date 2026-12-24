#!/usr/bin/env node
// node tools/serve.mjs 8000 --loopback
// node tools/qa/route-landing.mjs http://127.0.0.1:8000/
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] || 'http://127.0.0.1:8000/');
const args = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const browser = await chromium.launch({ args });
try {
  for (const touch of [false, true]) {
    const viewport = touch ? { width: 568, height: 320 } : { width: 1152, height: 720 };
    const page = await newSilentPage(browser, { viewport, isMobile: touch, hasTouch: touch });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('gokyuzu.settings',
      JSON.stringify({ assist: true, assistChosen: true, tutorial: false, muted: true, radio: 'off' })));
    const url = new URL('?map=tr&spawn=TR-AIR-IST&to=ANK&quality=low&telemetry=0&sim=worker', base);
    url.searchParams.set('aircraft', touch ? 'a320neo' : 'kaan');
    url.searchParams.set('fdm', touch ? 'wasm' : 'js');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt && window.__game.view.visual.time > 3 &&
      !document.querySelector('.gkh-toast.show'));
    const button = page.locator('.gka-btn');
    const cue = page.locator('.gka-cue.route.on');
    const press = (b) => touch ? b.tap() : b.click();
    const toggleNav = () => touch ? press(page.locator('button[data-id="ap"]')) : page.keyboard.press('o');
    assert.equal(await button.innerText(), 'YAKIN PİSTE İN');
    assert.ok((await cue.innerText()).includes(touch ? 'AP ile rotayı izle' : 'O ile Esenboğa 03R rotasını izle'));
    const [hint, land] = await Promise.all([cue.boundingBox(), button.boundingBox()]);
    assert.ok(hint.x >= 0 && hint.x + hint.width <= land.x && land.x + land.width <= viewport.width);
    for (const rect of [hint, land]) assert.ok(rect.y >= 0 && rect.y + rect.height <= viewport.height);
    if (touch) assert.ok(land.height >= 40);

    await toggleNav();
    await page.waitForFunction(() => {
      const ap = window.__game.view.autopilot;
      return ap.on && ap.lnav && !document.querySelector('.gka-btn.on');
    });
    assert.equal(await page.evaluate(() => window.__game.view.nav.route.approach.name), 'LTAC 03R');
    assert.equal(await cue.count(), 0);
    await toggleNav();
    await button.waitFor({ state: 'visible' });
    await press(button);
    await page.waitForFunction(() => window.__game.view.assist.app?.name);
    const result = await page.evaluate(() => {
      const f = window.__game.view;
      return { local: f.assist.app.name, route: f.nav.route.approach.name, nav: f.autopilot.on };
    });
    assert.match(result.local, /^LT(BA|FM|FJ) /, 'landing assist should choose a suitable Istanbul runway');
    assert.equal(result.route, 'LTAC 03R');
    assert.equal(result.nav, false);
    const toast = page.locator('.gkh-toast.show').filter({ hasText: /İnişe geçiliyor|Destekli iniş bırakıldı/ });
    assert.equal(await toast.count(), 0, 'the local runway panel must remain readable');

    await press(page.locator('.gka-app .gka-x'));
    await button.waitFor({ state: 'visible' });
    assert.equal(await button.innerText(), 'YAKIN PİSTE İN');
    assert.equal(await toast.count(), 0);
    await page.evaluate(() => window.__game.navRoute.clear());
    await page.waitForFunction(() => document.querySelector('.gka-btn.on')?.innerText === 'İNİŞE GEÇ');
    assert.equal(await cue.count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS', viewport, result);
    await page.close();
  }
} finally {
  await browser.close();
}
