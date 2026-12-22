#!/usr/bin/env node
// node tools/qa/refuel.mjs http://127.0.0.1:5176/ [--aircraft f16|f22|f35|kaan|f4|nf5] [--sim thread|worker] [--fdm js|wasm]
//   [--map tr|ist|sf] [--spawn TR-AIR-ANK] [--phone] [--webkit] [--night] [--case join|hand|ram|home] [--shots folder]
// Air refuelling in the real game, with nothing but the player's own keys and buttons (except where a case says so):
//   join  the assisted refuelling from the call to the hand-back, the film, the tanker's own way on
//   hand  a player with a keyboard who follows the cues on the screen, from the pre-contact point to a full tank
//   ram   the virtual pilot is told to fly into the tanker: the flight has to end there
//   home  the tanker is hurried to its final approach (its own clock runs faster), then watched to its stand
// Also reported: what the refuelling costs the main thread per frame.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, sleep, arg, flag } from '../perf/lib.mjs';

const base = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : 'http://127.0.0.1:5176/';
const ac = arg('--aircraft', 'f16'), sim = arg('--sim', 'thread'), fdm = arg('--fdm', 'js'), map = arg('--map', 'tr'), what = arg('--case', 'join');
const spawn = arg('--spawn', { tr: 'TR-AIR-ANK', ist: 'IST-AIR-BOGAZ', sf: 'AIR-GGB' }[map]), phone = flag('--phone'), shots = arg('--shots', '');
if (shots) fs.mkdirSync(shots, { recursive: true });
const { browser, page, log } = await launch({
  engine: flag('--webkit') ? 'webkit' : 'chromium', width: phone ? 844 : 1440, height: phone ? 390 : 810, hasTouch: phone, isMobile: phone,
});
page.setDefaultTimeout(60000);
const photo = (n) => shots && page.screenshot({ path: path.join(shots, `${what}-${ac}-${n}.jpg`), type: 'jpeg', quality: 92 });
const until = (fn, s = 60, a) => page.waitForFunction(fn, a, { timeout: s * 1000, polling: 60 });
const press = (key, qa) => (phone ? page.locator(`[data-qa="${qa}"]`).tap() : page.keyboard.press(key));
const now = () => page.evaluate(() => {
  const g = window.__game, r = g.refuel, t = r?.trip, v = g.view, u = t?.unit || r?.fleet[0];
  return { ac: g.def.id, sim: g.simHost.kind, fuel: v.fuel, capacity: g.def.spec.mass.fuelCapacity, crashed: v.crashed, why: v.crashReason, assist: !!v.assist?.on, lever: g.input?.state?.throttle,
    trip: t && { assisted: t.assisted, stage: t.way.stage, range: t.range, full: t.full, kg: t.transfer.delivered, lost: t.lost }, boom: u?.boom.stage,
    tanker: u && { phase: u.flight.phase, kt: u.flight.ias / 0.514444, near: u.near, base: u.flight.base.name }, fleet: r?.fleet.length, film: !!r?.filming, used: !!g.refuelUsed,
    view: g.cameraRig.view, bars: document.documentElement.classList.contains('gk-refuel-cine') };
});
/** Main-thread time of the refuelling's own calls, per frame. */
const meter = () => page.evaluate(() => {
  const r = window.__game.refuel, frames = [];
  let sum = 0;
  for (const k of ['control', 'fly', 'film', 'update']) { const f = r[k]; r[k] = (...a) => { const t = performance.now(), out = f(...a); sum += performance.now() - t; if (k === 'update') { frames.push(sum); sum = 0; } return out; }; }
  window.qaCost = () => { const s = frames.splice(0).sort((a, b) => a - b); return { frames: s.length, mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(3), p95: +s[Math.floor(s.length * 0.95)].toFixed(3) }; };
});
const cost = async (name) => console.log(`main thread, ${name}:`, JSON.stringify(await page.evaluate(() => window.qaCost())), 'ms per frame');

