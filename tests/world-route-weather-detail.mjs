// Run node tools/serve.mjs 5852 --loopback, then node tests/world-route-weather-detail.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5852';
const browser = await chromium.launch({ channel:'chrome', headless:true,
  args:['--mute-audio','--disable-background-networking'] });
try {
  const page = await browser.newPage({ serviceWorkers:'block' });
  const errors = [];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  await page.route('**/*',r=>{
    const url = new URL(r.request().url());
    if (url.origin!==base) { errors.push(url.origin); return r.abort(); }
    if (url.pathname==='/weather-detail') return r.fulfill({ contentType:'text/html',
      body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>' });
    return r.continue();
  });
  await page.goto(base+'/weather-detail?telemetry=0');
  for (const integrated of [true,false]) {
    const result = await page.evaluate(async integrated=>{
      const T = await import('three');
      const { createRouteClouds } = await import('/src/maps/world/route-clouds.js');
      const renderer = new T.WebGLRenderer({ logarithmicDepthBuffer:true, alpha:true });
      const w = 960, h = 540, gl = renderer.getContext();
      renderer.setSize(w,h);
      const scene = new T.Scene(), camera = new T.PerspectiveCamera(48,w/h,.5,118000);
      // Istanbul trail camera. Leave the sky transparent to measure the deck alone.
      const point = { lat:41.045, lon:29.035, headingDeg:42, altitudeM:1150 };
      const angle = -point.headingDeg*Math.PI/180, up = new T.Vector3(0,1,0);
      camera.position.set(8,1177,112).applyAxisAngle(up,angle);
      camera.lookAt(new T.Vector3(0,1153,-28).applyAxisAngle(up,angle));
      camera.updateMatrixWorld();
      const clouds = createRouteClouds(renderer,scene,integrated ? 480*270 : undefined);
      const [deck] = scene.children;
      for (let i=0; !deck.visible && i<200; i++) {
        clouds.update(point,0,camera);
        await new Promise(requestAnimationFrame);
      }
      const { width,height } = deck.material.uniforms.uClouds.value.image;
      const pixels = new Uint8Array(w*h*4);
      function draw() {
        renderer.render(scene,camera);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      }
      function alpha(x,y) { return pixels[4*((h-1-y)*w+x)+3]; }
      draw();
      // The near band should contain both clearings and solid towers.
      // The far band used to contain a row of almost opaque isolated cells.
      let towers = 0, gaps = 0, far = 0;
      for (let y=0; y<100; y++) for (let x=0; x<w; x++) {
        if (alpha(x,y)>230) towers++;
        if (alpha(x,y)<50) gaps++;
      }
      for (let y=138; y<154; y++) for (let x=0; x<w; x++) far += alpha(x,y);
      clouds.setRain(true);
      clouds.update(point,0,camera);
      deck.visible = false;
      scene.getObjectByName('route-rain-streaks').visible = false;
      draw();
      // The left shower spans the horizon. Straight streaks reproduce the
      // same horizontal gradients lower down, up to a shift from the wind.
      function profile(y,offset) {
        return Array.from({length:230},(_,i)=>alpha(34+i+offset,y)-alpha(26+i+offset,y));
      }
      function dot(a,b) { return a.reduce((s,v,i)=>s+v*b[i],0); }
      const upper = profile(134,0), lower = profile(190,0);
      const contrast = Math.sqrt(dot(lower,lower)/lower.length);
      let correlation = 0;
      for (let dx=-22; dx<=22; dx++) {
        const shifted = profile(190,dx);
        const scale = Math.sqrt(dot(upper,upper)*dot(shifted,shifted));
        correlation = Math.max(correlation,dot(upper,shifted)/scale);
      }
      // Switching lights should darken the same rain without moving it.
      const day = pixels.slice();
      clouds.setNight(true);
      draw();
      let dayLight = 0, nightLight = 0, moved = 0;
      for (let i=0; i<pixels.length; i+=4) {
        dayLight += day[i];
        nightLight += pixels[i];
        if (pixels[i+3]!==day[i+3]) moved++;
      }
      clouds.dispose();
      const error = gl.getError();
      renderer.dispose();
      renderer.forceContextLoss();
      return { width,height,towers:towers/(100*w), gaps:gaps/(100*w), far:far/(16*w*255),
        contrast,correlation,nightRatio:nightLight/dayLight,moved,error };
    },integrated);
    console.log(result);
    assert.deepEqual(errors,[]);
    assert.equal(result.error,0);
    assert.deepEqual([result.width,result.height],integrated ? [480,270] : [800,450]);
    assert.ok(result.towers>.2 && result.gaps>.1,'varied near cover');
    assert.ok(result.far>.02 && result.far<.16,'distant banks fade without vanishing');
    assert.ok(result.contrast>3,'shower retains visible strands');
    assert.ok(result.correlation<.45,'falling strands disperse with height');
    assert.ok(result.nightRatio>0 && result.nightRatio<.5,'night lighting reaches the shafts');
    assert.equal(result.moved,0);
  }
} finally {
  await browser.close();
}
