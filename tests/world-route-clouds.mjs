// Local WebGL smoke. Run node tools/serve.mjs 5852 --loopback, then node tests/world-route-clouds.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5852';
const browser = await chromium.launch({ channel:'chrome', headless:true,
  args:['--mute-audio','--disable-background-networking'] });
try {
  const page = await browser.newPage({ serviceWorkers:'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.origin !== base) { errors.push(url.origin); return r.abort(); }
    if (url.pathname === '/cloud-test') return r.fulfill({ contentType:'text/html',
      body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>' });
    return r.continue();
  });
  await page.goto(base+'/cloud-test?experimental=1&telemetry=0');
  const check = async ([w,h]) => {
    const THREE = await import('three');
    const { createRouteClouds } = await import('/src/maps/world/route-clouds.js');
    const renderer = new THREE.WebGLRenderer({ logarithmicDepthBuffer:true });
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48,16/9,.5,118000);
    const gl = renderer.getContext();
    renderer.setSize(w,h);
    scene.background = new THREE.Color(0x16496e);
    const point = { lat:36.59, lon:29.12, headingDeg:0, altitudeM:10668 };
    const clouds = createRouteClouds(renderer,scene);
    function update() {
      const y = point.altitudeM;
      camera.position.set(39,y+105,105);
      camera.lookAt(0,y+6,-17);
      clouds.update(point,.1,camera);
    }
    function draw() {
      update();
      renderer.render(scene,camera);
      const pixels = new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels;
    }
    function difference(a,b) {
      let delta = 0;
      for (let i=0; i<a.length; i+=4) delta += Math.abs(a[i]-b[i]);
      return delta/(w*h);
    }
    for (let i=0; i<180 && !scene.children[0].visible; i++) {
      update();
      await new Promise(requestAnimationFrame);
    }
    for (let i=0; i<5; i++) update();
    const first = draw(), repeat = difference(first,draw());
    point.lat += .000036; // about four metres at cruise
    const moved = difference(first,draw());
    point.lat = 36.59;
    // An opaque red silhouette at aircraft range should replace even the brightest clouds.
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(75,55),new THREE.MeshBasicMaterial({ color:0xff0000 }));
    plane.position.set(0,point.altitudeM+6,-17);
    plane.quaternion.copy(camera.quaternion);
    scene.add(plane);
    const front = draw();
    point.altitudeM = 1250;
    plane.position.y = point.altitudeM+6;
    const mask = draw();
    let white = 0, covered = 0, obscured = 0;
    for (let i=0; i<first.length; i+=4) {
      if (first[i] > 160) white++;
      if (mask[i] !== 255) continue;
      if (first[i] > 160) covered++;
      if (front[i] !== 255 || front[i+1] || front[i+2]) obscured++;
    }
    scene.remove(plane);
    plane.geometry.dispose();
    plane.material.dispose();
    const low = draw(), calls = renderer.info.render.calls;
    clouds.dispose();
    const clear = difference(low,draw()), error = gl.getError(), textures = renderer.info.memory.textures;
    renderer.dispose();
    renderer.forceContextLoss();
    return { repeat, moved, white:white/(w*h), covered, obscured, clear, calls, error, textures };
  };
  for (const size of [[480,270],[1280,720]]) {
    const result = await page.evaluate(check,size);
    console.log(size,result);
    assert.deepEqual(errors,[]);
    assert.equal(result.error,0);
    assert.ok(result.white > .04 && result.white < .45);
    assert.equal(result.repeat,0);
    assert.ok(result.moved > 0 && result.moved < 2);
    assert.ok(result.covered > 50);
    assert.equal(result.obscured,0);
    assert.equal(result.clear,0);
    assert.equal(result.calls,0);
    assert.equal(result.textures,0);
  }
  console.log('PASS  sparse coverage, stable motion, foreground depth and empty low flight');
} finally {
  await browser.close();
}
