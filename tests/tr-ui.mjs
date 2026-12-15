// Start a local game server first. Usage: node tests/tr-ui.mjs [port]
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
    const p = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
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
} finally {
  await browser.close();
}
