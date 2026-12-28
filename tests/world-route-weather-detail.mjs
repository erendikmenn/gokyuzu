// Optional local WebGL detail check. Run node tests/world-route-weather-detail.mjs
import assert from 'node:assert/strict';
import { withWorldPage } from '../tools/qa/world-page.mjs';

await withWorldPage(async page=>{
  for (const preset of ['high','ultra']) {
    const result = await page.evaluate(async preset=>{
      const T = await import('three');
      const { weatherPixels } = await import('/tests/world-weather-pixels.mjs');
      const w = 960, h = 540;
      // İstanbul trail camera at 1150 m with the game's 42 degree heading.
      const angle = -42*Math.PI/180, up = new T.Vector3(0,1,0);
      async function sample(kind,night=false) {
        const {clouds,state,camera,frame,read,finish} = await weatherPixels(w,h,{preset,kind,night});
        state.rig.object.position.set(0,1150,0);
        camera.position.set(8,1177,112).applyAxisAngle(up,angle);
        camera.lookAt(new T.Vector3(0,1153,-28).applyAxisAngle(up,angle));
        for (let i=0; i<8; i++) frame();
        const { width,height } = clouds.march.now;
        const pixels = read({sky:kind==='parcali',near:false});
        return {pixels,width,height,...finish()};
      }
      const deck = await sample('parcali');
      const alpha = (p,x,y)=>p[4*((h-1-y)*w+x)+3];
      let towers = 0, gaps = 0, far = 0;
      for (let y=0; y<100; y++) for (let x=0; x<w; x++) {
        if (alpha(deck.pixels,x,y)>230) towers++;
        if (alpha(deck.pixels,x,y)<50) gaps++;
      }
      for (let y=138; y<154; y++) for (let x=0; x<w; x++) far+=alpha(deck.pixels,x,y);

      // Compare the same seeded rain pass without the sky or local drops.
      const day = await sample('yagmur'), night = await sample('yagmur',true);
      function profile(y,offset) {
        return Array.from({length:230},(_,i)=>alpha(day.pixels,34+i+offset,y)-alpha(day.pixels,26+i+offset,y));
      }
      const dot = (a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
      const upper = profile(134,0), lower = profile(190,0);
      const contrast = Math.sqrt(dot(lower,lower)/lower.length);
      let correlation = 0;
      for (let dx=-22; dx<=22; dx++) {
        const shifted = profile(190,dx);
        const scale = Math.sqrt(dot(upper,upper)*dot(shifted,shifted));
        if (scale>0) correlation = Math.max(correlation,dot(upper,shifted)/scale);
      }
      let dayLight = 0, nightLight = 0, moved = 0;
      for (let i=0; i<day.pixels.length; i+=4) {
        dayLight+=day.pixels[i];
        nightLight+=night.pixels[i];
        if (night.pixels[i+3]!==day.pixels[i+3]) moved++;
      }
      return {width:deck.width,height:deck.height,towers:towers/(100*w),gaps:gaps/(100*w),far:far/(16*w*255),
        contrast,correlation,nightRatio:nightLight/dayLight,moved,errors:[deck.error,day.error,night.error]};
    },preset);
    assert.deepEqual(result.errors,[0,0,0]);
    assert.deepEqual([result.width,result.height],preset==='high'?[320,180]:[480,270]);
    assert.ok(result.towers>.02 && result.gaps>.02,'both towers and clearings in the near band');
    assert.ok(result.far>.02 && result.far<.98,'neither empty nor solid at the horizon');
    assert.ok(result.contrast>3,'shower retains visible strands');
    assert.ok(result.correlation<.45,'falling strands disperse with height');
    assert.ok(result.nightRatio>0 && result.nightRatio<.5,'night lighting reaches the shafts');
    assert.equal(result.moved,0);
    console.log('PASS  game cloud resolution, structure, rain and night',preset,result);
  }
});
