// node tests/world-seat-rain.test.mjs [--dom | --chrome]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { aircraft, loadDeck } from './world-a350-fixture.mjs';
import { parseSkeleton } from '../src/app/aircraft-lod.js';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { model, createRig } from '../src/aircraft/a320neo/model.js';
import { createWetGlass } from '../src/world-sf/rain-glass.js';
import { createNearRain } from '../src/world-sf/rain-near.js';
import { stormUniforms } from '../src/world-sf/cloud-storm.js';
await import('./small-canvas.mjs');

const { scene, rig: wide } = await aircraft();
wide.attachCockpit(await loadDeck());
wide.setView('cockpit');
const glass = createWetGlass({ sky: new T.Texture(), fine: new T.Data3DTexture() });
const rain = createNearRain({ scene, sky: glass.uniforms.tSky.value,
  wind: { x: 1, z: 0 }, storm: stormUniforms(false) });
const drops = rain.mesh, g = glass.uniforms, u = drops.material.uniforms;
const cam = new T.Vector3(0,1500,0), v = new T.Vector3();
const tick = (object, dt, speed, inside = true, rate = 1, snow = 0) => {
  glass.update({ object, dt, speed, rate, snow });
  rain.update({ dt, rate, snow, cam, v: v.set(speed,0,0), width:1280, height:720, inside });
};
tick(wide.object,.1,0);
assert.equal(glass.panes, 0, 'no overlay on opaque A350 cockpit or screens');
assert.ok(drops.visible && drops.geometry.instanceCount === 2600);
assert.ok(u.uNear.value > 3);
const rig = createRig(await parseSkeleton(glbJson(readFileSync(new URL(model.url))), { preload() {} }));
scene.add(rig.object);
rig.setView('cockpit');
rig.object.rotation.set(.07,-1.3,-.25,'YXZ');
tick(rig.object,.1,0);
assert.equal(glass.panes, 1);
const skin = rig.object.getObjectByName('wet-glass');
assert.ok(skin.visible && skin.material.depthTest && !skin.material.depthWrite);
assert.equal(skin.parent.material.name,'cockpit_glass');
assert.equal(skin.geometry, skin.parent.geometry);
rig.object.updateMatrixWorld(true);
assert.ok(skin.matrixWorld.equals(skin.parent.matrixWorld));
assert.equal(g.uFast.value, 0);
assert.ok(g.uRun.value > 0);
const phase = [g.uTime.value,g.uRun.value,glass.wet,...u.uAt.value];
tick(rig.object,0,0);
assert.deepEqual([g.uTime.value,g.uRun.value,glass.wet,...u.uAt.value],phase);
for (let i=0; i<10000; i++) tick(rig.object,16/60,240);
assert.ok(g.uTime.value >= 0 && g.uTime.value < 1000 && g.uRun.value >= 0 && g.uRun.value < 4096);
assert.equal(g.uFast.value,1);
assert.ok(u.uStreak.value.x < 0 && u.uStreak.value.length() < 5);
assert.equal(drops.geometry.instanceCount,rain.count);
assert.equal(skin.parent.children.filter(c => c.userData.wetGlass).length,1);
rig.setView('exterior');
for (let i=0; i<900; i++) tick(rig.object,1/60,120,false,1,1);
assert.ok(glass.ice > .4 && glass.wet < .01);
assert.ok(u.uNear.value < 1 && u.uSnow.value === 1);
for (let i=0; i<6000; i++) tick(rig.object,1/60,120,false,0);
assert.ok(!skin.visible && !drops.visible);
tick(null,.1,0);
assert.ok(!skin.parent && !glass.panes);
let released = 0;
for (const r of [glass.material,drops.geometry,drops.material]) r.addEventListener('dispose',()=>released++);
rain.dispose();
glass.dispose();
assert.equal(released,3);
assert.ok(!drops.parent);
console.log('PASS  game rain on A320 glass, A350 panel exclusion, bank, pause, speed, ice, view switch and disposal');

