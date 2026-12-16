#!/usr/bin/env node
// node tools/qa/refuel.mjs http://127.0.0.1:8000/ [--aircraft kaan] [--phone]
//   [--webkit] [--sim worker|thread] [--fdm js|wasm] [--unlimited] [--shots dir]
//   [--ground] [--night] [--cockpit] [--city ANK|IZM|IST] [--route] [--dismiss]
//   For unattended full transfers use IST or ANK. The IZM scenic flight
//   leads into high ground without player input. Use --route to test its chart.
//   [--receipt normal|denied|stale]  Simulate a rejected command or delayed reply.
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, webkit } from 'playwright';

const opts = process.argv.slice(2);
const flag = key => opts.includes('--' + key);
const arg = (key, alt) => flag(key) ? opts[opts.indexOf('--' + key) + 1] : alt;
const ac = arg('aircraft', 'kaan'), sim = arg('sim', 'worker'), fdm = arg('fdm', 'js');
const phone = flag('phone'), ground = flag('ground'), unlimited = flag('unlimited'), shots = arg('shots');
const route = flag('route'), city = arg('city', 'ANK'), wk = flag('webkit');
const receipt = arg('receipt','normal');
assert.ok(['normal','denied','stale'].includes(receipt));
if (receipt !== 'normal') assert.ok(!route && !unlimited && !ground);
const passenger = ['a320neo','b737','uh60'].includes(ac);
const base = new URL(opts[0] && !opts[0].startsWith('-') ? opts[0] : 'http://127.0.0.1:8000/');
assert.ok(['ANK','IZM','IST'].includes(city));
assert.ok(['worker','thread'].includes(sim) && ['js','wasm'].includes(fdm));
assert.ok(!(route && (ground || passenger)));
if (shots) fs.mkdirSync(shots, {recursive:true});
const browser = await (wk ? webkit.launch() : chromium.launch({args:
  process.platform === 'darwin' ? ['--mute-audio', '--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist'] : []}));
