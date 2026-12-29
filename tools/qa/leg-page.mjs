// Local game smoke. The browser never sends analytics to a backend.
// node tools/qa/leg-page.mjs http://127.0.0.1:5173/
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

export async function auditLeg(browser,base,mode='enabled',prepare) {
  const url=new URL(base);
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
  assert.equal(url.protocol,'http:');
  assert.ok(['enabled','disabled','dnt','gpc'].includes(mode));
  url.search=new URLSearchParams({map:'world',from:'LFPG',to:'EHAM',spawn:'WORLD-GATE-LFPG',
    aircraft:'a350',probe:'1',quality:'high',telemetry:mode==='disabled'?'0':'1'});
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  try {
    const history=[],errors=[];
    if(prepare)await prepare(ctx);
    await ctx.route('**/*',async route=>{
      const r=route.request(), req=new URL(r.url());
      if(req.pathname==='/_e') {
        const q=req.searchParams;
        history.push({type:q.get('t'),method:r.method(),same:req.origin===url.origin,
          // Never retain page identifiers or device details.
          data:q.get('t')==='leg'?Object.fromEntries([...q].filter(([k])=>!['s','m','v','n'].includes(k))):null});
        return route.fulfill({status:204});
      }
      if(req.origin!==url.origin && /^https?:/.test(req.protocol))return route.abort();
      return route.fallback();
    });
    const page=await newSilentPage(ctx);
    page.on('pageerror',e=>errors.push(e.name));
    await page.addInitScript(m=>{
      if(m==='dnt')Object.defineProperty(navigator,'doNotTrack',{value:'1'});
      if(m==='gpc')Object.defineProperty(navigator,'globalPrivacyControl',{value:true});
      localStorage.setItem('gokyuzu.settings',JSON.stringify({tutorial:false,muted:true,radio:'off'}));
    },mode);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__game?.readyAt>0,null,{timeout:120000});
    const info=await page.evaluate(()=>{
      const s=window.__game;
      return [s.def.id,s.choice.map,s.spawn.id,s.navRoute.approach?.rw?.airport,s.groundOps.active?.phase];
    });
    assert.deepEqual(info.slice(0,4),['a350','world','WORLD-GATE-LFPG','EHAM']);
    assert.ok(['rundown','connect'].includes(info[4]));
    await page.waitForFunction(()=>window.__game.groundOps?.active?.phase==='connect');
    await page.locator('.gk-apron [data-op="next"]:visible').first().click();
    await page.waitForFunction(()=>window.__game.groundOps?.active?.phase==='docking');
    await page.waitForTimeout(250);
    const leg=history.filter(e=>e.type==='leg').map(e=>e.data);
    assert.deepEqual(errors,[]);
    const steps=leg.map(e=>e.step||e.st);
    if(mode==='enabled'){
      assert.ok(history.every(e=>e.method==='GET'&&e.same));
      assert.ok(history.some(e=>e.type==='fly'));
      const expected=steps[1]==='rundown'?['start','rundown','connect','docking']:['start','connect','docking'];
      assert.deepEqual(steps,expected);
      for(const entry of leg) {
        const {t,ac,mp,sp,src,dst,st,lv,leg,rate,real,sim,km,step,...other}=entry;
        assert.equal(t,'leg');
        assert.equal(st,step?'service':'start');
        assert.deepEqual([ac,mp,sp,src,dst],info.slice(0,3).concat('LFPG','EHAM'));
        assert.deepEqual([lv,leg,rate],['1','1','1']);
        assert.ok([real,sim,km].every(v=>v!==undefined&&Number(v)>=0));
        assert.deepEqual(Object.keys(other),[]);
      }
    } else assert.equal(history.length,0);
    return {mode,route:'LFPG-EHAM',events:history.length,steps};
  } finally {await ctx.close();}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const browser=await chromium.launch({headless:true,channel:process.env.QA_CHANNEL||'chrome',
    args:['--mute-audio','--disable-background-networking']});
  try {
    for(const mode of ['enabled','disabled','dnt','gpc'])
      console.log(JSON.stringify(await auditLeg(browser,process.argv[2]||'http://127.0.0.1:5173/',mode)));
  } finally {await browser.close();}
}
