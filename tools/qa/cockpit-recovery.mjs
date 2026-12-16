// Keep the pilot in control during a first-person model download outage.
// Use a local build, e.g. node tools/qa/cockpit-recovery.mjs http://127.0.0.1:8000/ [--webkit]
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { openGame } from '../perf/lib.mjs';

const url = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
const safari = process.argv.includes('--webkit');
const browser = safari ? await webkit.launch() : await chromium.launch({ args: ['--mute-audio', '--enable-gpu'] });
async function verify(aircraft, mode) {
  const page = await newSilentPage(browser, { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const errors = [];
  let hits = 0, retryAt = 0, recoveredAt = 0, release;
  const swapping = mode === 'swap' || mode === 'swap-away';
  try {
    page.on('pageerror', e => errors.push(e.message));
    if (swapping) {
      const gate = new Promise(r => { release = r; });
      await page.route(/\/aircraft\/a320neo\/a320neo(?:\.phone)?\.glb(?:\?|$)/, async route => {
        if (!route.request().headers().range) await gate;
        await route.continue();
      });
    }
    await page.route(/_cockpit(?:\.phone)?\.glb(?:\?|$)/, route => {
      hits++;
      if (mode === 'missing') return route.fulfill({status:404, body:'missing deck'});
      if (hits <= 3) {
        if (hits === 3) {
          retryAt = Date.now();
          if (mode === 'swap') setTimeout(release, 100);
        }
        return route.fulfill({status:503, body:'temporary failure'});
      }
      if (hits === 4) recoveredAt = Date.now();
      return route.continue();
    });
    const direct = mode === 'direct';
    await openGame(page, {aircraft, base:url.href, spawn:'LTBA-05', quality:'low',
      extra:'&map=ist&lod=' + Number(swapping) + '&telemetry=0' + (direct ? '&view=cockpit' : '')});
    if (swapping) assert.ok(await page.evaluate(() => !!window.__game.standIn));
    const select = async view => {
      await page.keyboard.press('t');
      await page.waitForFunction(v => window.__game.cameraRig.view === v, view);
    };
    if (direct) {
      assert.equal(await page.evaluate(() => window.__game.cameraRig.view), 'cockpit');
    } else {
      await page.waitForFunction(() => typeof window.__game.loadCockpit === 'function', null, {timeout:6000});
      assert.equal(hits, 0, 'no eager cockpit allocation on a phone');
      await select('cockpit');
    }
    if (mode === 'missing') {
      await page.waitForTimeout(4600);
      assert.equal(hits, 1, 'never keep fetching a permanent 404');
    } else {
      const end = Date.now() + 11000;
      while (hits < 3 && Date.now() < end) await page.waitForTimeout(100);
      assert.ok(hits === 3 || (direct && hits === 4), 'three consecutive failures');
      // Check both cases: staying in FPV and switching away before the next attempt.
      if (mode === 'swap-away') {
        await select('exterior');
        release();
        await page.waitForFunction(() => !!window.__game.swapAt);
        assert.equal(hits, 3, 'no deck fetch from the exterior on a model swap');
        await select('cockpit');
      } else if (mode === 'leave') {
        await select('exterior');
        await page.waitForTimeout(4500);
        assert.equal(hits, 3, 'stop while the pilot flies outside');
        await select('cockpit');
      }
      await page.waitForFunction(() => window.__game.rig.cockpitReady && window.__game.displays.length,
        null, {timeout:12000});
      if (swapping) await page.waitForFunction(() => !!window.__game.swapAt && window.__game.rig.cockpitReady);
      assert.equal(hits, 4, 'a recovered connection must load the cockpit once');
      assert.ok(recoveredAt - retryAt > 1900, 'request restarted after only ' + (recoveredAt - retryAt) + ' ms');
      await select('exterior');
      await select('cockpit');
      await page.waitForTimeout(250);
      assert.equal(hits, 4);
    }
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => window.__game.renderer.getContext().isContextLost()), false);
    console.log('PASS', aircraft, mode, hits);
  } finally { release?.(); await page.close(); }
}
try {
  await verify('a320neo', 'swap');
  await verify('a320neo', 'swap-away');
  await verify('a320neo', 'hold');
  await verify('b737', 'leave');
  await verify('b737', 'direct');
  await verify('a320neo', 'missing');
} finally { await browser.close(); }