const viewport = phone ? {width:568,height:320} : {width:1440,height:810};
const page = await newSilentPage(browser, {viewport, hasTouch:phone, isMobile:phone, deviceScaleFactor:1});
const errors = [], loaded = [];
page.setDefaultTimeout(45000);
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,200)); });
page.on('response', res => {
  if (res.status() >= 400) errors.push([res.status(),new URL(res.url()).pathname]);
});
const art = /\/gok01(?:_lod)?\.glb(?:\?.*)?$/;
let unblock;
const pending = new Promise(r => { unblock=r; });
await page.route(art, async handler => {
  loaded.push(new URL(handler.request().url()).pathname.split('/').pop());
  if (loaded.length === 1) await pending;
  await handler.continue();
});
const button = page.locator('[data-qa=refuel]');
const toggle = () => phone ? button.tap() : page.keyboard.press('F2');
const photo = name => shots && page.screenshot({path:path.join(shots,name+'.jpg'),quality:94});
const ready = async () => {
  await page.waitForFunction(() => {
    const g=window.__game;
    return g?.readyAt && !g.standIn && !g.simHost.resetting && g.view.visual.time > 1;
  },null,{timeout:120000});
};
const snapshot = () => page.evaluate(() => {
  const g=window.__game, a=g.refuel, s=a?.meeting;
  return {time:g.view.visual.time, resets:g.view.resets, ground:g.view.onGround, crashed:g.view.crashed,
    ac:g.def.id, sim:g.simHost.kind, fdm:g.fdm || 'js', active:!!a?.active, enabled:!!a,
    used:g.refuelUsed, practice:!!a?.practice, overlay:!!window.qaOverlay,
    visible:!!g.scene.getObjectByName('gok01-activity'), fuel:g.view.fuel, capacity:g.def.spec.mass.fuelCapacity,
    requests:window.qaCount, elapsed:s?.elapsed, progress:s?.progress, distance:s?.distance,
    range:s?.range, held:s?.held, link:s?.link, captured:s?.captured,
    onward:a?.traffic && {...a.traffic.tank}, onwardArt:!!g.scene.getObjectByName('gok01-onward'),
    cable:g.scene.getObjectByName('gok01-service-line')?.visible,
    route:s?.routed, calls:window.qaMapCalls, state:s?.status, paused:g.paused};
});
const reset = async () => {
  const n = (await snapshot()).resets;
  await page.keyboard.press('r');
  await page.waitForFunction(n => window.__game.view.resets > n && !window.__game.simHost.resetting, n);
  await ready();
  const after = await snapshot();
  assert.ok(!after.used && !after.active && !after.practice && !after.overlay && !after.visible);
};
try {
  await page.addInitScript(() => localStorage.setItem('gokyuzu.settings',
    JSON.stringify({assist:true, tutorial:false, muted:true, radio:'off'})));
  const url = new URL(base);
  url.search=new URLSearchParams({aircraft:ac, map:'tr', spawn:ground ? 'TR-LTAC-03R' : 'TR-AIR-'+city,
    quality:phone?'medium':'high',telemetry:'0',pr:'1',sim,fdm,night:flag('night')?'1':'0',
    ...(phone?{device:'phone',touch:'1'}:{}), ...(unlimited?{fuel:'unlimited'}:{}),
    ...(flag('cockpit')?{view:'cockpit'}:{}), ...(route?{to:city==='IST'?'ANK':'IST'}:{})});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await ready();
  if (!passenger) await page.waitForFunction(() => !!window.__game.refuel);
  // Observe actual commands and map draws. Never step or reposition a plane.
  await page.evaluate(receipt => {
    const g=window.__game, view=g.view, send=view.command, set=g.navMap.setRefuelOverlay;
    window.qaCount=0; window.qaMapCalls=0; window.qaOverlay=false;
    view.command=function(...a) {
      if (a[0]==='refill') {
        window.qaCount++;
        if (receipt==='denied') return false;
        if (receipt==='stale') {
          const sync=g.simHost.afterSync;
          g.simHost.afterSync=fn=>{ window.qaLate=fn; g.simHost.afterSync=sync; };
        }
      }
      return send.apply(this,a);
    };
    g.navMap.setRefuelOverlay=function(fn) {
      window.qaOverlay=!!fn;
      return set.call(this,!fn ? null : (...args) => {
        if (args[3]) window.qaMapCalls++;
        return fn(...args);
      });
    };
  },receipt);
  const start = await snapshot();
  assert.deepEqual([start.ac,start.sim,start.fdm,start.ground],[ac,sim,fdm,ground]);
  assert.deepEqual(loaded,[]);
  if (passenger || ground) {
    assert.equal(start.enabled,!passenger);
    assert.equal(await button.isVisible(),false);
    await page.keyboard.press('F2');
    await page.waitForTimeout(500);
    assert.equal((await snapshot()).active,false);
    assert.deepEqual(loaded,[]);
  } else {
    await button.waitFor({state:'visible'});
    await photo('idle');
    // Cancel the very first request with its GLB response still in flight.
    const lod = page.waitForRequest(art);
    await toggle(); await lod;
    assert.ok((await snapshot()).active);
    await toggle();
    assert.equal((await snapshot()).active,false);
    const decoded = page.waitForResponse(art);
    unblock();
    // Wait for the actual response with a bounded timeout. Intercepted
    // requests can outlive a cancellation in the loader.
    const response = await decoded;
    let timer;
    try {
      await Promise.race([response.finished(), new Promise((_,reject) => {
        timer=setTimeout(()=>reject(new Error('Tanker response stalled')),45000);
      })]);
    } finally { clearTimeout(timer); }
    await page.waitForTimeout(400);
    assert.equal((await snapshot()).visible,false);
    assert.equal((await snapshot()).active,false);
    assert.equal((await snapshot()).requests,0);
    await toggle();
    await page.waitForFunction(() => window.__game.refuel.meeting?.elapsed > .2);
    assert.equal((await snapshot()).route,route);
    if (!route) {
      await reset();
      await toggle();
      await page.waitForFunction(() => window.__game.refuel.meeting?.elapsed > .3);
    }
    const initial = await snapshot();
    assert.ok(initial.visible && initial.overlay && initial.practice);
    assert.ok(initial.range > 5000 && initial.range < 10000);
    console.log('initial',JSON.stringify(initial));
    if (!phone) {
      const status = page.locator('.gkh-chip.show');
      assert.match(await status.innerText(), /GÖK-01/);
      const chip = await status.boundingBox(), land = await page.locator('.gka-btn').boundingBox();
      assert.ok(chip && chip.x >= 0 && chip.x + chip.width <= viewport.width &&
        chip.y + chip.height <= viewport.height && (!land || chip.y > land.y + land.height));
    }
    await photo('start');
    await page.keyboard.press('p');
    await page.waitForFunction(() => window.__game.paused);
    await page.waitForTimeout(240);
    const paused = await snapshot();
    await page.waitForTimeout(650);
    assert.equal((await snapshot()).elapsed,paused.elapsed);
    await page.keyboard.press('p');
    await page.waitForFunction(() => !window.__game.paused);
    const drawsBeforeOpen = (await snapshot()).calls;
    await page.keyboard.press('j');
    // The map can draw before the pause screen finishes fading out.
    // Require a fresh tanker draw and a visible chart for the screenshot.
    await page.waitForFunction(before => {
      const chart = document.querySelector('.gkn.open');
      const pause = document.querySelector('.gkh-pause');
      return window.__game.navMap.isOpen && window.qaMapCalls > before &&
        chart && getComputedStyle(chart).opacity === '1' &&
        (!pause || getComputedStyle(pause).visibility === 'hidden');
    }, drawsBeforeOpen);
    await photo('chart');
    await page.keyboard.press('j');
    await page.waitForFunction(() => !window.__game.navMap.isOpen);
    if (route) {
      await toggle();
      const off=await snapshot();
      assert.ok(!off.active && !off.visible && !off.overlay && !off.practice && !off.used);
      assert.equal(off.requests,0);
    } else {
      await page.waitForFunction(() => {
        const a=window.__game.refuel;
        return a.meeting?.distance < 460 || !a.active;
      },null,{timeout:260000});
      assert.ok((await snapshot()).active,'tanker remained reachable');
      await photo('approach');
      const approach = await snapshot();
      assert.ok(!approach.used && !approach.requests);
      await page.waitForFunction(() => window.__game.refuel.meeting?.link > 0 || !window.__game.refuel.active,null,{timeout:45000});
      const latch = await snapshot();
      assert.ok(latch.active && latch.cable, 'a visible connector reaches the game avatar');
      let linked;
      if (receipt==='normal') {
        await page.waitForFunction(() => window.__game.refuel.meeting?.captured);
        linked = await snapshot();
        console.log('linked',JSON.stringify(linked));
        await photo('link');
      }
      if (receipt==='denied') {
        await page.waitForFunction(() => window.qaCount>0 && !window.__game.refuel.active);
        const off=await snapshot();
        assert.ok(!off.visible && !off.used && !off.practice && off.fuel <= approach.fuel);
        assert.equal(off.requests,1);
      } else if (receipt==='stale') {
        await page.waitForFunction(() => !!window.qaLate);
        assert.doesNotMatch(await button.innerText(), /DOLU|TAMAM|doldu/);
        await reset();
        await page.evaluate(() => window.qaLate());
        const off=await snapshot();
        assert.ok(!off.used && !off.practice && !off.active);
        assert.equal(off.requests,1);
      } else {
        await page.waitForFunction(() => window.__game.refuel.meeting?.progress > .25 || !window.__game.refuel.active,
          null,{timeout:68000});
        const hold=await snapshot();
        console.log('mid',JSON.stringify(hold));
        assert.ok(hold.captured && hold.cable && hold.progress<.5 && hold.link===1);
        assert.equal(hold.used,!unlimited);
        if (unlimited) assert.equal(hold.requests,0);
        else {
          assert.ok(hold.requests>=20 && hold.requests<=25);
          const expected = linked.fuel + (hold.capacity-linked.fuel)*hold.progress;
          assert.ok(hold.fuel>linked.fuel && hold.fuel<hold.capacity);
          assert.ok(Math.abs(hold.fuel-expected)<3, 'progress follows the live fuel gauge');
        }
        await photo('hold');
        await page.waitForFunction(() => window.__game.refuel.meeting?.status === 'complete' || !window.__game.refuel.active,null,{timeout:145000});
        if (!unlimited) await page.waitForFunction(() => window.__game.view.fuel >= window.__game.def.spec.mass.fuelCapacity*.995);
        const done = await snapshot();
        console.log('complete',JSON.stringify(done));
        await photo('complete');
        assert.ok(unlimited ? done.requests===0 : done.requests>=85 && done.requests<=90);
        assert.equal(done.used,!unlimited);
        assert.ok(!done.crashed && done.progress === 1 && done.held===90 && done.fuel >= done.capacity*.995);
        assert.ok(done.elapsed-hold.elapsed > 64 && done.elapsed-hold.elapsed < 70);
        if (flag('dismiss')) {
          await toggle();
          await button.waitFor({state:'hidden'});
          const winding = await snapshot();
          assert.ok(winding.visible && winding.overlay && winding.cable);
        }
        await page.waitForFunction(() => !window.__game.refuel.active);
        const end = await snapshot();
        assert.ok(!end.visible && end.overlay && end.onward && end.onwardArt && !end.crashed && !end.cable);
        assert.equal(end.requests,done.requests);
        assert.equal(end.practice,!unlimited);
        await page.waitForTimeout(2300);
        const later=await snapshot();
        assert.ok(later.onwardArt && later.onward &&
          Math.hypot(later.onward.x-end.onward.x,later.onward.z-end.onward.z)>80);
        await photo('onward');
        console.log('transfer',JSON.stringify({elapsed:done.elapsed,before:approach.fuel,after:done.fuel,commands:end.requests}));
      }
      assert.deepEqual(loaded,['gok01_lod.glb','gok01.glb']);
      await reset();
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',ac,sim,fdm,wk?'WebKit':'Chromium',phone?'touch':'keyboard',
    passenger?'excluded':ground?'ground':route?'route':unlimited?'practice':'refill',receipt,loaded);
} catch (error) {
  await photo('failure');
  console.error(await snapshot().catch(()=>null),loaded,errors);
  throw error;
} finally { unblock(); await browser.close(); }
