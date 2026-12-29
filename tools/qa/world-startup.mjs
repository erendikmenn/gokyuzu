// Cold start and repeat visit, including the actual World menu. Keep the
// browser's HTTP cache: routing a request through Playwright disables it.
// QA_REV=... node tools/qa/world-startup.mjs KSFO gate http://localhost:5173/
// One JSON record per visit. All clocks are performance.now() in one page.
// QA_TIMELINE=1 includes the request waterfall. Paths omit the host and query.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const [id='KSFO', mode='gate', base='http://localhost:5173/']=process.argv.slice(2);
assert.match(id,/^[A-Z0-9]{3,8}$/);
const options={gate:/parkta başla/i,city:/Haliç|Körfez|Manhattan|Eyfel|Minato|Dubai|Londra/,final:/son yaklaşma/i};
assert.ok(Object.hasOwn(options,mode));
const url=new URL(base);
url.searchParams.set('telemetry','0');
url.searchParams.set('probe','1');
url.searchParams.set('quality','high');

function observe() {
  performance.setResourceTimingBufferSize(12000);
  const steps=[],tasks=[];
  let zero;
  try {
    const key='gokyuzu.settings';
    localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||'{}'),tutorial:false}));
  } catch { /* no storage on opaque documents */ }
  document.addEventListener('click',event=>{
    if(!event.target.closest('.gkm-fly'))return;
    zero=performance.now();
    steps.push([0,'Fly']);
  },true);
  function sample(){
    if(zero===undefined)return;
    const step=document.querySelector('.gkl-step')?.textContent;
    if(step && step!==steps.at(-1)[1]) steps.push([Math.round(performance.now()-zero),step]);
  }
  const observer=new MutationObserver(sample);
  observer.observe(document,{childList:true,subtree:true,characterData:true});
  if(PerformanceObserver.supportedEntryTypes.includes('longtask'))
    new PerformanceObserver(list=>{
      for(const task of list.getEntries())if(task.startTime>=zero)
        tasks.push([Math.round(task.startTime-zero),Math.round(task.duration)]);
    }).observe({type:'longtask'});
  window.__launchTiming=()=>{
    observer.disconnect();
    const game=window.__game;
    if(!Number.isFinite(zero)||!game?.readyAt)throw Error('Missing in-page flight clock');
    const ready=game.readyAt;
    const records=performance.getEntriesByType('resource')
      .filter(r=>r.responseEnd>0 && r.responseEnd>=zero && r.responseEnd<=ready && r.name.startsWith(location.origin+'/'))
      .map(r=>({path:new URL(r.name).pathname, start:Math.round(r.startTime-zero),
        sent:Math.round(r.requestStart-zero),first:Math.round(r.responseStart-zero),end:Math.round(r.responseEnd-zero),
        bytes:r.transferSize,body:r.encodedBodySize,protocol:r.nextHopProtocol}));
    return {id:game.def.id, map:game.choice.map, spawn:game.spawn?.id, menuMs:Math.round(zero),
      startMs:Math.round(ready-zero),steps,prewarm:game.prewarmInfo||null,records,
      longTasks:tasks.filter(([t])=>t<=ready-zero).sort((a,b)=>b[1]-a[1]).slice(0,12)};
  };
}

function summarize({records,...timing}) {
  const groups=new Map(), paths=new Map();
  let bytes=0;
  for(const r of records){
    const parts=r.path.slice(1).split('/');
    const key=parts.slice(0,parts[0]==='assets'?3:parts[0]==='js'?2:1).join('/');
    const group=groups.get(key)||{key,count:0,bytes:0,cached:0,first:Infinity,last:-Infinity};
    group.first=Math.min(group.first,r.start);
    group.last=Math.max(group.last,r.end);
    group.count++; group.bytes+=r.bytes; bytes+=r.bytes;
    if(r.bytes===0 && r.body>0)group.cached++;
    groups.set(key,group);
    // Count repeat names only. A packed .bin can legitimately have many
    // different range reads, so no conclusion about redundant bytes.
    if(!r.path.endsWith('.bin'))paths.set(r.path,(paths.get(r.path)||0)+1);
  }
  return {...timing,bytes,count:records.length,groups:[...groups.values()].sort((a,b)=>b.bytes-a.bytes),
    ...(process.env.QA_TIMELINE==='1'?{records}:{}),
    repeatPaths:[...paths].filter(([_,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,10),
    largest:records.slice().sort((a,b)=>b.bytes-a.bytes).slice(0,8),
    slowest:records.slice().sort((a,b)=>(b.end-b.start)-(a.end-a.start)).slice(0,8)};
}

const browser=await chromium.launch({headless:true,channel:process.env.QA_CHANNEL||'chrome',
  args:['--mute-audio','--disable-background-networking']});
try {
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  let previous;
  for(const visit of ['cold','repeat']){
    const page=await newSilentPage(context);
    page.setDefaultTimeout(36000);
    const errors=[],statuses={};
    page.on('pageerror',e=>errors.push(e.name));
    page.on('response',r=>{
      if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname]);
      const key=String(r.status());
      statuses[key]=(statuses[key]||0)+1;
    });
    await page.addInitScript(observe);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    const aircraft=page.locator('.gkm-card').filter({hasText:'A350'});
    await aircraft.first().waitFor();
    const rev=await page.evaluate(()=>JSON.parse(document.querySelector('#gk-build')?.textContent||'{}').commit);
    if(process.env.QA_REV)assert.equal(rev,process.env.QA_REV);
    const dismiss=page.getByRole('button',{name:'Tamam',exact:true});
    for(let n=0;n<2 && await dismiss.count();n++)await dismiss.first().click({timeout:2000}).catch(()=>{});
    await aircraft.first().click();
    await page.locator('.gkm-maps button').filter({hasText:'Dünya'}).click();
    const field=page.locator('.gkm-world-input input');
    if(!(await field.inputValue()).startsWith(id+' · ')){
      await field.fill(id);
      await page.locator('.gkm-world-results button').filter({hasText:id}).first().click();
      await page.waitForFunction(code=>document.querySelector('.gkm-world-input input').value.startsWith(code+' · '),id);
    }
    await page.locator('.gkm-spawn').filter({hasText:options[mode]}).first().click();
    await page.waitForTimeout(800);
    const entry=await page.locator('.gkm-sel').first().innerText();
    await page.locator('.gkm-fly').first().click();
    await page.waitForFunction(()=>window.__game?.readyAt>0,null,{timeout:120000});
    await page.waitForTimeout(300);
    const result=summarize(await page.evaluate(()=>window.__launchTiming()));
    console.log(JSON.stringify({visit,airfield:id,mode,rev,entry,platform:process.platform,errors,statuses,...result}));
    assert.deepEqual(errors,[]);
    assert.equal(result.map,'world');
    assert.equal(result.id,'a350');
    if(mode==='gate')assert.equal(result.spawn,'WORLD-GATE-'+id);
    assert.ok(result.startMs>0 && result.count>0);
    const selection=[rev,entry,result.spawn];
    if(previous)assert.deepEqual(selection,previous,'warm sample must use the same build and stand');
    previous=selection;
    await page.close();
  }
  await context.close();
} finally {
  await browser.close();
}
