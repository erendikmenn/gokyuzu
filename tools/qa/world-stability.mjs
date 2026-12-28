// Keep the game camera over one physical point while moving the survey grid.
// Texture and height reconstruction should be invariant to this translation.
// STAGE_DIR=.cache/world-stage node tools/qa/world-stability.mjs
import assert from 'node:assert/strict';
import { withWorldPage } from './world-page.mjs';
import { archiveRoute } from './world-archive.mjs';

const score = await withWorldPage(page=>page.evaluate(async()=>{
  const { worldScene } = await import('/tools/qa/world-scene.mjs');
  const origin={lat:36.5468,lon:29.119};
  const {scene,renderer,camera,world,floor,dispose}=await worldScene({origin,altitude:1280});
  camera.position.set(0,1280,1120);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const probe=camera.clone();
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
  dispose();
  return result;
}),{serve:archiveRoute(),viewport:{width:960,height:540}});
console.log(JSON.stringify(score));
assert.equal(score.loaded,20);
assert.ok(score.mean < .05 && score.changed < .05 && score.max < .1,'moving origin causes visible colour changes');
