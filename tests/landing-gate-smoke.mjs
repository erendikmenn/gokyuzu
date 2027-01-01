// node tools/serve.mjs 5823 --loopback, then node tests/landing-gate-smoke.mjs [--wasm]
// Real KSFO scenery, in-thread flight model and UI. No groundStart or synthetic gate request.
import assert from 'node:assert/strict';
import { acknowledgeDeparture, isGroundService } from './ground-atc-browser.mjs';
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
  const go = async (suffix) => {
    await page.goto(url + suffix, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.__game?.readyAt && __game.landing && __game.ffc, null, { timeout: 45000 });
    assert.equal(await page.evaluate(() => __game.fdm), fdm);
  };
  page.setDefaultTimeout(4000);

  // As in flight-endings-smoke: start 6 km out and run the autoland between rendered frames.
  const land = () => page.evaluate(async () => {
    const { view: f, world, simHost, landing } = __game;
    const { runwayEnds } = await import('/src/flight/fixedwing-autopilot.js');
    const { DEG } = await import('/src/missions/util.js');
    const end = runwayEnds(world.runways).find((e) => e.name === 'KSFO 28R');
    f.reset({ x: end.x - end.dx * 6000, z: end.z - end.dz * 6000, heading: end.course,
      altitude: end.elevation + 6300 * Math.tan(3 * DEG) }, world);
    const dt = 1 / 60, stick = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 };
    for (let i = 0; i < 15000 && !f.crashed && !landing.ending; i++) {
      if (i === 60) f.command('autopilot');
      if (f.onGround) { stick.throttle = 0; stick.brake = 0.65; }
      simHost.step(dt, stick); simHost.frame(); landing.update(dt, f);
    }
    if (!landing.ending || landing.last?.runway !== end.name || f.crashed) throw Error(JSON.stringify(landing.debug()));
    return f.resets;
  });
  const card = page.getByRole('dialog', { name: 'İniş tamamlandı' });
  const action = (name) => card.getByRole('button', { name, exact: true }).click();
  const apron = page.locator('.gk-apron article');
  const checkControls = async (resets, taxi = false) => {
    assert.deepEqual(await page.evaluate(() => {
      const { view, groundOps, scene, landing, paused, helpVisible, cruise, navMap, ffc } = __game;
      const blocked = document.querySelector('.gk-result-open, .gkls-actions, .gkls-card.on, .gkls-card[role="dialog"], .gkh-pause.show');
      return {
        resets: view.resets, phase: groundOps?.active?.phase, ramp: !!scene.getObjectByName('ground-ops'),
        result: landing.last, blocked: !!(blocked || landing.ending || landing.awaitingResult || paused || helpVisible || cruise || navMap.isOpen ||
          ffc.panel.isOpen || ffc.panel.root.hidden || document.activeElement.closest('.gkls, .gk-apron')),
        running: view.onGround && !view.crashed && !view.ditched && !view.autopilot.on && view.engines.every((e) => !e.out),
      };
    }), { resets, phase: taxi ? 'taxi' : undefined, ramp: taxi, result: null, blocked: false, running: true });
    assert.equal(await apron.isVisible(), taxi);
  };
  // Check both the default (JS) and an explicit opt-out (WASM) before loading ground services.
  const ground = [];
  const watch = (r) => { if (isGroundService(r.url())) ground.push(r.url()); };
  page.on('request', watch);
  await go(fdm === 'js' ? '' : '&groundOps=0');
  const before = await land();
  await card.waitFor();
  assert.equal(await card.getByRole('button', { name: /Kapıya ilerle/ }).count(), 0);
  await action('Devam et');
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => __game.ffc.panel.isOpen && !__game.landing.ending && !__game.paused));
  await page.keyboard.press('Enter');
  await page.keyboard.press('F8');
  assert.ok(!await page.evaluate(() => !!__game.groundOps));
  assert.equal(await page.locator('.gk-apron').count(), 0);
  await page.keyboard.press('r');
  await page.click('.gk-flight-confirm .accept');
  await page.locator('.gk-flight-confirm').waitFor({ state: 'detached' });
  await checkControls(before + 1);
  page.off('request', watch);
  assert.deepEqual(ground, []);
  console.log('PASS', fdm, 'manual taxi without ground services');

  await go('&groundOps=1');
  await page.waitForFunction(() => __game.groundOps);
  // A scored landing starts a series that blocks acceleration. Exercise both histories.
  const speed = page.getByRole('button', { name: '4×', exact: true });
  if (fdm === 'wasm') {
    // As in long-haul-smoke, place the plane at cruise altitude. Skip the descent with land() below.
    await page.evaluate(() => {
      __game.view.reset({ x: 0, z: -2500, heading: 0, altitude: 6096, speed: 200 }, __game.world);
      __game.view.command('autopilot');
    });
    await page.waitForFunction(() => !__game.longHaul.cruise.limit());
    await page.keyboard.press('p');
    await speed.click();
    assert.ok(await page.evaluate(() => __game.cruise?.clock.rate === 4 && __game.longHaul.recorder.active));
    const z = await page.evaluate(() => __game.view.position.z);
    await page.keyboard.press('p');
    await page.waitForFunction((z) => __game.view.position.z < z - 80 && __game.cruise?.clock.rate === 4, z);
    await page.keyboard.press('p');
    assert.ok(await page.evaluate(() => !__game.cruise && __game.longHaul.recorder.active));
    await page.keyboard.press('p');
  } else {
    const routeLanding = await land();
    await action('Yeni rota');
    await page.locator('.gkn.open').waitFor();
    assert.ok(await page.evaluate(() => __game.navMap.isOpen && !__game.landing.ending && !__game.groundOps.active));
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(() => !__game.navMap.isOpen && !__game.paused));
    await page.keyboard.press('r');
    await page.click('.gk-flight-confirm .accept');
    await page.locator('.gk-flight-confirm').waitFor({ state: 'detached' });
    await checkControls(routeLanding + 1);
    const restartLanding = await land();
    await action('Yeniden başla');
    await checkControls(restartLanding + 1);
  }
  const resets = await land();
  assert.ok(await page.evaluate(() => !__game.longHaul.recorder.active && !localStorage.getItem('gokyuzu.long-haul')));
  // A known stand has first focus. The crew must not cue another take-off.
  assert.ok(await page.locator('.gka-cue').first().isHidden());
  const gateAction = await page.evaluate(() => document.activeElement.textContent);
  assert.match(gateAction, /^Kapıya ilerle · Kapı B7 · \d{1,3}(?:\.\d{3})* m$/);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent),'Devam et');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent),gateAction);
  // A keyboard selection behind the pause controls must survive until the pilot returns.
  await page.keyboard.press('p');
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => __game.paused && __game.landing.ending && !__game.groundOps.active));
  await page.keyboard.press('p');
  // The shortcut must not reserve a stand behind the result and steal the button's request.
  await page.keyboard.press('F8');
  assert.ok(await page.locator('.gk-apron').isHidden());
  assert.ok(!await page.evaluate(() => !!__game.groundOps.active));
  if (fdm === 'wasm') await page.keyboard.press('Enter');
  else await action(gateAction);
  await apron.waitFor();
  assert.equal(await page.getByText(/^Taksiye devam et/).count(), 0);
  assert.match(await apron.innerText(), /KSFO · KAPI B7/);
  await checkControls(resets, true);
  await page.keyboard.press('p');
  assert.ok(await speed.isDisabled());
  assert.equal(await page.getByRole('button', { name: '1×', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('p');
  await checkControls(resets, true);
  console.log('PASS', fdm, fdm === 'wasm' ? '4× cruise → touchdown clears save' : 'Yeni rota → map → Escape', '→ taxi at 1×');

  // Steer at ~10 kt via the 19R crossing and south apron to B7 in this traffic-free fixture.
  // Run the same control → host → view cycle as ground-chrome between clicks. Never reset at the stand.
  const advance = (phase) => page.evaluate((phase) => {
    const { view: f, simHost, groundOps: ops, input, landing } = __game;
    const path = [[39, -201], [-386, 621], [-495, 554], [-570, 548], [-606, 623]];
    const limit = { taxi:4000, start:1500, empty:550, loaded:550 }[phase] || 350;
    for (let i = 0; i < limit && ops.active && !f.crashed; i++) {
      const t = ops.active;
      if (t.phase === phase && (phase !== 'taxi' || t.guide.ready)) return;
      let stick = input.state;
      if (t.phase === 'taxi') {
        const [x, z] = path[0] || [t.stop.x, t.stop.z];
        const dx = x - f.position.x, dz = z - f.position.z;
        if (Math.hypot(dx, dz) < 21) path.shift();
        const turn = Math.atan2(dx, -dz) * 180 / Math.PI - f.heading;
        const yaw = Math.max(-1, Math.min(1, (turn - 360 * Math.round(turn / 360)) / 22));
        stick = { ...stick, yaw, throttle: f.groundSpeed < 5 ? 0.2 : 0, brake: Math.max(0, (f.groundSpeed - 5.5) * 0.2) };
      }
      const out = ops.control(stick, 0.1);
      simHost.step(0.1, out); simHost.frame(); input.setThrottle(out.throttle); landing.update(0.1, f);
    }
    throw Error(JSON.stringify([phase, f.crashReason, ops.active?.guide, document.querySelector('.gk-apron').innerText]));
  }, phase);
  const next = (name) => apron.getByRole('button', { name }).click();
  const load = () => page.evaluate(() => {
    const f = __game.view;
    return { parked: f.parkingBrake, fuel: f.fuel, zfw: f.mass - f.fuel };
  });
  // Prove the live loop updates guidance before stepping the controls ourselves.
  const distance = await page.evaluate(() => __game.groundOps.active.guide.distance);
  assert.ok(distance > 1000);
  await page.keyboard.press('2');
  await page.waitForFunction((d) => __game.view.throttle > 0.1 && __game.groundOps.active.guide.distance < d - 0.2, distance);
  await advance('taxi');
  await next('Park frenini çek');
  await next('Motorları durdur');
  await advance('connect');
  await next(/bagaj aracı çağır/);
  await advance('unload');
  const parked = await load();
  assert.ok(parked.parked);
  await next('Bagajı indir');
  await advance('empty');
  assert.equal((await load()).zfw, parked.zfw - 1200);
  await next(/Yakıt al ·/);
  await advance('load');
  await next('Bagajı yükle');
  await advance('loaded');
  const ready = await load();
  assert.ok(ready.fuel > parked.fuel && ready.zfw === parked.zfw);
  await next('Araçları gönder');
  await advance('push');
  await acknowledgeDeparture(page);
  await next('Freni bırak ve geri it');
  await advance('start');
  await next('Motorları çalıştır');
  await advance('route');
  await next('KOAK 12 rotasını kur');
  assert.ok(await page.evaluate(() => __game.navRoute.hasActive && __game.navRoute.approach?.name === 'KOAK 12' && __game.view.parkingBrake));
  await checkControls(resets);
  await page.keyboard.press('2');
  await page.waitForFunction(() => !__game.view.parkingBrake && __game.view.groundSpeed > 0.45, null, { timeout: 8000 });
  // Reopen services before R to catch a stuck reservation or input owner.
  await page.keyboard.press('F8');
  await checkControls(resets, true);
  await page.keyboard.press('r');
  await page.click('.gk-flight-confirm .accept');
  await page.locator('.gk-flight-confirm').waitFor({ state: 'detached' });
  await checkControls(resets + 1);
  // Let input.update adopt the reset lever before sending a new preset.
  await page.waitForFunction(() => __game.view.pendingThrottle == null);
  assert.ok(await page.evaluate(() => __game.view.parkingBrake && !__game.input.state.throttle && !__game.crashTimer));
  await page.keyboard.press('2');
  await page.waitForFunction(() => !__game.view.parkingBrake && __game.view.throttle > 0.1);
  assert.deepEqual(errors, []);
  console.log('PASS', fdm, 'A320 KSFO 28R → Kapıya ilerle → B7 → services → pushback → KOAK 12 → taxi → reset');
} finally { await browser.close(); }
