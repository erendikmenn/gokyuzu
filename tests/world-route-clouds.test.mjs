// node tests/world-route-clouds.test.mjs
import assert from 'node:assert/strict';
import * as T from 'three';
import { cloudFlight } from './world-cloud-cpu.mjs';

const game = await cloudFlight({origin:{lat:37.6,lon:179.99}});
const {clouds,state,trace,camera,map,renderer,scene,draw} = game;
const {mesh,march,stage,noise,volume} = clouds;
const u = march.march.uniforms;
const passes = name=>trace.passes.filter(p=>p.name===name);
const weather = [];
state.quality.id = 'medium';
clouds.fly({setWeather:({clouds})=>weather.push(clouds)});
function restored() {
  assert.equal(renderer.getRenderTarget(),null);
  assert.equal(renderer.info.autoReset,true);
  assert.equal(renderer.shadowMap.autoUpdate,true);
  assert.equal(mesh.visible,false);
  assert.equal(trace.sort,null);
}
try {
  for (const h of [1250,10668]) draw(h);
  assert.equal(stage.frames,0);
  assert.equal(march.now,null);
  assert.equal(trace.mipmaps,0);
  assert.equal(weather[0].share,0);
  state.quality.id = 'high';
  state.rig.object.position.set(0,10668,0);
  camera.position.set(39,10773,105);
  camera.lookAt(0,10674,-17);
  draw(10773);
  restored();
  assert.ok(trace.visible.includes(mesh));
  assert.equal(mesh.material,march.composite);
  assert.equal(mesh.material.depthTest,true);
  assert.equal(mesh.material.depthWrite,false);
  assert.equal(weather[1].share,1);
  assert.equal(weather[1].kind,'parcali');
  assert.equal(weather[1].seed,5);
  assert.equal(trace.mipmaps,2);
  const slices = passes('cloud-noise');
  assert.equal(slices.length,256);
  for (const tex of [noise.lobes,noise.fine]) {
    assert.equal(tex.wrapR,T.RepeatWrapping);
    assert.equal(tex.minFilter,T.LinearMipmapLinearFilter);
    assert.deepEqual(slices.filter(p=>p.target.texture===tex).map(p=>p.layer),
      Array.from({length:128},(_,i)=>i));
  }
  assert.equal(u.tLobes.value,noise.lobes);
  assert.equal(u.tFine.value,noise.fine);
  assert.equal(volume.busy,0);
  assert.ok(passes('cloud-body').length>0 && passes('cloud-light').length>0);
  assert.equal(march.history.uniforms.uFresh.value,true);
  assert.equal(u.uDepth.value,true);
  assert.equal(u.uOwn.value,camera.position.distanceTo(state.rig.object.position)+67*.7);
  assert.deepEqual([march.now.width,march.now.height],[214,120]);
  draw(10773);
  assert.equal(march.history.uniforms.uFresh.value,false);
  assert.equal(u.uDepth.value,false);
  assert.deepEqual(trace.passes.map(p=>p.name),['cloud-march','cloud-history']);
  camera.position.set(156,11088,420);
  draw(11088);
  assert.equal(u.uOwn.value,400);

  // A continuous local chart keeps both the field and the temporal history
  // in the same coordinates while longitude flips and the bearing crosses north.
  function cross(lon,bearing) {
    const [x,north] = map.utm.fwd(lon,37.6);
    camera.position.set(x,18000,-north);
    camera.rotation.set(-.3,-bearing*Math.PI/180,0,'YXZ');
    draw(18000);
    assert.ok(Math.abs(u.uCamRot.value.determinant()-1)<1e-12);
    assert.deepEqual(u.uCam.value,camera.position);
    return u.uCam.value.clone();
  }
  const west = cross(179.999999,359.999);
  assert.equal(march.history.uniforms.uFresh.value,true);
  const east = cross(-179.999999,.001);
  assert.ok(west.distanceTo(east)>.17 && west.distanceTo(east)<.18);
  assert.deepEqual(march.history.uniforms.uCamWas.value,west);
  assert.equal(march.history.uniforms.uFresh.value,false);
  assert.equal(passes('cloud-noise').length,0);

  // main.js uses a reduced ray grid at both presets and a full-size history.
  for (const [w,h,preset,divisor] of [[1920,1080,'high',3],[1280,960,'ultra',2],[640,360,'high',3]]) {
    renderer.setSize(w,h);
    state.quality.id = preset;
    camera.aspect = w/h;
    camera.updateProjectionMatrix();
    draw(18000);
    const [history] = passes('cloud-history');
    assert.equal(passes('cloud-march')[0].target,march.now);
    assert.deepEqual([march.now.width,march.now.height],[Math.ceil(w/divisor),Math.ceil(h/divisor)]);
    assert.deepEqual([history.target.width,history.target.height],[w,h]);
    assert.equal(mesh.material.uniforms.tLight.value,history.target.textures[0]);
    assert.equal(mesh.material.uniforms.tFront.value,history.target.textures[1]);
    assert.equal(u.uPixel.value,2*camera.projectionMatrixInverse.elements[5]/h*1.4);
    assert.equal(march.history.uniforms.uFresh.value,true);
    restored();
  }

  const offscreen = new T.WebGLRenderTarget(24,24);
  const before = stage.frames;
  renderer.setRenderTarget(offscreen);
  renderer.render(scene,camera);
  assert.equal(renderer.getRenderTarget(),offscreen);
  assert.equal(stage.frames,before);
  renderer.setRenderTarget(null);
  offscreen.dispose();
  trace.fail = 'cloud-march';
  assert.throws(()=>draw(18000),/lost context/);
  restored();
  assert.equal(stage.frames,before);
  trace.fail = null;
  draw(18000);
  assert.equal(stage.frames,before+1);

  // Dropping the preset releases the card's targets once, including partial work.
  const targets = new Set([march.now,march.sky,...slices.map(s=>s.target),
    ...volume.levels.flatMap(l=>[l.body,l.light])]);
  const freed = [];
  for (const rt of targets) rt.addEventListener('dispose',()=>freed.push(rt));
  state.quality.id = 'medium';
  draw(1250);
  draw(10668);
  assert.equal(stage.active,false);
  assert.equal(march.now,null);
  assert.equal(mesh.material.uniforms.tFront.value,null);
  assert.equal(clouds.land.size,null);
  assert.equal(freed.length,targets.size);
  assert.equal(new Set(freed).size,targets.size);
  assert.equal(weather.at(-1).share,0);
  assert.equal(noise.step(8),true);
  assert.equal(passes('cloud-noise').length,8);
  assert.equal(trace.mipmaps,2);
  // Outside the frame the caller of stage.pass owns the render target.
  assert.equal(renderer.getRenderTarget().texture,noise.lobes);
  renderer.setRenderTarget(null);
  noise.release();
  state.quality.id = 'high';
  draw(10668);
  assert.equal(passes('cloud-noise').length,256);
  assert.equal(trace.mipmaps,4);
  assert.equal(weather.at(-1).share,1);
  restored();
} finally { game.dispose(); }
console.log('PASS  game clouds, flight weather, date line, depth, targets, failure recovery and restart');
process.exit(0);
