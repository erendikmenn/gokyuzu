// STAGE_DIR=.cache/world-stage node tools/qa/world-glacier.mjs
// Both viewports use the same stationary camera and local sources as the game.
import assert from 'node:assert/strict';
import { withWorldPage } from './world-page.mjs';
import { archiveRoute } from './world-archive.mjs';

for (const [width,height] of [[1366,768],[390,844]]) {
  const result = await withWorldPage(page=>page.evaluate(async ({ width,height })=>{
    const { worldScene } = await import('/tools/qa/world-scene.mjs');
    const origin = { lat:46.535, lon:8.108 };
    const { map,camera,renderer,render,settle,dispose,floor } = await worldScene({ origin,altitude:5080,width,height });
    const [x,n] = map.utm.fwd(8.209,46.552);
    camera.lookAt(x,2200,-n);
    await settle((s,ms)=>s.survey==='aletsch' && s.loaded>0 && s.dem && ms>1800);
    // A survey label alone cannot prove that relief reaches the upper half.
    render();
    const tile = document.createElement('canvas');
    tile.width = 120;
    tile.height = 90;
    const ctx = tile.getContext('2d');
    ctx.drawImage(renderer.domElement,0,0,120,90);
    const pixels = ctx.getImageData(0,0,120,38).data;
    const colors = new Set();
    let flat = 0;
    for (let i=0; i<pixels.length; i+=4) {
      colors.add((pixels[i]>>3)*1024+(pixels[i+1]>>3)*32+(pixels[i+2]>>3));
      if (i>=480 && Math.abs(pixels[i]-pixels[i-480])<3) flat++;
    }
    const { dem,loaded } = floor.stats;
    dispose();
    return { colors:colors.size,flat:flat/(120*37),dem,loaded };
  },{width,height}),{viewport:{width,height},serve:archiveRoute()});
  console.log(width,result.colors,result.flat.toFixed(3),result.dem,result.loaded);
  assert.ok(result.colors>80 && result.flat<.85,'Insufficient visual variation over the glacier');
}
