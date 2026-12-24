// node tools/qa/airliner-altitude.mjs <loopback-url> [a320neo|b737] [--touch] [--wasm] [--webkit]
// Define a single long test leg. After that, only the visible controls may
// change the target. Do not reposition the plane, skip time or write a snapshot.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const argv = process.argv.slice(2);
const url = new URL(argv[0]);
const aircraft = argv[1] || 'a320neo', touch = argv.includes('--touch');
const fdm = argv.includes('--wasm') ? 'wasm' : 'js';
assert.ok(['a320neo', 'b737'].includes(aircraft));
const out = process.env.QA_SHOTS;
if (out) mkdirSync(out, { recursive:true });
const viewport = touch ? { width:844, height:390 } : { width:1440, height:860 };
const browser = argv.includes('--webkit') ? await webkit.launch() : await chromium.launch({
  args: ['--mute-audio', '--enable-gpu', ...(process.platform==='darwin' ? ['--use-angle=metal'] : [])],
});
const page = await newSilentPage(browser,{ viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1 });
const photo = id => out && page.screenshot({path:join(out, id+'.png')});
const errs = [];
page.on('pageerror', e => errs.push(e.message));
page.on('response', r => { if (r.status() >= 400) errs.push(r.status()+' '+new URL(r.url()).pathname); });
const press = b => touch ? b.tap() : b.click();
const FT = .3048;
async function select(ft) {
  await page.keyboard.press('j');
  const step = page.locator('.gkn-list .gkn-wp.act .gkn-wc .gkn-step').first();
  await step.waitFor({state:'visible', timeout:12000});
  const current = await page.evaluate(() => window.__game.navRoute.waypoints[0].alt);
  const count = Math.round((ft-current/FT)/500);
  const button = step.locator(count>0 ? 'button[title="Artır"]' : 'button[title="Azalt"]');
  assert.ok(count !== 0);
  for(let n=0; n<Math.abs(count); n++) await press(button);
  assert.equal(Number((await step.locator('b').innerText()).replace(/\D/g,'')),ft);
  await page.waitForFunction(ft => {
    const target = document.querySelector('.gkn-target-alt');
    return target && Number(target.textContent.replace(/\D/g,'')) === ft;
  }, ft, {timeout:6000});
  const live = await page.locator('.gkn-live').evaluate(el => ({
    fits: el.scrollWidth <= el.clientWidth + 1 && [...el.children].every(c => c.scrollWidth <= c.clientWidth + 1),
    speeds: [el.children[2].textContent,el.children[5].textContent],
  }));
  assert.ok(live.fits && live.speeds.every(s => /^\d+ kt$/.test(s)),JSON.stringify(live));
  await photo('select-'+ft);
  await page.keyboard.press('j');
  await page.waitForFunction(() => !window.__game.navMap.isOpen);
}
const read = () => page.evaluate(() => {
  const g=window.__game, f=g.view, a=f.autopilot;
  return { t:f.visual.time, ft:f.altitude/.3048, selected:a.altitude/.3048, rate:f.velocity.y*60/.3048,
    active:a.on && a.lnav, mode:a.mode, crashed:f.crashed, ground:f.onGround,
    flaps:f.flapsIndex, brake:f.brakes, drag:f.speedbrake };
});
async function settle(ft) {
  await page.waitForFunction(ft => {
    const f=window.__game.view, a=f.autopilot;
    return f.crashed || (a.on && a.lnav && Math.abs(a.altitude/.3048-ft)<.25);
  }, ft, { timeout:12000 });
  const a=await read();
  console.log('start',ft,JSON.stringify(a));
  let held=0, run=0, worst=0, last=a.t, maxDrag=0;
  for (let n=0;n<1600;n++) {
    await page.waitForTimeout(300);
    const r=await read();
    assert.ok(r.active && !r.crashed && !r.ground, JSON.stringify(r));
    assert.ok(Math.abs(r.selected-ft)<.25 && r.brake===0, JSON.stringify(r));
    const error=Math.abs(r.ft-ft);
    maxDrag=Math.max(maxDrag,r.drag);
    if (error<10 && r.mode==='NAV ALT' && Math.abs(r.rate)<60) {
      held+=r.t-last;
      worst=Math.max(worst,error);
    } else { held=0; worst=0; }
    last=r.t; run=last-a.t;
    if (held>=30) {
      console.log('held',ft,JSON.stringify({run,held,worst,maxDrag,final:r.ft}));
      await photo('held-'+ft);
      return;
    }
    if (run>360) break;
  }
  assert.fail('did not capture and hold '+ft+' ft for 30 seconds');
}

try {
  await page.addInitScript(() => localStorage.setItem('gokyuzu.settings',
    JSON.stringify({ tutorial:false, assist:true, assistChosen: true, muted:true, radio:'off' })));
  url.search=new URLSearchParams({ aircraft,map:'tr',spawn:'TR-AIR-IST',quality:touch?'medium':'high',
    sim:'worker',fdm,look:'cinema',telemetry:'0',pr:'1',...(touch?{touch:'1',device:'phone'}:{}) });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__game?.readyAt && !window.__game.standIn &&
    window.__game.view.visual.time>2, null, {timeout:90000});
  const flags=await page.evaluate(() => {
    const g=window.__game, f=g.view;
    const theta=Math.atan2(f.velocity.x,-f.velocity.z);
    g.navRoute.add(f.position.x+Math.sin(theta)*122000, f.position.z-Math.cos(theta)*122000, { alt:3500*.3048 });
    return [g.simHost.kind,g.fdm || 'js',g.audio.muted,g.def.id];
  });
  assert.deepEqual(flags,['worker',fdm,true,aircraft]);
  if(touch) await press(page.locator('.gkx-btn[data-id="ap"]'));
  else await page.keyboard.press('o');
  await page.waitForFunction(() => window.__game.view.autopilot.lnav);
  for (const ft of [4000,2500,5000]) {
    await select(ft);
    await settle(ft);
  }
  assert.deepEqual(errs,[]);
  console.log('PASS',aircraft,fdm,touch?'touch':'desktop','edited and held all three targets');
} catch(e) {
  await photo('failure');
  console.log(await read().catch(()=>null),errs);
  throw e;
} finally { await browser.close(); }
