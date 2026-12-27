// node tools/serve.mjs 5823 --loopback, then node tests/landing-gate-smoke.mjs [--wasm]
// Real KSFO scenery, in-thread flight model and UI. No groundStart or synthetic gate request.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const origin = 'http://127.0.0.1:5823';
const fdm = process.argv.includes('--wasm') ? 'wasm' : 'js';
const args = ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
if (process.platform === 'darwin') args.push('--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
try {
  const page = await newSilentPage(browser, { viewport: { width: 1180, height: 720 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.text().startsWith('[ground]')) errors.push(m.text()); });
  await page.route('**/*', (r) => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({
    assist: false, assistChosen: true, tutorial: false, muted: true, radio: 'off',
  })));
  const url = origin + '/?map=sf&spawn=KSFO-28R&aircraft=a320neo&quality=low&telemetry=0&fdm=' + fdm;
  await page.goto(url + '&groundOps=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game?.readyAt && __game.landing && __game.ffc && __game.groundOps);
  assert.equal(await page.evaluate(() => __game.fdm), fdm);

  // As in flight-endings-smoke: start 6 km out and run the autoland between rendered frames.
  const land = () => page.evaluate(async () => {
    const { view: f, world, simHost, landing } = __game;
    const { runwayEnds } = await import('/src/flight/fixedwing-autopilot.js');
    const { DEG } = await import('/src/missions/util.js');
    const end = runwayEnds(world.runways).find((e) => e.name === 'KSFO 28R');
    f.reset({ x: end.x - end.dx * 6000, z: end.z - end.dz * 6000, heading: end.course,
      altitude: end.elevation + 6300 * Math.tan(3 * DEG) }, world);
    landing.reset();
    const dt = 1 / 60, stick = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 };
    for (let i = 0; i < 15000 && !f.crashed && !landing.ending; i++) {
      if (i === 60) f.command('autopilot');
      if (f.onGround) { stick.throttle = 0; stick.brake = 0.65; }
      simHost.step(dt, stick); simHost.frame(); landing.update(dt, f);
    }
    if (!landing.ending || landing.last?.runway !== end.name || f.crashed) throw Error(JSON.stringify(landing.debug()));
    return f.resets;
  });
  const card = page.getByRole('dialog', { name: 'Uçuş tamamlandı' });
  const apron = page.locator('.gk-apron article');
  const resets = await land();
  // The shortcut must not reserve a stand behind the result and steal the button's request.
  await page.keyboard.press('F8');
  assert.ok(await page.locator('.gk-apron').isHidden());
  assert.ok(!await page.evaluate(() => !!__game.groundOps.active));
  await card.getByRole('button', { name: 'Kapıya ilerle' }).click({ timeout: 4000 });
  await apron.waitFor({ timeout: 4000 });
  assert.equal(await page.getByText(/^Taksiye devam et/).count(), 0);
  assert.match(await apron.innerText(), /KSFO · (KAPI|PARK) /);
  assert.deepEqual(await page.evaluate(() => {
    const { view, landing, groundOps, paused } = __game;
    return [view.resets, groundOps.active?.phase, landing.ending, landing.rolling, !!paused,
      !!document.querySelector('.gk-result-open, .gkls-actions, .gkls-card.on, .gkls-card[role="dialog"]')];
  }), [resets, 'taxi', false, false, false, false]);
  await page.keyboard.press('r');
  assert.deepEqual(await page.evaluate(() => {
    const { view, landing, groundOps, scene, paused } = __game;
    return [view.resets, view.crashed, !!paused, landing.last, !!groundOps.active, !!scene.getObjectByName('ground-ops')];
  }), [resets + 1, false, false, null, false, false]);
  assert.ok(await apron.isHidden());
  assert.deepEqual(errors, []);
  console.log('PASS', fdm, 'A320 KSFO 28R → Kapıya ilerle → taxi → reset');
} finally { await browser.close(); }
