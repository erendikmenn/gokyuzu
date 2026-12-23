// Verify a fresh WebGL 2 probe after a user-requested retry. Run against
// a local server: node tools/qa/graphics-recovery.mjs http://127.0.0.1:8000/
import { newSilentPage } from './silent-page.mjs';
import { strict as assert } from 'node:assert';
import { chromium, webkit } from 'playwright';

const site = new URL(process.argv[2]);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname));
site.search = new URLSearchParams({ map: 'tr', aircraft: 'a320neo', spawn: 'TR-AIR-IST', to: 'ANK',
  view: 'cockpit', quality: 'low', pr: 1, telemetry: 0 });
for (const [engine, width, height] of [[chromium, 1280, 720], [webkit, 390, 844]]) {
  const browser = await engine.launch(engine === chromium ? { args: ['--mute-audio', '--enable-gpu'] } : {});
  try {
    const page = await newSilentPage(browser, { viewport: { width, height } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, muted: true, radio: 'off' }));
      const n = 1 + Number(sessionStorage.getItem('probe') || 0);
      sessionStorage.setItem('probe', n);
      if (n > 2) return;
      const context = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : context.call(this, kind, ...args);
      };
    });
    await page.goto(site.href, { waitUntil: 'domcontentloaded' });
    for (let i = 1; i <= 2; i++) {
      const button = page.getByRole('button', { name: 'Yeniden dene', exact: true });
      await button.waitFor();
      assert.equal(await page.locator('.gkg-try').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.evaluate(() => !!window.__game?.renderer), false);
      assert.equal(await page.evaluate(() => sessionStorage.getItem('gokyuzu.gateOk')), null);
      assert.equal(await page.evaluate(() => sessionStorage.getItem('probe')), String(i));
      await Promise.all([page.waitForEvent('domcontentloaded'), button.click()]);
    }
    await page.waitForFunction(() => window.__game?.readyAt && __game.rig.cockpitReady && __game.displays.length > 0,
      null, { timeout: 60000 });
    assert.equal(await page.locator('.gkg').count(), 0);
    assert.deepEqual(await page.evaluate(() => [__game.def.id, __game.choice.destination,
      __game.spawn.id, __game.cameraRig.view, sessionStorage.getItem('gokyuzu.gateOk')]),
      ['a320neo', 'ANK', 'TR-AIR-IST', 'cockpit', null]);
    assert.deepEqual(errors, []);
    console.log('PASS', engine.name(), 'WebGL unavailable twice, flight restored after manual retry');
  } finally { await browser.close(); }
}
