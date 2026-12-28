// Optional pixel checks for tests/world-weather.test.mjs --webgl.
// Like main.js, native clouds use logarithmic depth at both resolutions.
import assert from 'node:assert/strict';
import { withWorldPage } from '../tools/qa/world-page.mjs';

await withWorldPage(async page=>{
  for (const size of [[480,270],[960,540]]) {
    const result = await page.evaluate(async ([w,h])=>{
      const T = await import('three');
      const { weatherPixels } = await import('/tests/world-weather-pixels.mjs');
      function changed(a,b,threshold=0,channel=3) {
        let count = 0;
        for (let i=channel; i<a.length; i+=4) if (Math.abs(a[i]-b[i])>threshold) count++;
        return count/(w*h);
      }
      const clear = await weatherPixels(w,h);
      function atHeight(y) {
        clear.camera.position.set(8,y,112);
        clear.camera.rotation.x = -.17;
        clear.state.rig.object.position.y = y-27;
        clear.frame();
        return clear.read();
      }
      const dry = atHeight(47), empty = clear.read({sky:false});
      const below = atHeight(2099);
      const crossing = changed(below,atHeight(2101),20);
      const clearResult = clear.finish();

      const {state,scene,camera,renderer,frame,read,finish} = await weatherPixels(w,h,{kind:'yagmur'});
      camera.position.set(8,47,112);
      camera.rotation.x = -.17;
      state.rig.object.position.y = 20;
      frame();
      const wet = read(), compositeCalls = renderer.info.render.calls;
      const distant = read({near:false}), overcast = read({near:false,rain:false});
      const streaks = ()=>read({sky:false,rain:false});
      const drops = streaks();
      frame();
      const paused = changed(drops,streaks());
      state.paused = false;
      await new Promise(requestAnimationFrame);
      frame();
      const motion = changed(drops,streaks());
      // In open air rain can fall in front of a mountain. Test the opaque
      // foreground at a distance inside the game's aircraft clearance.
      const ridge = new T.Mesh(new T.PlaneGeometry(350,220),
        new T.MeshBasicMaterial({color:0xff0000,toneMapped:false}));
      ridge.position.set(0,0,-110).applyMatrix4(camera.matrixWorld);
      ridge.quaternion.copy(camera.quaternion);
      scene.add(ridge);
      const front = read({near:false}), mask = read({sky:false,rain:false,near:false});
      let leaked = 0;
      for (let i=0; i<front.length; i++) if (front[i]!==mask[i]) leaked++;
      scene.remove(ridge);
      ridge.geometry.dispose();
      ridge.material.dispose();
      return {day:changed(empty,dry,10),underside:changed(empty,below,10),crossing,
        weather:changed(dry,overcast,10),shafts:changed(distant,overcast,3,0),streaks:changed(empty,drops,2),
        inFront:changed(wet,distant,2,0),
        paused,motion,leaked,compositeCalls,clearResult,wetResult:finish()};
    },size);
    for (const frame of [result.clearResult,result.wetResult]) {
      assert.equal(frame.error,0);
      assert.equal(frame.calls,0);
      assert.ok(frame.released>0);
    }
    assert.ok(result.day>.08 && result.day<1 && result.underside>.08);
    assert.ok(result.crossing<.04,'no sudden loss of the deck at 2100 m');
    assert.ok(result.weather>.08);
    assert.ok(result.shafts>.01 && result.streaks>.00005 && result.inFront>.00005);
    assert.equal(result.paused,0);
    assert.ok(result.motion>0 && result.motion<.1);
    assert.equal(result.leaked,0);
    assert.ok(result.compositeCalls>=3 && result.compositeCalls<=4);
    console.log('PASS  game weather pixels',size,result);
  }
});
