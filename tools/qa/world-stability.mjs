// Keep the camera over one physical ground point while advancing the route's moving origin.
// Texture and height reconstruction should be invariant to this translation.
// node tools/serve.mjs 5855 --loopback, imagery service 5860, then node tools/qa/world-stability.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disable-background-networking']});
try {
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220));});
  await page.goto('http://127.0.0.1:5855/src/maps/world/index.html?worldSurface=local');
  const score=await page.evaluate(async()=>{
    const T=await import('three'), {createWorldFloor}=await import('/src/maps/world/surface-view.js');
    const scene=new T.Scene(), renderer=new T.WebGLRenderer({preserveDrawingBuffer:true});
    const camera=new T.PerspectiveCamera(45,960/540,.5,105000);
    renderer.setSize(960,540,false);
    const floor=createWorldFloor(renderer,scene,0);
    const gl=renderer.getContext(), pixels=()=>new Uint8Array(960*540*4);
    const before=pixels(),after=pixels();
    const p={lat:36.5468,lon:29.119,altitudeM:1280,headingDeg:0};
    function render(east,south,dt) {
      floor.update({...p,lat:p.lat-south/111195.08,lon:p.lon+east/(111195.08*Math.cos(p.lat*Math.PI/180))},dt);
      camera.position.set(-east,1280,1120-south);
      camera.lookAt(-east,0,-south);
      renderer.render(scene,camera);
    }
    const start=performance.now();
    do {
      render(0,0,.06);
      await new Promise(requestAnimationFrame);
    } while ((floor.stats.loaded!==20 || floor.stats.pending>0 || performance.now()-start<2850) && performance.now()-start<20000);
    for(let i=0;i<35;i++)render(0,0,.05);
    gl.readPixels(0,0,960,540,gl.RGBA,gl.UNSIGNED_BYTE,before);
    const { uLagoonBlend, uRelief } = scene.children[0].material.uniforms;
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
