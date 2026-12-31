// STAGE_DIR=.cache/world-stage node tools/perf/world-crossings.mjs [--city <lat,lon>[;<lat,lon>…]] [--profiles high,low]
// --city: instead of the usual routes, over each city from south-west to north-east (15 km each way) at 700 m, 1× and 4×.
// No seek during measurement. Count crossings even when a page arrives late.
import assert from 'node:assert/strict';
import { withWorldPage } from '../qa/world-page.mjs';
import { archiveRoute } from '../qa/world-archive.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CITIES = arg('--city','').split(';').filter(Boolean).map(c => c.split(',').map(Number));
const near = ([lat,lon],e,n) => ({ lat:lat+n/111.2, lon:lon+e/(111.32*Math.cos(lat*Math.PI/180)) });
const ORIGIN = CITIES.length ? { lat:CITIES[0][0], lon:CITIES[0][1] } : { lat:36.53, lon:29.105 };
const ROUTES = CITIES.length ? CITIES.flatMap(c => [[c.join(),1,30000],[c.join(),4,16500]]) :
  [['lagoon',1,13500],['lagoon',2,9100],['lagoon',4,16500],['lagoon',8,6700],['lagoon',16,4450],['LTFM-KJFK',16,21000]];
for (const profile of arg('--profiles','high,low').split(',')) {
  await withWorldPage(async page=>{
    await page.evaluate(()=>{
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
    const adapter = await page.evaluate(async ([profile,origin,city])=>{
      const { worldScene } = await import('/tools/qa/world-scene.mjs');
      const powerPreference = profile==='high'?'high-performance':'low-power';
      // The game draws with reversed depth on Windows and on Apple's Macs; logarithmic depth has other costs.
      let renderer;
      if (city) {
        const T = await import('three'), { installFloatDepthTarget } = await import('/src/core/float-depth-target.js');
        renderer = new T.WebGLRenderer({ antialias:false, depth:false, stencil:false, reversedDepthBuffer:true, preserveDrawingBuffer:true, powerPreference });
        installFloatDepthTarget(renderer, { samples:4 });
      }
      const game = window.game = await worldScene({origin,altitude:1250,renderer,width:1920,height:1080,powerPreference});
      const gl = game.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return [gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),gl.drawingBufferWidth,gl.drawingBufferHeight,game.renderer.capabilities.reversedDepthBuffer?'reversed':'log'];
    },[profile,ORIGIN,CITIES.length>0]);
    console.log(JSON.stringify({profile,adapter}));
    for (const [route,rate,ms] of ROUTES) {
      const city = CITIES.find(c => c.join() === route), ends = city && [near(city,-10.6,-10.6),near(city,10.6,10.6)];
      const result = await page.evaluate(async ({route,rate,ms,ends})=>{
        const { surveyFlight } = await import('/tools/qa/world-scene.mjs');
        const { CRUISE_RATES } = await import('/src/maps/world/leg.js');
        const { airportById } = await import('/src/maps/world/catalog.js');
        if (!CRUISE_RATES.includes(rate)) throw Error('Unavailable cruise rate');
        const local = route==='lagoon';
        const [a,b] = ends || (local ? [{lat:36.53,lon:29.105},{lat:36.68,lon:29.12}] :
          await Promise.all(route.split('-').map(airportById)));
        const game = window.game;
        const fly = surveyFlight(game,a,b,ends?700:local?1250:10668);
        fly(0);
        // A city without fine photos keeps the coarse page: ready once nothing is on its way and the
        // city's own textures are there (or have had 25 s).
        await game.settle((s,ms)=>s.dem && (s.loaded || (ends && ms>3000 && !s.pending && s.resident>0)) && (!ends || ms>25000 || (!s.warming && s.cityAtlasMs>0 && !s.skylineQueue)),ends?40000:20000);
        const stats = ()=>({...game.floor.stats});
        const frames=[], boundary=[], samples=[], hitches=[];
        const start=await new Promise(requestAnimationFrame);
        let prev=start, before=stats(), active=0, low=0, degraded=0, ready=0;
        while(prev-start < ms) {
          const t=await new Promise(requestAnimationFrame);
          frames.push(t-prev);if (t-prev>32) hitches.push([Math.round(t-start),Math.round(t-prev)]);
          fly((t-prev)*rate/1000);
          const s=stats();
          if(s.center!==before.center && (s.center.split('/')[0]===before.center.split('/')[0])) {
            samples.push({at:Math.round(t-start),cell:s.center,centerMiss:s.misses>before.misses,loaded:s.loaded,dem:s.dem,neighbours:s.neighbours}); active=30;
            boundary.push(...frames.slice(-32,-1));
          }
          if(active>0){boundary.push(t-prev);active--;}
          if(!s.loaded)low++;
          if(!s.dem || !s.loaded || (s.neighbours||0)<2) degraded++;
          if((s.loaded || (ends && s.resident>0)) && s.dem) ready++;
          before=s;prev=t;
        }
        const summary=a=>{
          if(!a.length)return null;
          a.sort((a,b)=>a-b);
          return {n:a.length,fps:+(a.length*1000/a.reduce((t,n)=>t+n,0)).toFixed(1),
            p95:+a[Math.floor(a.length*.95)].toFixed(1),p99:+a[Math.floor(a.length*.99)].toFixed(1),max:+a.at(-1).toFixed(1),
            over50:a.filter(t=>t>50).length};
        };
        // The first 27 slots retain the original three 3×3 neighbourhoods.
        // Account separately for the game's atlas and fine survey slots.
        const pages=game.floor.surveyPages.uPhotoPage.value;
        const count=(start,end)=>pages.slice(start,end).filter(c=>c.x>=0).length;
        const slots=[count(0,27),count(27,31),count(31,40)];
        return {slots,centerMisses:samples.filter(x=>x.centerMiss).length,hitches, long:window.long.filter(x=>x[0]>start),maxUploadMs:Math.max(0,...window.tx.filter(x=>x[0]>start).map(x=>x[3])),all:summary(frames),boundary:summary(boundary),samples,ready,degraded,coarserPct:+(low*100/frames.length).toFixed(1),after:stats()};
      },{route,rate,ms,ends});
      console.log(JSON.stringify({profile,route,rate,...result}));
      assert.ok(result.samples.length>0);
      const [base,atlas,survey]=result.slots;
      assert.ok(base>0 && base<=27 && atlas<=4 && survey<=9);
      assert.ok(result.after.resident<=base+atlas+survey);
      assert.ok(result.after.resident<=result.after.imageryMiB && result.after.imageryMiB<=40);
      // Over a city the share of coarse photos says how full the archive is there: it is printed, no failure.
      assert.ok(result.ready>0 && (city || result.coarserPct<25),'No usable imagery and relief during the measured flight');
      assert.ok(city || result.samples.some(x=>x.loaded>0),'Missing imagery at every crossing');
    }
    await page.evaluate(()=>window.game.dispose());
  },{serve:archiveRoute(),viewport:{width:1920,height:1080},deviceScaleFactor:1});
}
