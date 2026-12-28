// With the existing local assets and WASM build: node tools/serve.mjs 5811 --loopback
// Then node tests/flight-endings-smoke.mjs. Playwright launches Chrome with a fresh temporary profile.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const origin = 'http://127.0.0.1:5811';
const args = ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
if (process.platform === 'darwin') args.push('--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
try {
  for (const touch of [false, true]) {
    const fdm = touch ? 'wasm' : 'js';
    const viewport = touch ? { width: 568, height: 320 } : { width: 1120, height: 700 };
    const page = await newSilentPage(browser, { viewport, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    await page.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({ assist: false, assistChosen: true, tutorial: false, muted: true, radio: 'off' })));
    await page.goto(`${origin}/?map=sf&aircraft=a320neo&quality=low&telemetry=0&touch=${+touch}&fdm=${fdm}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt && window.__game.landing && window.__game.ffc);
    assert.equal(await page.evaluate(() => window.__game.fdm), fdm);
    const card = page.locator('.gkls-card.end.on');
    const button = (name) => card.getByRole('button', { name, exact: true });
    const press = (b) => touch ? b.tap({ timeout: 4000 }) : b.click({ timeout: 4000 });
    const checkButtons = async () => {
      // Center immediately. Animating from the compact score position can put actions outside the viewport.
      assert.ok(!await card.evaluate((c) => c.getAnimations().some((a) => a.transitionProperty === 'transform')));
      const blocked = await card.locator('.gkls-actions button').evaluateAll((all) => all.filter((b) => {
        const r = b.getBoundingClientRect();
        return r.height < 44 || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight
          || document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== b;
      }).map((b) => b.innerText));
      assert.deepEqual(blocked, []);
    };
    // Advance only the simulation and the score card between rendered frames, with the loaded world's real queries.
    const fly = (water) => page.evaluate(async (water) => {
      const { view: f, simHost, landing, world } = window.__game;
      const { runwayEnds } = await import('/src/flight/fixedwing-autopilot.js');
      const { clamp, DEG, KT, FT } = await import('/src/missions/util.js');
      const end = runwayEnds(world.runways).find((e) => e.name === 'KSFO 28R');
      const start = water ? { x: 3000, z: -4000, heading: 100 * DEG, altitude: 2500 * FT, speed: 210 * KT }
        : { x: end.x - end.dx * 6000, z: end.z - end.dz * 6000, heading: end.course, altitude: end.elevation + 6300 * Math.tan(3 * DEG) };
      f.reset(start, world, water ? { gearDown: false, flapIndex: 0 } : undefined);
      landing.reset();
      const dt = 1 / 60, stick = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 };
      for (let i = 0; i < 15000 && !f.crashed && !landing.ending; i++) {
        if (!water && i === 60) f.command('autopilot');
        simHost.step(dt, stick); simHost.frame(); landing.update(dt, f);
        if (water) {
          if (i === 180) f.failures.inject('engineAll', { restartable: false });
          const vs = -Math.max(1, f.agl * 0.05);
          const pitch = f.agl > 60 ? clamp(f.pitch + (f.ias / KT - 150) * 0.12, -6, 8) : clamp(f.pitch + (vs - f.verticalSpeed) * 0.6, 2, 11.5);
          stick.pitch = clamp((pitch - f.pitch) * 0.12 - f.angularVelocity.x * 0.8, -1, 1);
          stick.roll = clamp(-f.roll * 0.05, -1, 1);
          stick.throttle = 0;
        } else if (f.onGround) { stick.throttle = 0; stick.brake = 0.65; }
      }
      landing.update(20, f);
      if (!landing.ending || !!f.ditched !== water || f.crashed) throw Error(JSON.stringify([f.crashReason, f.ditched, f.groundSpeed, landing.debug()]));
      return f.resets;
    }, water);
    const before = await fly(true);
    await button('Yeniden başla').waitFor({ timeout: 4000 });
    assert.equal(await card.count(), 1);
    assert.match(await card.innerText(), /Kontrollü suya iniş/);
    await checkButtons();
    if (touch) await press(button('Yeniden başla'));
    else {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Ana menü');
      await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter');
    }
    assert.deepEqual(await page.evaluate(() => {
      const { view: f, paused, landing, crashTimer } = window.__game;
      return [f.resets, f.ditched, f.crashed, f.failures.active.size, !!paused, landing.ending, crashTimer];
    }), [before + 1, false, false, 0, false, false, 0]);
    await fly(false);
    assert.match(await card.innerText(), /İniş tamamlandı/);
    assert.equal(await button('Uçuşu bitir').count(), 1);
    await checkButtons();
    await press(button('Yeni rota'));
    await page.locator('.gkn.open').waitFor({ timeout: 4000 });
    assert.ok(await page.evaluate(() => window.__game.navMap.isOpen && !window.__game.landing.ending));
    await page.keyboard.press('Escape');
    await fly(true);
    await press(button('Ana menü'));
    await page.locator('.gkm').first().waitFor({ timeout: 8000 });
    assert.deepEqual(errors, []);
    console.log('PASS', fdm, viewport, 'engineAll → reset → autoland → route planner → ditch again → main menu');
    await page.close();
  }
} finally { await browser.close(); }