/** A keyboard player who looks at the cues four times a second. */
async function byHand(seconds, done) {
  const down = new Set(), set = async (k, on) => { if (on !== down.has(k)) { on ? down.add(k) : down.delete(k); await page.keyboard[on ? 'down' : 'up'](k); } };
  const num = (t) => (/TAMAM/.test(t) ? 0 : Number(t.match(/[\d,]+/)[0].replace(',', '.')));
  for (const end = Date.now() + seconds * 1000; Date.now() < end && !(await page.evaluate(done)); await sleep(250)) {
    const g = await page.evaluate(() => { const r = document.querySelector('.rf-guide'); return r && !r.hidden ? [...r.children].map((c) => c.lastChild.textContent) : null; });
    const y = g ? num(g[0]) * (/Yuk/.test(g[0]) ? 1 : -1) : 0, x = g ? num(g[1]) * (/Sağ/.test(g[1]) ? 1 : -1) : 0, z = g ? num(g[2]) * (/İleri/.test(g[2]) ? 1 : -1) : 0;
    await set('ArrowRight', x > 0); await set('ArrowLeft', x < 0); await set('ArrowDown', y > 0); await set('ArrowUp', y < 0);
    const lined = Math.abs(x) + Math.abs(y) < 4;
    await set('KeyX', z > 0 && lined); await set('KeyZ', z < 0 || (z > 0 && !lined && z < 10));
  }
  for (const k of down) await page.keyboard.up(k);
}

