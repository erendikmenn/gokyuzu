#!/usr/bin/env node
// Local staging publish check. Exercise solo flights and the offline duel.
// tools/qa/online.mjs checks the private flight / duel controls separately.
//   node tools/qa/staging-ribbon.mjs http://127.0.0.1:8000/ [screenshot-folder]
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:8000/';
const out = process.argv[3];
if (out) fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: process.platform === 'darwin'
  ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [] });

async function run(mode, query, touch) {
  const page = await newSilentPage(browser, { viewport: touch ? { width: 844, height: 390 } :
    { width: 1440, height: 900 }, hasTouch: touch, isMobile: touch });
  try {
    const url = new URL(base);
    url.search = '?telemetry=0&quality=low&map=ist&' + query;
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt, null, { timeout: 90000 });
    assert.equal(await page.evaluate(() => window.__game.build?.target), 'staging', 'use a staging build');
    if (mode === 'duel') {
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => window.__game.duel?.phase === 'run');
    }
    await page.waitForTimeout(850);   // loading card has finished fading out
    const sizes = touch ? [[568, 320], [667, 323], [740, 348], [844, 390], [1024, 768]] : [[1440, 900]];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      const result = await page.evaluate(() => {
        const badge = [...document.body.children].find((e) => e.textContent.startsWith('STAGING · '));
        const r = badge.getBoundingClientRect(), style = getComputedStyle(badge);
        const controls = [...document.querySelectorAll('.gkx-btn,.gkx-thr,.gkx-ped,.gka-chip,button')];
        const overlap = controls.filter((el) => {
          const b = el.getBoundingClientRect();
          return b.width && b.height && getComputedStyle(el).visibility === 'visible' &&
            b.right > r.left && b.bottom > r.top && b.left < r.right && b.top < r.bottom;
        });
        return { overlap: overlap.map((e) => e.className), vertical: style.writingMode === 'vertical-rl',
          inside: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
          right: innerWidth - r.right, bottom: innerHeight - r.bottom, pointer: style.pointerEvents };
      });
      if (out && [568, 844, 1440].includes(width)) {
        await page.screenshot({ path: path.join(out, 'ribbon-' + mode + '-' + width + '.png') });
      }
      assert.ok(result.inside);
      assert.equal(result.pointer, 'none');
      assert.equal(result.vertical, touch);
      if (touch) assert.deepEqual(result.overlap, [], mode + ' ' + width + '×' + height + ' pixels');
      else assert.deepEqual([result.right, result.bottom], [10, 10]);
    }
    console.log('PASS staging ribbon', mode, sizes.length, 'viewport(s)');
  } finally { await page.context().close(); }
}

try {
  const runway = 'aircraft=a320neo&spawn=LTBA-05&view=cockpit';
  await run('deck', runway, true);
  await run('heli', 'aircraft=uh60&spawn=IST-HOVER-GALATA', true);
  await run('duel', 'mode=dogfight&aircraft=f16', true);
  await run('desktop', runway, false);
} finally { await browser.close(); }
