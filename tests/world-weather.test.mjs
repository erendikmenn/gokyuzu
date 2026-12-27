// node tests/world-weather.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRouteClouds } from '../src/maps/world/route-clouds.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48,16/9,.5,118000);
const point = { lat:36.59, lon:29.12, headingDeg:0, altitudeM:0 };
const renderer = { getDrawingBufferSize: out => out.set(640,360) };
const clouds = createRouteClouds(renderer,scene);
const [deck] = scene.children;
const uniforms = deck.material.uniforms;
function trail(height, dt=1/60, ground=0) {
  point.altitudeM = height;
  camera.position.set(8,height+27,112);
  camera.lookAt(0,height+3,-28);
  camera.updateMatrixWorld();
  clouds.update(point,dt,camera,ground);
}

trail(0);
for (let i=0; !uniforms.uVolume.value.version && i<200; i++) {
  await new Promise(resolve=>setTimeout(resolve,10));
}
for (const height of [0,500,1800,2072,2073,2074,3200,7000]) {
  trail(height);
  assert.ok(deck.visible && uniforms.uFade.value>0, 'trail at '+height);
}
trail(4900,1/60,4500);
assert.equal(deck.visible,false);
assert.equal(uniforms.uFade.value,0);
trail(3800,0,3100);
assert.ok(uniforms.uFade.value>0 && uniforms.uFade.value<1);

trail(200);
camera.rotation.set(-.55,0,0);
camera.updateMatrixWorld();
clouds.update(point,0,camera);
assert.equal(deck.visible,false);
camera.rotateZ(Math.PI/2);
camera.updateMatrixWorld();
clouds.update(point,0,camera);
assert.equal(deck.visible,true,'sky visible on banked wing');
clouds.setLandscape(false);
trail(200);
assert.equal(deck.visible,false);
clouds.setLandscape(true);
trail(200);
assert.equal(deck.visible,true);

clouds.setRain(true);
clouds.setRain(true);
trail(0,0);
const shafts = scene.getObjectByName('route-rain-shafts');
const drops = scene.getObjectByName('route-rain-streaks');
assert.equal(scene.children.length,3);
assert.equal(uniforms.uRain.value,1);
assert.equal(uniforms.uNight.value,0);
clouds.setNight(true);
for(const mesh of [shafts,drops]){
  assert.equal(mesh.material.uniforms.uNight,uniforms.uNight);
  assert.equal(mesh.material.uniforms.uNight.value,1);
}
clouds.setNight(false);
assert.equal(uniforms.uNight.value,0);
assert.equal(uniforms.uRain.value,1);
assert.equal(shafts.material.uniforms.uVolume,uniforms.uVolume);
for (const mesh of [shafts,drops]) {
  assert.ok(mesh.visible && mesh.material.depthTest && !mesh.material.depthWrite);
  assert.ok(mesh.geometry.isInstancedBufferGeometry);
}
assert.equal(shafts.geometry.instanceCount,3);
assert.ok(drops.geometry.instanceCount<=2048);
const { uTravel, uVelocity, uStrength } = drops.material.uniforms;
const phase = uTravel.value.clone();
point.speedMps = 0;
trail(0,0);
const rest = uVelocity.value.clone();
point.speedMps = 240;
trail(0,0);
assert.ok(uVelocity.value.z > rest.z);
assert.deepEqual(uTravel.value,phase,'paused flight holds the rain');
trail(0,16/60);
assert.ok(uTravel.value.distanceTo(phase)>0 && uTravel.value.distanceTo(phase)<.05);
for (let i=0; i<200; i++) trail(100,16/60);
assert.ok(uTravel.value.toArray().every(v=>Math.abs(v)<1));
camera.rotation.set(-.8,0,0);
camera.updateMatrixWorld();
clouds.update(point,1/60,camera);
assert.ok(!deck.visible && drops.visible,'downward view skips the sky pass but keeps local rain');
trail(2450);
assert.ok(uStrength.value>0 && uStrength.value<1);
trail(10668);
assert.ok(deck.visible && !shafts.visible && !drops.visible);
trail(4600,0,4400);
assert.ok(scene.children.every(mesh=>!mesh.visible));
trail(200,1);
assert.ok(shafts.visible && drops.visible);
clouds.setRain(false);
assert.ok(!shafts.visible && !drops.visible);
assert.equal(uniforms.uRain.value,0);
clouds.setRain(true);
trail(200);
assert.equal(scene.children.length,3);
let freed = 0;
for (const item of [shafts.geometry,shafts.material,drops.geometry,drops.material]) {
  item.addEventListener('dispose',()=>freed++);
}
clouds.dispose();
clouds.dispose();
clouds.setRain(true);
trail(200);
assert.equal(scene.children.length,0);
assert.equal(freed,4);
console.log('PASS  ground-to-cruise sky, banked wing, high terrain, bounded rain and disposal');

