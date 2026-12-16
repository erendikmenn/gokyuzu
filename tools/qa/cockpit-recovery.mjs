// Keep the pilot in control during a first-person model download outage.
// Use a local build, e.g. node tools/qa/cockpit-recovery.mjs http://127.0.0.1:8000/ [--webkit]
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { openGame } from '../perf/lib.mjs';

const url = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
const safari = process.argv.includes('--webkit');
const browser = safari ? await webkit.launch() : await chromium.launch({ args: ['--mute-audio', '--enable-gpu'] });
async function verify(aircraft, mode) {
  const page = await browser.newPage({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const errors = [];
  let hits = 0, retryAt = 0;
  try {
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/_cockpit(?:\.phone)?\.glb(?:\?|$)/, route => {
      hits++;
      if (mode === 'missing') return route.fulfill({status:404, body:'missing deck'});
      if (hits <= 3) {
        if (hits === 3) retryAt = Date.now();
        return route.fulfill({status:503, body:'temporary failure'});
      }
      return route.continue();
    });
    const direct = mode === 'direct';
    await openGame(page, {aircraft, base:url.href, spawn:'LTBA-05', quality:'low',
      extra:'&map=ist&lod=0&telemetry=0' + (direct ? '&view=cockpit' : '')});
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
      if (mode === 'leave') {
        await select('exterior');
        await page.waitForTimeout(4500);
        assert.equal(hits, 3, 'stop while the pilot flies outside');
        await select('cockpit');
      }
      await page.waitForFunction(() => window.__game.rig.cockpitReady && window.__game.displays.length,
        null, { timeout:12000 }).catch(() => {});
      assert.equal(hits, 4, 'a recovered connection must load the cockpit once');
      assert.ok(Date.now() - retryAt > 1900, 'give the connection time to recover');
      await page.waitForFunction(() => window.__game.rig.cockpitReady && window.__game.displays.length,
        null, {timeout:1000});
      await select('exterior');
      await select('cockpit');
      await page.waitForTimeout(250);
      assert.equal(hits, 4);
    }
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => window.__game.renderer.getContext().isContextLost()), false);
    console.log('PASS', aircraft, mode, hits);
  } finally { await page.close(); }
}
try {
  await verify('a320neo', 'hold');
  await verify('b737', 'leave');
  await verify('b737', 'direct');
  await verify('a320neo', 'missing');
} finally { await browser.close(); }
