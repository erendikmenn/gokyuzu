// Short optional browser check. Run the local server with node tools/serve.mjs 5816 --loopback.
// Add --departure to exercise all four ATC exchanges, right through takeoff clearance.
import assert from 'node:assert/strict';
import { acknowledgeDeparture, isGroundService } from './ground-atc-browser.mjs';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const site = 'http://127.0.0.1:5816';
const wasm = process.argv.includes('--wasm'), remote = process.argv.includes('--remote'), ref = remote ? 'remote' : wasm ? 'G6' : 'A15';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--enable-gpu', '--disable-background-networking'] });
try {
  const page = await newSilentPage(browser, { viewport: { width: 1180, height: 720 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.text().startsWith('[ground]')) errors.push(m.text()); });
  await page.route('**/*', (r) => new URL(r.request().url()).origin === site ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({ muted: true, tutorial: false })));
  const url = site + '/?aircraft=' + (wasm ? 'b737' : 'a320neo') + '&map=sf&spawn=KSFO-28R&quality=low&telemetry=0' + (wasm ? '&fdm=wasm' : '');
  const go = async (suffix) => {
    await page.goto(url + suffix, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt, null, { timeout: 45000 });
  };
  const gate = (icao) => page.evaluate((icao) => !window.dispatchEvent(new CustomEvent('irtifa:gate-request', {
    detail: { icao, aircraft: __game.aircraftId }, cancelable: true,
  })), icao);
  const click = (op) => page.locator('.gk-apron [data-op="' + op + '"]:visible').click({ timeout: 4000 });
  const rampCount = (name, count) => page.waitForFunction(({ name, count }) => {
    const ramp = __game.scene.getObjectByName('ground-ops');
    let n = 0;
    ramp?.traverseVisible((o) => { if (o.name === name) n++; });
    return n === count;
  }, { name, count }, { timeout: 4000 });
  const clearOfSpeedTape = () => page.evaluate(() => {
    const hud = __game.hud, original = hud.mode;
    try {
      return ['compact', 'full'].every((mode) => {
        hud.setMode(mode);
        const panel = document.querySelector('.gk-apron').getBoundingClientRect();
        const tape = document.querySelector('.gkh-tape').getBoundingClientRect();
        return panel.width > 0 && tape.width > 0 && (panel.left > tape.right || panel.right < tape.left || panel.bottom < tape.top);
      });
    } finally { hud.setMode(original); }
  });
  const snapshot = () => page.evaluate(() => {
    const s = __game, t = s.groundOps?.active;
    return { fdm: s.fdm, phase: t?.phase, ref: t?.stop.ref, left: t?.guide.left, ready: t?.guide.ready,
      fuel: s.view.fuel, mass: s.view.mass, crash: s.view.crashed, speed: s.view.groundSpeed, parked: s.view.parkingBrake,
      route: s.navRoute.approach?.name, panel: document.querySelector('.gk-apron')?.innerText };
  });
  // Fast-forward the waiting periods with the same in-thread host and control used by main.js.
  // The actual keyboard, buttons, active frame loop and route change still run in the page.
  const advance = async (phase) => {
    const seen = await page.evaluate((phase) => {
      const s = __game, { simHost: host, groundOps: ops, view, input } = s;
      const limit = { start: 1500, holdShort: 15000, ready: 2500, empty:550, loaded:550 }[phase] || 350;
      for (let i = 0; i < limit && ops.active && !view.crashed; i++) {
        if (ops.active.phase === phase && (phase !== 'taxi' || ops.active.guide.ready)) return true;
        const raw = ops.control(input.state, 0.1);
        host.step(0.1, raw);
        host.frame();
        input.setThrottle(raw.throttle);
      }
      return false;
    }, phase);
    assert.ok(seen, phase + ' ' + JSON.stringify(await snapshot()));
  };
  try {
    if (!wasm && !remote) {
      await go('');
      assert.ok(!await gate('KSFO'));
      const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name));
      assert.deepEqual(resources.filter(isGroundService), []);
    }
    await go('&groundOps=1&groundStart=' + ref);
    await page.waitForFunction(() => __game.groundOps, null, { timeout: 5000 });
    const start = await snapshot();
    console.log(start);

    assert.equal(start.fdm, wasm ? 'wasm' : 'js');
    assert.ok(await clearOfSpeedTape());
    if (remote) assert.ok(start.panel.includes('PARK ')); else assert.equal(start.ref, ref);
    assert.ok(!await gate('KSFO'));
    await page.keyboard.press('2');
    await page.waitForFunction(() => __game.view.groundSpeed > 0.45, null, { timeout: 10000 });
    await advance('taxi');
    await click('next');
    await click('next');
    await advance('connect');
    await click('next');
    await advance('unload');
    await rampCount('baggage_cart', 2);
    await rampCount('stairs_truck', remote ? 1 : 0);
    const parked = await snapshot();
    assert.ok(parked.parked);
    await click('next');
    await advance('empty');
    assert.equal((await snapshot()).mass, parked.mass - 1200);
    await click('next');
    await advance('load');
    await click('next');
    await advance('loaded');
    await click('next');
    await advance('push');
    await rampCount('tug', 1);
    await acknowledgeDeparture(page);
    await click('next');
    assert.equal((await snapshot()).phase, 'towing', 'No new clearance for the same parked exit');
    await advance('start');
    await click('next');
    await advance('route');
    if (process.argv.includes('--departure')) {
      await acknowledgeDeparture(page, 'autoTaxi');
      await click('autoTaxi');
      await advance('holdShort');
      await acknowledgeDeparture(page, 'lineUp');
      await click('lineUp');
      await advance('ready');
      await acknowledgeDeparture(page, 'depart');
      assert.equal(await page.locator('.gk-apron [data-op="manual"]:visible').count(), 0);
      await click('depart');
      const final = await snapshot();
      assert.ok(!final.phase && !final.crash && final.parked && final.speed < .15);
      await rampCount('ground-ops', 0);
    } else {
      await click('route');
      const final = await snapshot();
      console.log(final);
      assert.ok(!final.phase && !final.crash && final.parked && final.fuel > start.fuel && final.route);
      await rampCount('ground-ops', 0);
      assert.ok(await clearOfSpeedTape());
      assert.ok(!await gate('KOAK') && await gate('KSFO'));
      await click('cancel');
      await rampCount('ground-ops', 0);
      await page.keyboard.press('r');
      await page.click('.gk-flight-confirm .accept');
      await page.locator('.gk-flight-confirm').waitFor({ state: 'detached' });
      await page.keyboard.press('F8');
      assert.ok((await snapshot()).phase === 'taxi');
      await page.keyboard.press('r');
      await page.click('.gk-flight-confirm .accept');
      await page.locator('.gk-flight-confirm').waitFor({ state: 'detached' });
      assert.ok(!(await snapshot()).phase);
      await rampCount('ground-ops', 0);
    }
    assert.deepEqual(errors, []);
    console.log('PASS ground Chrome', ref);
  } catch (e) {
    console.error(errors, await snapshot().catch(() => 'no snapshot'));
    throw e;
  }
} finally { await browser.close(); }
