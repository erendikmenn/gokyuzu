// Run alongside the local WorldCover server, with the experimental preview served at the root.
// No seek during the measurement. Count crossings of the finest desired cell even if a tile is late.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const root = 'http://127.0.0.1:5860/';
for (const profile of ['high','low']) {
  const browser = await chromium.launch({channel:'chrome',headless:true,args:[
    '--mute-audio','--disable-background-networking','--disable-extensions',
    '--force_'+profile+'_performance_gpu']});
  try {
    const page = await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message.slice(0,145)));
    page.on('console', m=>{if(m.type()==='error') errors.push(m.text().slice(0,145));});
    await page.addInitScript(()=>{
      window.tx=[];window.long=[];
      for(const f of ['texSubImage2D','texSubImage3D','texImage2D']){
        const orig=WebGL2RenderingContext.prototype[f];
        WebGL2RenderingContext.prototype[f]=function(...args){
          const a=performance.now(),r=orig.apply(this,args);
          const w=args.at(-1)?.width||args[5];
          if(w>=512||args[4]>=512)window.tx.push([Math.round(a),f,w,+(performance.now()-a).toFixed(1)]);
          return r;
        };
      }
      new PerformanceObserver(q=>{for(const e of q.getEntries())window.long.push([e.startTime,e.duration]);}).observe({entryTypes:['longtask']});
    });
    await page.goto(root+'?probe=1&view=terrain&route=lagoon');
    await page.waitForSelector('canvas[data-stats]');
    await page.addStyleTag({content:'section canvas[data-stats]{width:1920px!important;height:1080px!important}'});
    await page.evaluate(()=>dispatchEvent(new Event('resize')));
    const adapter = await page.evaluate(()=>{
      const c=document.querySelector('canvas[data-stats]'),gl=c.getContext('webgl2');
      return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),c.width,c.height];
    });
    console.log(JSON.stringify({profile,adapter}));
    for(const [route,rate,ms] of [['lagoon',1,13500],['lagoon',2,9100],['lagoon',4,16500],['lagoon',8,6700],['lagoon',16,4450],['LTFM-KJFK',16,21000]]) {
      await page.selectOption('#route',route);
      await page.selectOption('#rate',String(rate));
      assert.equal(await page.inputValue('#rate'),String(rate));
      await page.click('#restart');
      const result = await page.evaluate(async ms=>{
        const c=document.querySelector('canvas[data-stats]'), stats=()=>JSON.parse(c.dataset.stats);
        const frames=[], boundary=[], samples=[], hitches=[];
        const start=await new Promise(requestAnimationFrame);
        let prev=start, before=stats(), active=0, low=0, degraded=0, ready=0;
        while(prev-start < ms) {
          const t=await new Promise(requestAnimationFrame);
          frames.push(t-prev);if (t-prev>32) hitches.push([Math.round(t-start),Math.round(t-prev)]);
          const s=stats();
          if(s.center!==before.center && (s.center.split('/')[0]===before.center.split('/')[0])) {
            samples.push({at:Math.round(t-start),cell:s.center,centerMiss:s.misses>before.misses,loaded:s.loaded,dem:s.dem,neighbours:s.neighbours}); active=30;
            boundary.push(...frames.slice(-32,-1));
          }
          if(active>0){boundary.push(t-prev);active--;}
          if(!s.loaded)low++;
          if(!s.dem || !s.loaded || (s.neighbours||0)<2) degraded++;
          if(s.loaded && s.dem) ready++;
          before=s;prev=t;
        }
        const summary=a=>{
          if(!a.length)return null;
          a.sort((a,b)=>a-b);
          return {n:a.length,fps:+(a.length*1000/a.reduce((t,n)=>t+n,0)).toFixed(1),
            p95:+a[Math.floor(a.length*.95)].toFixed(1),p99:+a[Math.floor(a.length*.99)].toFixed(1),max:+a.at(-1).toFixed(1),
            over50:a.filter(t=>t>50).length};
        };
        return {centerMisses:samples.filter(x=>x.centerMiss).length,hitches, long:window.long.filter(x=>x[0]>start),maxUploadMs:Math.max(0,...window.tx.filter(x=>x[0]>start).map(x=>x[3])),all:summary(frames),boundary:summary(boundary),samples,ready,degraded,coarserPct:+(low*100/frames.length).toFixed(1),after:stats()};
      },ms);
      console.log(JSON.stringify({profile,route,rate,...result}));
      assert.ok(result.samples.length>0 && result.after.resident<=27);
      assert.ok(result.ready>0 && result.coarserPct<25,'No usable imagery and relief during the measured flight');
      assert.ok(result.samples.some(x=>x.loaded>0),'Missing imagery at every crossing');
    }
    console.log('errors',JSON.stringify(errors.slice(0,3)));
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
