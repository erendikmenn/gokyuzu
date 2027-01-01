#!/usr/bin/env node
// Offline dogfight, from briefing to replay. The player controls are exercised
// through the browser. Fixtures for the end of a round use low hull strength or empty magazines.
// node tools/qa/duel.mjs http://127.0.0.1:5173/ [--webkit] [--shots <dir>]
import { newSilentPage } from './silent-page.mjs';
import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const args=process.argv.slice(2), base=new URL(args[0]||'http://127.0.0.1:5173/');
const useWebkit=args.includes('--webkit'),shots=args.includes('--shots')?args[args.indexOf('--shots')+1]:null;
if(shots) mkdirSync(shots,{recursive:true});
const browser=useWebkit?await webkit.launch():await chromium.launch({args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});
const errors=[];
const pages=async (touch,width,height)=>{
  const page=await newSilentPage(browser, {viewport:{width,height},hasTouch:touch,isMobile:touch});
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname);});
  page.on('dialog',d=>d.accept());
  return page;
};
const snap=(p,name)=>shots?p.screenshot({path:join(shots,name+'.png')}):undefined;
async function open(page,query){
  const url=new URL(base);
  url.search='map=ist&lang=tr&telemetry=0&quality=low&'+query;
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
}
function collisions() {
  const visible=e=>e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';
  const controls=Array.from(document.querySelectorAll('.gd-gun,.gd-flare,.gd-fire,.gd-score,.gd-threat,.gd-edge b,.gd-edge span,.gkx-btn,.gkx-stick,.gkx-stick em')).filter(visible);
  const issues=[];
  for(const el of controls.filter(e=>e.closest('.gd'))){
    const box=el.getBoundingClientRect();
    if(box.left<0 || box.top<0 || box.bottom>innerHeight || box.right>innerWidth)issues.push(el.className+' offscreen');
    if(el.tagName==='BUTTON') {
      if(Math.min(box.width,box.height)<40) issues.push(el.className+' too small');
      if(!el.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)))issues.push(el.className+' covered');
    }
    for(const other of controls) {
      if(el===other)continue;
      const b=other.getBoundingClientRect();
      if(Math.min(box.bottom,b.bottom)-Math.max(box.top,b.top)>1 && Math.min(box.right,b.right)-Math.max(box.left,b.left)>1) {
        const name=e=>e.className||e.parentElement.className+' '+e.tagName;
        issues.push(name(el)+' overlaps '+name(other)+' '+other.textContent);
      }
    }
  }
  return issues;
}
async function exercise() {
  const p=await pages(true,844,390);
  const run=()=>p.waitForFunction(()=>window.__game?.duel?.phase==='run');
  const current=()=>p.evaluate(()=>window.__game.duel.status());
  await open(p,'device=phone&touch=1&mode=dogfight&aircraft=kaan&round=369&difficulty=easy');
  await p.locator('.gd-play').waitFor({timeout:120000});
  await p.waitForFunction(()=>window.__game?.readyAt);
  await p.waitForTimeout(550);
  await snap(p,'brief');
  assert.equal((await current()).seed,369);
  await p.locator('.gd-play').tap();
  await run();
  assert.ok(await p.evaluate(()=>!!__game.scene.getObjectByName('duel-f16')));
  assert.equal(await p.locator('.gd-radar,.gd-gate,.gd-status').count(),0);
  await p.waitForFunction(()=>window.__game.duel.status().locked,null,{timeout:6000});
  await snap(p,'lock');
  await p.locator('.gd-fire').tap();
  await p.waitForFunction(()=>window.__game.duel.match.you.shot?.age>.3);
  await snap(p,'launch');
  await p.waitForFunction(()=>window.__game.duel.match.enemy.hp===55,null,{timeout:8000});
  assert.equal(await p.locator('.gd-them').textContent(),'55%');
  await snap(p,'hit');
  const layout=[];
  // Sample the first pass with the range label visible, including its rear aspect.
  await p.waitForFunction(()=>!document.querySelector('.gd-edge').hidden && document.querySelector('.gd-edge span').textContent.includes('Arkada'));
  for(const [width,height] of [[568,320],[640,360],[667,375],[844,390],[932,430],[1024,768]]){
    await p.setViewportSize({width,height});
    await p.waitForTimeout(320);
    await snap(p,'phone-'+width);
    const issues=await p.evaluate(collisions);
    const clearance=await p.evaluate(()=>{
      const range=document.querySelector('.gd-edge span').getBoundingClientRect();
      return range.height ? document.querySelector('.gkx-stick').getBoundingClientRect().top-range.bottom : null;
    });
    if(clearance===null)issues.push('range label missing');
    else if(clearance<3)issues.push('range label too close to stick: '+clearance);
    if(issues.length)layout.push({width,issues});
  }
  await p.locator('.gd-flare').tap();
  assert.equal((await current()).flares,5);
  await p.evaluate(()=>{window.__game.duel.match.elapsed=149.98;});
  await p.waitForFunction(()=>window.__game.duel.match.elapsed>150.1);
  assert.equal((await current()).phase,'run');
  await p.evaluate(()=>{
    const {you,enemy}=window.__game.duel.match;
    you.missiles=enemy.missiles=you.rounds=enemy.rounds=0;
  });
  await p.waitForFunction(()=>window.__game.duel.phase==='result');
  assert.equal(await p.locator('#gd-title').textContent(),'Berabere');
  await p.locator('.gd-play').tap();
  await run();
  assert.equal((await current()).seed,369);
  assert.equal((await current()).score,0);
  assert.equal((await current()).rounds,480);
  await p.evaluate(()=>{window.__game.duel.match.enemy.hp=45;});
  await p.waitForFunction(()=>window.__game.duel.status().locked);
  await p.locator('.gd-gun').tap();
  await p.waitForFunction(()=>window.__game.duel.match.you.spent>0);
  await p.locator('.gd-fire').tap();
  await p.waitForFunction(()=>['impact','result'].includes(window.__game.duel.phase));
  await snap(p,'impact');
  await p.waitForFunction(()=>window.__game.duel.phase==='result');
  await snap(p,'result');
  assert.equal(await p.locator('#gd-title').textContent(),'Düelloyu kazandın');
  await p.locator('.gd-new').tap();
  await run();
  assert.notEqual((await current()).seed,369);
  await p.setViewportSize({width:568,height:320});
  await p.waitForFunction(()=>window.__game.duel.match.enemy.lock===1,null,{timeout:80000});
  await snap(p,'phone-threat');
  const issues=await p.evaluate(collisions);
  if(issues.length)layout.push({width:568,issues});
  await p.close();
  const d=await pages(false,1280,720);
  await open(d,'mode=dogfight&aircraft=f35&difficulty=hard&ammo=unlimited');
  await d.locator('.gd-play').waitFor({timeout:120000});
  await d.waitForTimeout(600);
  await d.locator('.gd-play').focus();
  for(const expected of ['gd-exit','gd-play']){
    await d.keyboard.press('Tab');
    assert.equal(await d.evaluate(()=>document.activeElement.className),expected);
  }
  await d.keyboard.press('Enter');
  await d.waitForFunction(()=>window.__game.duel.phase==='run');
  await d.keyboard.down('1');
  await d.waitForFunction(()=>window.__game.duel.match.you.spent>=9);
  await snap(d,'gun');
  await d.keyboard.press('p');
  await d.keyboard.up('1');
  await d.waitForTimeout(350);
  const t=await d.evaluate(()=>window.__game.duel.match.elapsed);
  const spent=await d.evaluate(()=>window.__game.duel.match.you.spent);
  await d.waitForTimeout(320);
  assert.equal(await d.evaluate(()=>window.__game.duel.match.elapsed),t);
  await d.keyboard.press('p');
  await d.waitForTimeout(500);
  assert.ok(await d.evaluate(t=>window.__game.duel.match.elapsed>t,t));
  assert.equal(await d.evaluate(()=>window.__game.duel.match.you.spent),spent);
  assert.ok(await d.evaluate(()=>{const {you,enemy}=window.__game.duel.match;return you.unlimited&&enemy.unlimited&&you.rounds===480;}));
  // Let the rival make a real pass. No edits to the aircraft or enemy AI.
  await d.keyboard.press('Space');
  assert.equal(await d.evaluate(()=>window.__game.duel.match.you.fired),0);
  await d.waitForFunction(()=>window.__game.duel.match.enemy.lock===1 && !window.__game.duel.match.enemy.shot,null,{timeout:65000});
  await snap(d,'threat');
  await d.waitForFunction(()=>!!window.__game.duel.match.enemy.shot);
  await snap(d,'missile');
  await d.keyboard.press('Enter');
  await d.waitForFunction(()=>window.__game.duel.match.you.saves===1);
  await d.waitForTimeout(400);
  await snap(d,'decoy');
  await d.waitForFunction(()=>!window.__game.duel.match.enemy.shot);
  assert.equal(await d.evaluate(()=>window.__game.duel.match.enemy.hits),0);
  assert.ok(await d.evaluate(()=>{const {you,enemy}=window.__game.duel.match;return you.flares===6&&enemy.missiles===4;}));
  await d.close();
  assert.deepEqual(layout,[]);
  assert.deepEqual(errors,[]);
}
try {
  await exercise();
  console.log('PASS offline replay, new round, radar, launch, flare, focus loop, pause and six touch sizes');
} finally {await browser.close();}
