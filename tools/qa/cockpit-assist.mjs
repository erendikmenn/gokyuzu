#!/usr/bin/env node
// node tools/serve.mjs 8000 --loopback
// node tools/qa/cockpit-assist.mjs http://127.0.0.1:8000/ [--webkit]
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const args = process.argv.slice(2);
const base = new URL(args.find((s) => !s.startsWith('--')) || 'http://127.0.0.1:8000/');
const gpu = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const browser = await (args.includes('--webkit') ? webkit.launch() : chromium.launch({ args: gpu }));

async function check(page, route) {
  await page.waitForTimeout(350);  // camera fade, observer and HUD update
  const overlaps = await page.evaluate((route) => {
    const chip = document.querySelector('.gka-chip.show');
    const strip = document.querySelector('.gkh-layer:not(.gkh-off) > .gkh-strip');
    if (!chip || !strip || !strip.innerText.includes('GAZ')) return ['missing cockpit readout'];
    if (strip.innerText.includes('ROTA') !== route) return ['route state'];
    const errors = [];
    for (const el of [chip, document.querySelector('.gka-call.vis')]) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth || r.left < 0) errors.push('outside viewport');
      for (const other of document.querySelectorAll('.gkh-strip, .gkt-f1.on, .gkc, .gka-row, .gkf-tab')) {
        const b = other.getBoundingClientRect();
        if (b.width && b.height && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) {
          errors.push([el.className, other.className]);
        }
      }
    }
    return errors;
  }, route);
  assert.deepEqual(overlaps, [], 'cockpit at ' + page.viewportSize().width);
}

try {
  for (const aircraft of ['f35', 'kaan', 'a320neo']) {
    const page = await newSilentPage(browser, { viewport: { width: 1440, height: 810 } });
    const errors = [], route = aircraft !== 'f35';
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((tutorial) => localStorage.setItem('gokyuzu.settings',
      JSON.stringify({ tutorial, muted: true, radio: 'off', assist: true, assistChosen: true })), !route);
    const url = new URL('?map=tr&spawn=TR-AIR-ANK&quality=low&telemetry=0', base);
    url.searchParams.set('aircraft', aircraft);
    if (route) url.searchParams.set('to', 'IZM');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt && window.__game.view.visual.time > 3);
    await page.keyboard.press('t');
    await page.waitForFunction(() => window.__game.cameraRig.view === 'cockpit');
    for (const width of [1440, 1152, 1024, 1920]) {
      await page.setViewportSize({ width, height: Math.round(width * 9 / 16) });
      await check(page, route);
      await page.locator('.gka-chip-main').click();
      await check(page, route);
      await page.locator('.gka-chip-no').click();
    }
    if (route) {
      await page.evaluate(() => window.__game.navRoute.clear());
      await check(page, false);
    }
    await page.keyboard.press('t');
    await page.waitForFunction(() => window.__game.cameraRig.view === 'exterior' && !document.querySelector('.gka-chip.below'));
    assert.deepEqual(errors, []);
    console.log('PASS', aircraft, 'cockpit readouts, resizing and confirmation');
    await page.close();
  }
} finally {
  await browser.close();
}
