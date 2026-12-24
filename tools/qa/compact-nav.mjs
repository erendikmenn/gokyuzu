#!/usr/bin/env node
// node tools/serve.mjs 8000 --loopback
// node tools/qa/compact-nav.mjs http://127.0.0.1:8000/ [--webkit]
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const args = process.argv.slice(2);
const base = new URL(args.find((s) => !s.startsWith('--')) || 'http://127.0.0.1:8000/');
const sizes = [{ width: 568, height: 320 }, { width: 844, height: 390 }, { width: 667, height: 375 }, { width: 1024, height: 768 }];
const gpu = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const browser = await (args.includes('--webkit') ? webkit.launch() : chromium.launch({ args: gpu }));

async function check(page, tutorial, mode) {
  const problems = await page.evaluate(({ tutorial, mode }) => {
    const problems = [];
    const q = (sel) => document.querySelector(sel);
    const nav = q('.gkh-fma.on'), active = mode !== 'route';
    const needed = ['.gka-chip-main', '.gkf-tab', 'button[data-id="ap"]', '.gkh-fma .nav'];
    if (window.__game.def.spec.category === 'fighter') needed.push('[data-qa="refuel"]');
    if (active) needed.push('.gkh-fma .ap');
    if (tutorial) needed.push('.gkt-card.on .gkt-summary');
    if (mode === 'ask') needed.push('.gka-chip-no');
    for (const sel of needed) {
      const node = q(sel), r = node?.getBoundingClientRect();
      if (!r?.width || !r.height) problems.push('missing ' + sel);
      else if (node.tagName === 'BUTTON' && !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
        problems.push('blocked ' + sel);
      }
    }
    if (!nav || !nav.innerText.includes(active ? 'LNAV' : 'ROTA')) return [...problems, 'route mode'];
    for (const span of nav.children) if (span.scrollWidth > span.clientWidth + 1) problems.push('clipped ' + span.innerText);
    const row = nav.getBoundingClientRect();
    if (row.left < 0 || row.right > innerWidth) problems.push('offscreen');
    const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const tab = q('.gkf-tab').getBoundingClientRect();
    for (const control of ['.gka-chip', '.gka-chip-main']) {
      if (intersects(tab, q(control).getBoundingClientRect())) problems.push('task tab overlaps ' + control);
    }
    for (const node of document.querySelectorAll('.gka-chip, .gka-chip-ask, .gkf-tab, .gkt-card.on, .gkx-btn, .gkh-tape, [data-qa="refuel"]')) {
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(node).visibility === 'hidden') continue;
      if (intersects(r, row)) problems.push('overlaps ' + node.className);
    }
    return problems;
  }, { tutorial, mode });
  assert.deepEqual(problems, [], mode + ' at ' + page.viewportSize().width);
}

try {
  for (const aircraft of ['a320neo', 'f16']) {
    // The A320 has a tutorial card. The F16's extra buttons can push GÖREV below the top row.
    const tutorial = aircraft === 'a320neo';
    const page = await newSilentPage(browser, { viewport: sizes[0], isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((tutorial) => localStorage.setItem('gokyuzu.settings',
      JSON.stringify({ assist: true, assistChosen: true, tutorial, muted: true, radio: 'off', hudMode: 'compact' })), tutorial);
    const url = new URL('?map=ist&spawn=IST-AIR-BOGAZ&quality=low&telemetry=0', base);
    url.searchParams.set('aircraft', aircraft);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.ffc && window.__game.view.visual.time > 3);
    await page.evaluate(async (tutorial) => {
      const { navRoute, world, view } = window.__game;
      if (tutorial) navRoute.add(12000, -41000);
      else {
        // A real approach adds the longer GİRİŞ leg label beside the autopilot fields.
        const { findRunwayEnd } = await import('/src/nav/route.js');
        navRoute.setApproach(findRunwayEnd(world.runways, 'LTFM 35L'), view.spec.category);
      }
    }, tutorial);
    const ap = page.locator('button[data-id="ap"]');
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.waitForFunction(() => document.querySelector('.gkh-fma.on .nav')?.textContent.includes('ROTA'));
      await page.waitForTimeout(450);
      await check(page, tutorial, 'route');
      await ap.tap();
      await page.waitForFunction(() => document.querySelector('.gkh-fma.on .nav')?.textContent.includes('LNAV'));
      await check(page, tutorial, 'nav');
      await page.locator('.gka-chip-main').tap();
      await page.locator('.gka-chip-no').waitFor({ state: 'visible' });
      await check(page, tutorial, 'ask');
      await page.locator('.gka-chip-no').tap();
      await ap.tap();
      console.log('PASS', aircraft, size);
    }
    await page.waitForFunction(() => !window.__game.view.autopilot.on);
    await page.evaluate(() => window.__game.navRoute.clear());
    await page.locator('.gkh-fma').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.gkh-touch-fma').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