try {
  await openGame(page, { base, aircraft: ac, spawn, quality: phone ? 'medium' : 'high', extra: `&map=${map}&sim=${sim}&fdm=${fdm}${flag('--night') ? '&night=1' : ''}${phone ? '&device=phone&touch=1' : ''}` });
  await until(() => { const g = window.__game; return g.refuel && !g.standIn && !g.simHost.resetting; }, 90);
  await sleep(2000);
  const start = await now();
  assert.deepEqual([start.ac, start.fleet], [ac, 0]);
  await meter();
  await press('F2', 'refuel');
  if (ac === 'nf5') {
    await sleep(1500);
    assert.equal((await now()).fleet, 0); await photo('unavailable');
  } else {
    await until(() => window.__game.refuel.trip, 60);
    const called = await now();
    assert.ok(called.trip.assisted && !called.assist && called.trip.range > 2500 && called.trip.range < 12000, JSON.stringify(called));
    await photo('call');
    if (what === 'home') {
      // up at the tanker's height first: nobody flies the receiver from here on, and a hill would start a new flight
      await until(() => { const g = window.__game; return g.view.position.y > g.refuel.trip.unit.flight.position.y - 200; }, 150);
      await press('F2', 'refuel');
      const at = await page.evaluate(() => {
        const g = window.__game, r = g.refuel, u = r.fleet[0], f = u.flight, V = u.frame.position.constructor, M = g.camera.matrix.constructor;
        window.qaCam = [-34, 4, 10, 48];
        r.film = () => {
          const [x, y, z, fov] = window.qaCam, c = Math.cos(f.heading), s = Math.sin(f.heading), o = u.frame.position, e = new V(o.x + x * c - z * s, o.y + y, o.z + x * s + z * c);
          e.y = Math.max(e.y, g.world.getGroundHeight(e.x, e.z) + 1.2);
          g.camera.position.copy(e); g.camera.quaternion.setFromRotationMatrix(new M().lookAt(e, o, new V(0, 1, 0))); g.camera.fov = fov; g.camera.near = 0.3; g.camera.updateProjectionMatrix();
          return true;
        };
        f.release();
        for (let n = 0; n < 60 * 1800 && !(f.phase === 'approach' && f.position.y - f.base.ref.elevation < 200); n++) f.step(1 / 60);
        return [f.base.name, f.phase, Math.round(f.time)];
      });
      console.log('on final', JSON.stringify(at));
      await until(() => window.__game.refuel.fleet[0].flight.model.agl < 12, 120); await photo('flare');
      await until(() => window.__game.refuel.fleet[0].flight.phase === 'landing'); await sleep(900); await photo('touchdown');
      await until(() => window.__game.refuel.fleet[0].flight.phase === 'taxi', 120); await sleep(4000); await photo('taxi');
      await page.evaluate(() => { window.qaCam = [-40, 9, -44, 46]; });
      await until(() => window.__game.refuel.fleet[0].flight.phase === 'parked', 400); await sleep(3000); await photo('parked');
      const s = await now();
      assert.ok(s.fleet === 1 && s.tanker.phase === 'parked'); console.log('parked', JSON.stringify(s.tanker));
    } else {
      await sleep(8000); await cost('joining');
      await until(() => window.__game.refuel.trip?.way.stage === 'pre' || window.__game.view.crashed, 260);
      await photo('astern');
      if (what === 'ram') {
        await page.evaluate(() => { const w = window.__game.refuel.trip.way; w.update = () => {}; w.point.set(0, 0, 2); w.close = 70; w.brake = 60; w.tight = false; });
        await until(() => window.__game.view.crashed, 60);
        const s = await now(); assert.equal(s.why, 'ikmal uçağına çarptı'); await photo('crash');
        await until(() => !window.__game.view.crashed, 20); assert.equal((await now()).fleet, 0);
      } else {
        const before = await now();
        if (what === 'hand') {
          await sleep(6000); await press('F3', 'refuel-pilot');
          assert.equal((await now()).trip.assisted, false);        // (this near, the stick moves the place in the formation)
          await sleep(500); await photo('cues');
          await byHand(150, () => window.__game.refuel.trip?.unit.boom.stage === 'contact' || window.__game.view.crashed);
          await photo('contact'); await byHand(150, () => window.__game.refuel.trip?.full !== false || window.__game.view.crashed);
        } else {
          await until(() => window.__game.refuel.trip?.unit.boom.stage === 'contact', 120); await page.evaluate(() => window.qaCost());
          await sleep(3000); await photo('contact');
          await press('F4', 'refuel-cine'); await sleep(1500);
          const s = await now(); assert.ok(s.film && s.bars && s.view === before.view, 'the film leaves the player\'s camera alone'); await photo('operator');
          if (!phone) for (const n of ['spine', 'wing']) { await page.keyboard.press('c'); await sleep(1500); await photo(n); }
          await (phone ? page.locator('[data-qa="refuel-cine-close"]').tap() : page.keyboard.press('F4')); await sleep(300);
          const back = await now(); assert.ok(!back.film && !back.bars && back.view === before.view);
          await cost('in contact');
        }
        await until(() => window.__game.refuel.trip?.full, 150);
        const full = await now(); assert.ok(full.fuel > full.capacity * 0.99 && full.used && !full.crashed, JSON.stringify(full)); await photo('full');
        console.log('full', JSON.stringify(full.trip));
        if (what === 'hand') await press('F3', 'refuel-pilot');
        await until(() => !window.__game.refuel.trip, 90);
        const over = await now(); assert.ok(over.fleet === 1 && over.assist === start.assist && over.tanker.phase === 'track' && Math.abs(over.tanker.kt - 310) < 3, JSON.stringify(over));
        await sleep(5000); await photo('onward'); await cost('flying on');
      }
    }
  }
  const bad = log.errors.filter((e) => !/Failed to load resource/.test(e));
  assert.deepEqual(bad, []);
  console.log(`refuel ${what} ok: ${ac}, ${sim}/${fdm}, ${map}${phone ? ', phone' : ''}${flag('--webkit') ? ', webkit' : ''}${flag('--night') ? ', night' : ''}`);
} finally { await browser.close(); }