if (process.argv.includes('--dom')) {
  const { withWorldPage } = await import('../tools/qa/world-page.mjs');
  const result = await withWorldPage(page=>page.evaluate(async ()=>{
    const T = await import('three');
    const { deckScene } = await import('/tests/world-deck-scene.mjs');
    const { createWetGlass } = await import('/src/world-sf/rain-glass.js');
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(48,16/9,.5,118000);
    // Decode Draco and Basis on the CPU. No compressed GPU formats are available.
    const formats = {extensions:{has:()=>false}};
    const { rig,panels,flight,world,dispose } = await deckScene(formats,scene,camera,'a320neo');
    const sky = new T.Texture(), fine = new T.Data3DTexture();
    const glass = createWetGlass({sky,fine});
    const wet = dt=>glass.update({object:rig.object,rate:1,snow:0,speed:120,dt});
    wet(1);
    scene.updateMatrixWorld(true);
    const skin = rig.object.getObjectByName('wet-glass');
    const glassOnly = glass.panes===1 && skin.parent.material.name==='cockpit_glass' &&
      skin.geometry===skin.parent.geometry && skin.matrixWorld.equals(skin.parent.matrixWorld);
    const meshes = [];
    rig.object.traverseVisible(o=>{ if (o.isMesh) meshes.push(o); });
    const ray = new T.Raycaster();
    function first(y) {
      ray.set(camera.position,new T.Vector3(0,y,-1).normalize().applyQuaternion(rig.object.quaternion));
      return ray.intersectObjects(meshes,false)[0]?.object.name;
    }
    const ahead = [.12,0,-.18].map(first), below = first(-.48);
    const run = glass.uniforms.uRun;
    const before = run.value;
    wet(0);
    const paused = before===run.value;
    wet(.05);
    const moving = run.value>before;
    await document.fonts.ready;
    const lit = panels.filter(p=>{
      p.update(0,flight,world,true);
      const {width,height} = p.canvas;
      const pixels = p.canvas.getContext('2d').getImageData(0,0,width,height).data;
      for (let k=0; k<pixels.length; k+=4) if (pixels[k+1]>100 && pixels[k+3]) return true;
      return false;
    }).length;
    const visible = meshes.includes(skin);
    glass.dispose();
    const removed = !skin.parent && !glass.panes;
    sky.dispose();
    fine.dispose();
    dispose();
    return {glassOnly,visible,ahead,below,paused,moving,lit,removed};
  }),{domOnly:true});
  assert.deepEqual(result,{glassOnly:true,visible:true,ahead:Array(3).fill('cockpit_glass'),
    below:'screen_pfd_capt',paused:true,moving:true,lit:8,removed:true});
  console.log('PASS  decoded A320 glass, captain sightlines, eight active panels and paused rain');
} else if (process.argv.includes('--chrome')) {
  const { withWorldPage } = await import('../tools/qa/world-page.mjs');
  const result = await withWorldPage(page => page.evaluate(async () => {
    const T = await import('three');
    const { deckScene } = await import('/tests/world-deck-scene.mjs');
    const { createWetGlass } = await import('/src/world-sf/rain-glass.js');
    const w = 1280, h = 720;
    const renderer = new T.WebGLRenderer({ logarithmicDepthBuffer:true, antialias:true });
    renderer.setSize(w,h);
    const gl = renderer.getContext(), scene = new T.Scene(), camera = new T.PerspectiveCamera(48,w/h,.5,118000);
    scene.background = new T.Color(0x263041);
    scene.add(new T.HemisphereLight(0x99bfff,0xf2a36d,.21));
    const { rig, panels, dispose } = await deckScene(renderer,scene,camera,'a320neo');
    const sky = new T.DataTexture(new Uint8Array([130,165,188,255,47,59,70,255]),2,1);
    const fine = new T.Data3DTexture(Uint8Array.from({length:32**3*4},(_,i)=>Math.sin(i*23.33)*127+128),32,32,32);
    fine.wrapS = fine.wrapT = fine.wrapR = T.RepeatWrapping;
    sky.needsUpdate = fine.needsUpdate = true;
    const glass = createWetGlass({ sky,fine });
    function draw() {
      renderer.render(scene,camera);
      const pixels = new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels;
    }
    function changed(a,b,first=0,last=h) {
      let count = 0;
      for (let i=first*w*4; i<last*w*4; i+=4) if (Math.abs(a[i]-b[i])>3) count++;
      return count;
    }
    function wet(dt) {
      glass.update({object:rig.object,rate:1,speed:120,snow:0,dt});
      return draw();
    }
    scene.background.set(0xffffff);
    const mask = draw();
    scene.background.set(0x263041);
    const dry = draw(), calls = renderer.info.render.calls;
    const beads = wet(1), extra = renderer.info.render.calls-calls;
    let panel = 0;
    for (let i=0; i<beads.length; i+=4)
      if (mask[i] === dry[i] && Math.abs(dry[i]-beads[i])>3) panel++;
    const paused = wet(0), later = wet(.05);
    glass.dispose();
    for (const display of panels) display.texture.image.getContext('2d').clearRect(0,0,display.canvas.width,display.canvas.height);
    for (const display of panels) display.texture.needsUpdate = true;
    const unlit = draw(), error = gl.getError();
    dispose();
    sky.dispose();
    fine.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    return {extra,error,pane:changed(dry,beads,h/2,h),panel,pause:changed(beads,paused),
      motion:changed(beads,later),legends:changed(dry,unlit,0,h/2)};
  }));
  assert.equal(result.error,0);
  assert.equal(result.extra,1);
  assert.equal(result.panel,0,'no rain over the controls');
  assert.ok(result.pane > 500 && result.pane < 1280*360,'visible glass and framing');
  assert.equal(result.pause,0);
  assert.ok(result.motion > 500 && result.legends > 100);
  console.log('PASS  Chrome game glass coverage, depth, motion, display lighting and draw budget');
}