// Optional GPU checks against node tools/serve.mjs 5852 --loopback.
// Run node tests/world-weather.test.mjs --webgl with local Chrome installed.
if (process.argv.includes('--webgl')) {
  const { chromium } = await import('playwright');
  const base = 'http://127.0.0.1:5852';
  const browser = await chromium.launch({ channel:'chrome', headless:true,
    args:['--mute-audio','--disable-background-networking'] });
  try {
    const page = await browser.newPage({ serviceWorkers:'block' });
    const errors = [];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
    await page.route('**/*', r=>{
      const url = new URL(r.request().url());
      if (url.origin!==base) { errors.push(url.origin); return r.abort(); }
      if (url.pathname==='/weather-test') return r.fulfill({ contentType:'text/html',
        body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>' });
      return r.continue();
    });
    await page.goto(base+'/weather-test?experimental=1&telemetry=0');
    for (const [w,h,logDepth] of [[480,270,false],[960,540,true]]) {
      const result = await page.evaluate(async ([w,h,logDepth])=>{
        const THREE = await import('three');
        const {createRouteClouds} = await import('/src/maps/world/route-clouds.js');
        const renderer = new THREE.WebGLRenderer({ logarithmicDepthBuffer:logDepth });
        renderer.setSize(w,h);
        const gl = renderer.getContext(), scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(48,w/h,.5,118000);
        const point = { lat:36.59, lon:29.12, headingDeg:0, speedMps:132, altitudeM:20 };
        camera.position.set(8,47,112);
        camera.rotation.x = -.17;
        camera.updateMatrixWorld();
        scene.background = new THREE.Color(0x214967);
        const clouds = createRouteClouds(renderer,scene);
        const deck = scene.children[0];
        function draw() {
          renderer.render(scene,camera);
          const pixels = new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          return pixels;
        }
        function changed(a,b,threshold=0) {
          let count = 0;
          for (let i=0; i<a.length; i+=4) if (Math.abs(a[i]-b[i])>threshold) count++;
          return count/(w*h);
        }
        const empty = draw();
        for (let i=0; i<200 && !deck.visible; i++) {
          clouds.update(point,0,camera);
          await new Promise(requestAnimationFrame);
        }
        const dry = draw();
        function atHeight(y) {
          point.altitudeM = y-27;
          camera.position.y = y;
          camera.updateMatrixWorld();
          clouds.update(point,0,camera);
          return draw();
        }
        const below = atHeight(2099);
        const crossing = changed(below,atHeight(2101),20);
        atHeight(47);
        clouds.setRain(true);
        clouds.update(point,0,camera);
        const wet = draw(), calls = renderer.info.render.calls;
        clouds.update(point,0,camera);
        const paused = changed(wet,draw());
        clouds.update(point,16/60,camera);
        const motion = changed(wet,draw());
        const drops = scene.getObjectByName('route-rain-streaks');
        const shafts = scene.getObjectByName('route-rain-shafts');
        drops.visible = false;
        const distant = draw();
        shafts.visible = false;
        const overcast = draw();
        // At 1.5 km this opaque ridge is farther than aircraft clearance but
        // nearer than both the first curtain and the lowest cloud in the sky.
        const ridge = new THREE.Mesh(new THREE.PlaneGeometry(3500,2200),
          new THREE.MeshBasicMaterial({color:0xff0000}));
        ridge.position.set(8,47,-1388);
        scene.add(ridge);
        shafts.visible = true;
        const front = draw();
        clouds.dispose();
        const leaked = changed(front,draw());
        ridge.geometry.dispose();
        ridge.material.dispose();
        const error = gl.getError(), textures = renderer.info.memory.textures;
        renderer.dispose();
        renderer.forceContextLoss();
        return { day:changed(empty,dry,10), underside:changed(empty,below,10), crossing,
          weather:changed(dry,overcast,10),
          shafts:changed(distant,overcast,3), streaks:changed(wet,distant,2),
          paused, motion, leaked, calls, error, textures };
      },[w,h,logDepth]);
      console.log(w,h,result);
      assert.deepEqual(errors,[]);
      assert.equal(result.error,0);
      assert.ok(result.day>.08 && result.day<.35);
      assert.ok(result.underside>.08 && result.underside<.35);
      assert.ok(result.crossing<.04,'no sudden loss of the deck at 2100 m');
      assert.ok(result.weather>.08 && result.weather<.35);
      assert.ok(result.shafts>.01 && result.shafts<.35);
      assert.ok(result.streaks>.00005 && result.streaks<.02);
      assert.equal(result.paused,0);
      assert.ok(result.motion>0 && result.motion<.04);
      assert.equal(result.leaked,0);
      assert.equal(result.calls,3);
      assert.equal(result.textures,0);
    }
  } finally {
    await browser.close();
  }
  console.log('PASS  local Chrome weather pixels, motion, depth and draw budget');
}
