// Optional local WebGL smoke. Run node tests/world-route-clouds.mjs
import assert from 'node:assert/strict';
import { withWorldPage } from '../tools/qa/world-page.mjs';

await withWorldPage(async page=>{
  for (const size of [[480,270],[1280,720]]) {
    const result = await page.evaluate(async ([w,h])=>{
      const T = await import('three');
      const { weatherPixels } = await import('/tests/world-weather-pixels.mjs');
      const { freeGrid } = await import('/src/maps/world/free-grid.js');
      const {state,scene,camera,frame,read,finish} = await weatherPixels(w,h);
      const point = {lat:36.59,lon:29.12}, grid = freeGrid(point);
      function fly(lat,y) {
        const [x,north] = grid.fwd(point.lon,lat);
        state.rig.object.position.set(x,y,-north);
        camera.position.set(x+39,y+105,105-north);
        camera.lookAt(x,y+6,-17-north);
        frame();
      }
      function difference(a,b) {
        let delta = 0;
        for (let i=3; i<a.length; i+=4) delta += Math.abs(a[i]-b[i]);
        return delta/(w*h);
      }
      for (let i=0; i<16; i++) fly(point.lat,10668);
      const first = read(), repeat = difference(first,read());
      fly(point.lat,10668);
      const jitter = difference(first,read());
      fly(point.lat+.000036,10668); // four metres at cruise
      const moved = difference(first,read());
      fly(point.lat,10668);
      const sky = read();
      // An opaque red silhouette at aircraft range must occlude the deck.
      const plane = new T.Mesh(new T.PlaneGeometry(75,55),
        new T.MeshBasicMaterial({color:0xff0000,toneMapped:false}));
      plane.position.set(0,10674,-17);
      plane.quaternion.copy(camera.quaternion);
      scene.add(plane);
      const front = read(), mask = read({sky:false});
      let white = 0, gaps = 0, covered = 0, obscured = 0;
      for (let i=0; i<first.length; i+=4) {
        if (sky[i]>160) white++;
        if (sky[i+3]<50) gaps++;
        if (mask[i]!==255) continue;
        if (sky[i]>160) covered++;
        if (front[i]!==255 || front[i+1] || front[i+2]) obscured++;
      }
      scene.remove(plane);
      plane.geometry.dispose();
      plane.material.dispose();
      fly(point.lat,1250);
      const low = difference(read(),read({sky:false}));
      return {repeat,jitter,moved,white:white/(w*h),gaps:gaps/(w*h),covered,obscured,low,...finish()};
    },size);
    assert.equal(result.error,0);
    assert.ok(result.white>.04 && result.gaps>.04);
    assert.equal(result.repeat,0);
    assert.ok(result.moved>0 && result.moved<result.jitter+2);
    assert.ok(result.covered>50);
    assert.equal(result.obscured,0);
    assert.ok(result.low<1,'camera looking at the ground under the cloud base');
    assert.equal(result.calls,0);
    assert.ok(result.released>0);
    console.log('PASS  coverage, motion, depth, low flight and release',size,result);
  }
});
