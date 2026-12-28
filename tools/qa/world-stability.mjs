// Keep the game camera over one physical point while moving the survey grid.
// Texture and height reconstruction should be invariant to this translation.
// node tools/serve.mjs 5855 --loopback, imagery service 5860, then node tools/qa/world-stability.mjs
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disable-background-networking']});
try {
  const page=await newSilentPage(browser,{serviceWorkers:'block',viewport:{width:960,height:540}});
  const base='http://127.0.0.1:5855';
  const html=(await readFile('index.html','utf8')).replace(/<script type="module"[^>]*><\/script>/,'');
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin===base && pathname==='/')return route.fulfill({contentType:'text/html',body:html});
    if((origin===base && pathname!=='/_e') || (origin==='http://127.0.0.1:5860' && pathname.startsWith('/surface/')))
      return route.continue();
    return route.abort();
  });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220));});
  await page.goto(base+'/?worldSurface=local&telemetry=0');
  const score=await page.evaluate(async()=>{
    const T=await import('three');
    const {createSFWorld}=await import('/src/world-sf/index.js');
    const {freeGrid}=await import('/src/maps/world/free-grid.js');
    const {surfaceURL}=await import('/src/maps/world/surface-layer.js');
    globalThis.irtifaStage={};
    globalThis.irtifaEarth=surfaceURL('earth.webp');
    globalThis.irtifaSurface=async (id,signal)=>{
      if (!id.startsWith('v1/') && id!=='relief.gz') return null;
      const res=await fetch(surfaceURL(id),{signal,credentials:'omit'});
      return res.status===200 ? res.arrayBuffer() : null;
    };
    const scene=new T.Scene(), renderer=new T.WebGLRenderer({preserveDrawingBuffer:true});
    const camera=new T.PerspectiveCamera(45,960/540,.5,105000);
    renderer.setSize(960,540,false);
    const origin={lat:36.5468,lon:29.119},focus={x:0,y:1280,z:0};
    const map={id:'world',utm:freeGrid(origin),region:{origin,originUTM:[0,0]},fields:[]};
    camera.position.set(0,1280,1120);
    camera.lookAt(0,0,0);
    const world=await createSFWorld({scene,renderer,camera,map,runways:{airports:[]},focus});
    const floor=world.terrain,probe=camera.clone();
    world.setPlayable();
    world.update(0,camera);
    const gl=renderer.getContext(), pixels=()=>new Uint8Array(960*540*4);
    const before=pixels(),after=pixels();
    function render(east,south,dt) {
      probe.position.set(east,1280,south);
      floor.update(dt,probe);
      renderer.render(scene,camera);
    }
    const start=performance.now();
    do {
      render(0,0,.06);
      await new Promise(requestAnimationFrame);
    } while ((floor.stats.loaded!==20 || floor.stats.pending>0 || performance.now()-start<2850) && performance.now()-start<20000);
    for(let i=0;i<35;i++)render(0,0,.05);
    gl.readPixels(0,0,960,540,gl.RGBA,gl.UNSIGNED_BYTE,before);
    const { uLagoonBlend, uRelief } = floor.surveyPages;
    if (uLagoonBlend.value < 1 || floor.stats.dem!=='1/209/53' || !uRelief.value.some(v=>v.x===209 && v.y===53 && v.z===1)) throw Error('Missing inset or DEM');
    const deltas=[];
    for(let n=1;n<=40;n++) {
      render(.37*n,-1.13*n,0);
      gl.readPixels(0,0,960,540,gl.RGBA,gl.UNSIGNED_BYTE,after);
      let diff=0, changed=0;
      for(let i=0;i<before.length;i+=4) {
        const d=(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2]))/3;
        diff+=d;
        if (d>8) changed++;
      }
      deltas.push([diff*4/before.length,400*changed/before.length]);
      before.set(after);
    }
    const result={loaded:floor.stats.loaded,mean:deltas.reduce((s,d)=>s+d[0],0)/deltas.length,
      changed:deltas.reduce((s,d)=>s+d[1],0)/deltas.length,max:Math.max(...deltas.map(d=>d[0]))};
    floor.dispose();renderer.dispose();return result;
  });
  console.log(JSON.stringify(score));
  assert.deepEqual(errors,[]);
  assert.equal(score.loaded,20);
  assert.ok(score.mean < .05 && score.changed < .05 && score.max < .1,'moving origin causes visible colour changes');
} finally { await browser.close(); }
