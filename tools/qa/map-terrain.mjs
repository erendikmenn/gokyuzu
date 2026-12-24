// Replay a civil HDG ALT through TR terrain. The chart covers the HUD,
// so both indications must still be legible in the chart header.
// node tools/qa/map-terrain.mjs http://127.0.0.1:5316/ [--phone] [--wasm] [--izmir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { tasFromCas } from '../../src/flight/fixedwing-atmosphere.js';
import { newSilentPage } from './silent-page.mjs';

const flags = process.argv.slice(2);
const phone = flags.includes('--phone'), izmir = flags.includes('--izmir');
const url = new URL(flags[0]);
const aircraft = phone ? 'b737' : 'a320neo', fdm = flags.includes('--wasm') ? 'wasm' : 'js';
const city = izmir ? 'IZM' : 'ANK', initialFt = izmir ? 2500 : 5200;
const viewport = phone ? { width:568, height:320 } : { width:1360, height:768 };
const browser = await (phone ? webkit : chromium).launch({ args:[
  '--mute-audio', ...(!phone && process.platform==='darwin' ? ['--enable-gpu','--use-angle=metal'] : []),
] });
const shots = process.env.QA_SHOTS;
try {
  if (shots) mkdirSync(shots, {recursive:true});
  const p = await newSilentPage(browser, {viewport, isMobile:phone, hasTouch:phone, deviceScaleFactor:1});
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const shot = k => shots && p.screenshot({path:join(shots, k+'.png')});
  await p.addInitScript(() => localStorage.setItem('gokyuzu.settings',JSON.stringify({
    tutorial:false, assist:true, assistChosen:true, muted:true, radio:'off', atc:false,
  })));
  url.search = new URLSearchParams({ aircraft, fdm, map:'tr', spawn:'TR-AIR-'+city, sim:'worker', quality:'medium',
    look:'cinema', pr:'1', telemetry:'0', ...(phone?{ touch:'1',device:'phone' }:{}) });
  await p.goto(url.href,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(() => window.__game?.readyAt && !window.__game.standIn &&
    window.__game.view.visual.time>2, null, {timeout:90000});
  const altitude = initialFt * .3048;
  const start = {
    ...(izmir ? { x:-159997, z:297328, heading:218.69*Math.PI/180 } : { x:359649, z:95490, heading:84.24*Math.PI/180 }),
    altitude, speed:tasFromCas(180*.514444, altitude),
  };
  const status = await p.evaluate(async ({start,phone}) => {
    const g=window.__game,f=g.view;
    g.navRoute.clear();
    f.reset(start,g.world,{approach:false,gearDown:true,flapIndex:phone?3:2});
    await new Promise(resolve => g.simHost.afterSync(()=>{ g.input.setThrottle(f.throttle);resolve(); }));
    g.cameraRig.setMode('cockpit');
    g.cameraRig.reset();
    return [g.def.id, g.fdm || 'js', g.simHost.kind, g.audio.muted];
  },{start,phone});
  assert.deepEqual(status,[aircraft,fdm,'worker',true]);
  await p.keyboard.press('o');
  await p.waitForFunction(() => window.__game.view.autopilot.on);
  if (izmir) {
    // The replay starts with the gear down near a runway. Cancel the
    // automatic runway search as the pilot did on the recorded flight.
    await p.waitForFunction(() => window.__game.view.autopilot.mode.endsWith(' APP'),null,{timeout:3000});
    await p.keyboard.down('ArrowRight');
    try {
      await p.waitForFunction(() => window.__game.view.autopilot.mode === 'HDG ALT',null,{timeout:3000});
    } finally { await p.keyboard.up('ArrowRight'); }
  }
  await p.waitForFunction(() => window.__game.view.autopilot.mode === 'HDG ALT', null, {timeout:12000}).catch(async e=>{
    await shot('failure');
    console.log(await p.evaluate(() => {
      const {view:f,paused}=window.__game;
      return {paused,mode:f.autopilot.mode,ap:f.autopilot.on,ft:f.altitude/.3048,goal:f.autopilot.altitude/.3048,
        gs:f.groundSpeed,heading:f.heading,gear:f.gear,flaps:f.flapsIndex,crashed:f.crashed,agl:f.agl,sim:f.visual.time};
    }));
    throw e;
  });
  await p.keyboard.press('j');
  for (const [name,label] of [['advisory','ÖNDE ARAZİ'],['warning','PULL UP']]) {
    await p.waitForFunction(text => {
      const cue = document.querySelector('.gkn-wn');
      return window.__game.view.crashed || (cue?.textContent === text && cue.getBoundingClientRect().width > 0);
    },label,{timeout:80000});
    const info = await p.evaluate(() => {
      const g=window.__game,f=g.view;
      const cue=document.querySelector('.gkn-wn'),b=cue.getBoundingClientRect();
      const head=document.querySelector('.gkn-head').getBoundingClientRect();
      const tip=document.querySelector('.gkh-toast.show'), rect=tip?.getBoundingClientRect();
      const overlap=rect && rect.width>0 && rect.height>0 && getComputedStyle(tip).visibility!=='hidden' &&
        Number(getComputedStyle(tip).opacity)>.1 && rect.left<b.right && rect.right>b.left && rect.top<b.bottom && rect.bottom>b.top;
      return {label:cue.textContent, visible:!overlap && b.width>0 && b.left>=head.left && b.right<=head.right && b.bottom<=head.bottom &&
        cue.scrollWidth<=cue.clientWidth+1 && cue.scrollHeight<=cue.clientHeight+1,
        time:f.visual.time, crashed:f.crashed, mode:f.autopilot.mode, target:f.autopilot.altitude/.3048,
        cue:!!document.querySelector('.gkh-terrain.on'), red:!!f.warnings.pullUp};
    });
    await shot(name);
    console.log(aircraft,fdm,city,name,JSON.stringify(info));
    assert.ok(info.visible && !info.crashed && info.label===label && info.mode==='HDG ALT');
    assert.ok(Math.abs(info.target-initialFt)<1);
    assert.equal(info.cue,name==='advisory');
    assert.equal(info.red,name==='warning');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS early terrain advisory and red warning on the open chart');
} finally { await browser.close(); }
