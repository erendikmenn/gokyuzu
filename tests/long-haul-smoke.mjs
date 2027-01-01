// node tools/serve.mjs 5814 --loopback (local assets only), then node tests/long-haul-smoke.mjs
// Optional GK_FDM=wasm: JS departure, Rust/WASM on the return. Chrome creates a disposable profile.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:5814';
const url = origin + '/?lang=tr&aircraft=a320neo&spawn=AIR-CITY&quality=low&prewarm=0&pr=0.5&telemetry=0';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking'] });
try {
  const page = await browser.newPage({ viewport: { width: 980, height: 660 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.error(e); });
  page.on('dialog', (dialog) => dialog.accept());
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('gokyuzu.settings', JSON.stringify({ muted: true, tutorial: false, assist: false, fps: 30 }));
  });
  const ready = () => page.waitForFunction(() => window.__game?.readyAt, null, { timeout: 40000 });
  const pause = () => page.keyboard.press('p');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(url);
  await ready();
  // The regular map spawns are at runway or sightseeing height. Use the game's actual host for a trimmed cruise.
  await page.evaluate(() => {
    const g = window.__game;
    g.view.reset({ x: 0, z: -2500, heading: 0, altitude: 6096, speed: 200 }, g.world, { mass: 62500, fuel: 6500 });
  });
  await page.keyboard.press('t');
  await button('Seyir hızını seç').click({timeout:5000});
  await button('Otopilotu aç').click();
  assert.equal(await page.evaluate(() => __game.cameraRig.view), 'cockpit');
  await button('16×').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await button('16×').isEnabled(), true, await page.locator('.gkl-panel').innerText());
  await button('16×').click();
  await pause();
  const sample = () => page.evaluate(() => ({ sim:__game.view.simTime, wall:performance.now() }));
  await page.waitForFunction(() => __game.cruise?.clock.effectiveRate > 0, null, {timeout:6000});
  const before = await sample();
  await page.waitForTimeout(1800);
  const after = await sample();
  const actual = 1000 * (after.sim - before.sim) / (after.wall - before.wall);
  assert.ok(Math.abs(actual - 16) < 1.2, 'effective rate ' + actual);
  await button('Normal hıza dön').click();
  await button('Seyir hızını seç').click();
  console.log('PASS cockpit speed selector, measured', actual.toFixed(2) + '×');
  await button('4×').click();
  assert.equal(await button('4×').getAttribute('aria-pressed'), 'true');
  await pause();
  await page.waitForFunction(() => window.__game.view.position.z < -2700, null, { timeout: 6000 });
  assert.equal(await page.evaluate(() => window.__game.cruise?.clock.rate), 4);
  await page.keyboard.down('a');
  await page.waitForFunction(() => !window.__game.cruise);
  await page.keyboard.up('a');
  await pause();
  await button('Uçuşu kaydet').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gokyuzu.long-haul')));
  assert.ok(saved.fuel < 6500 && saved.z < -2700);
  console.log('PASS Chrome 4× cruise, manual override and save');
  const fdm = process.env.GK_FDM || 'js';
  await page.goto(origin + '/?lang=tr&quality=low&pr=0.5&prewarm=0&telemetry=0&fdm=' + fdm);
  await button('Uçuşa devam et').click({ timeout: 8000 });
  await ready();
  const restored = await page.evaluate(() => {
    const g = window.__game;
    return [g.fdm, g.paused, g.longHaulUsed, g.view.autopilot.on, g.view.position.z, g.view.fuel, !!g.cruise, g.simHost.tick];
  });
  assert.deepEqual(restored, [fdm, true, true, true, saved.z, saved.fuel, false, 0]);
  await pause();
  await page.waitForFunction(() => window.__game.simHost.tick > 2);
  await pause();
  await page.keyboard.press('r');
  await page.click('.gk-flight-confirm .accept');
  await page.locator('.gk-flight-confirm').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => localStorage.getItem('gokyuzu.long-haul')), null);
  assert.ok(!/Otomatik kayıt açık/.test(await page.locator('.gkl-panel').innerText()));
  assert.equal(await button('4×').isDisabled(), true);
  console.log('PASS Chrome paused resume at 1×, no drift and reset cleanup', fdm);
  // Reuse the actual save in this disposable profile to exercise the other start choice.
  await page.evaluate((s) => localStorage.setItem('gokyuzu.long-haul', JSON.stringify(s)), saved);
  await page.goto(origin + '/?lang=tr&quality=low&pr=0.5&prewarm=0&telemetry=0');
  await button('Yeni uçuş').click({ timeout: 8000 });
  await page.waitForFunction(() => window.__game && !window.__game.flight);
  assert.equal(await page.evaluate(() => localStorage.getItem('gokyuzu.long-haul')), null);
  assert.deepEqual(errors, []);
  console.log('PASS Chrome new flight choice');
} finally { await browser.close(); }
