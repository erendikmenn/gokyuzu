// node tests/world-field-detail.test.mjs [--webgl] [--ova]
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { aerialParams } from '../src/world-sf/environment-atmosphere.js';
import { photoSamples, surveyStreets } from '../src/maps/world/surface-samples.js';
import { materialFixture } from './world-material-fixture.mjs';

for (const deviceClass of ['desktop','phone']) test('game detail masks and quality on '+deviceClass,t=>{
  const previous = aerialParams.sunDir;
  aerialParams.sunDir = new Vector3(3,8,4);
  t.after(()=>{ aerialParams.sunDir = previous; });
  const { u,material,shader,terrain } = materialFixture(t,{deviceClass});
  const {fragmentShader:code} = shader;
  assert.ok(code.includes(photoSamples) && code.includes(surveyStreets));
  assert.equal(shader.uniforms.uDetailTex,u.uDetailTex);
  assert.deepEqual([...u.uDetailTex.value.image.data],[128,128,128,255]);
  assert.equal(code.match(/uniform sampler2D uDetailTex;/g)?.length,1);
  assert.equal(code.match(/float g[12] = textureGrad\(uDetailTex, \(vSfNear/g)?.length,2);
  assert.equal(code.match(/textureGrad\(uDetailTex, mUv/g)?.length,2);
  assert.match(code,/dfade > 0\.0 && a > 0\.0/);
  assert.match(code,/mfade > 0\.0 && a > 0\.0/);
  assert.ok(code.includes('smoothstep(80.0, 600.0, sfDist)'));
  assert.ok(code.includes('smoothstep(4000.0, 7000.0, sfDist)'));
  assert.ok(code.includes('if (woods > 0.0)'));
  assert.ok(code.includes('diffuseColor.rgb = mix(wcol, land, sfLandA)'));
  assert.equal(!!material.defines.SF_GROUND_FAR,deviceClass==='desktop');
  if (deviceClass==='desktop') assert.equal(material.defines.SF_GROUND_SUN,'vec2(0.6000,0.8000)');
  else assert.ok(!material.defines.SF_GROUND_SUN && !material.defines.SF_SNOW);
  const slots = u.uPhotoPage.value;
  assert.equal(slots.length,40);
  assert.equal(u.uWorldImages.value.image.depth,deviceClass==='desktop'?40:31);
  const m = 8192*1250+4096;
  const [left,right] = [-1,1].map(d=>{
    terrain.update({lon:32.5,lat:37.56,x:m+d*.01,z:-m+d*.01,altitudeM:1900},0);
    return u.uSfAnchor.value.clone();
  });
  assert.deepEqual(right.clone().sub(left).toArray(),[8192,8192]);
  // A fixed piece of soil must sample the same texel across an origin
  // change, including the rotated band used for trees and their shadows.
  const matrix = /const mat2 SF_R1 = mat2\(([^)]+)\)/.exec(code)[1].split(',').map(Number);
  const [a,b,c,d] = matrix;
  for (const scale of [23,97,430]) {
    const rotation = scale===430 ? 'SF_R1 * ' : '';
    assert.ok(code.includes(rotation+'vSfNear / '+scale+'.0 + fract('+rotation+'uSfAnchor / '+scale+'.0)'));
    const project = (x,z)=>rotation ? [a*x+c*z,b*x+d*z] : [x,z];
    const phase = anchor=>project(m-anchor.x,-m-anchor.y).map((v,i)=>{
      const offset = project(anchor.x,anchor.y)[i]/scale;
      return v/scale + (offset-Math.floor(offset));
    });
    for (const i of [0,1]) {
      const delta = phase(left)[i]-phase(right)[i];
      assert.ok(Math.abs(delta-Math.round(delta))<1e-9);
    }
  }
});

if (process.argv.includes('--webgl') || process.argv.includes('--ova')) {
  const { withWorldPage } = await import('../tools/qa/world-page.mjs');
  const { archiveRoute } = await import('../tools/qa/world-archive.mjs');
  test('field grain, colour, shade, water mask and minification on the game shader',async()=>{
    const result = await withWorldPage(page=>page.evaluate(async()=>{
      const { surfacePixels } = await import('/tests/world-surface-pixels.mjs');
      const {u,gl,camera,read,color,mean,diff,detail,neutral,dispose} = await surfacePixels();
      function sample(rgb,height=185) {
        camera.position.y = height;
        color(...rgb);
        u.uDetailTex.value = neutral;
        const base = read();
        u.uDetailTex.value = detail;
        const grain = read(), rgbMean = [0,1,2].map(k=>mean(grain,k));
        return {mean:rgbMean,change:diff(base,grain),still:diff(grain,read())};
      }
      const soil = [59,43,22];
      const result = {dry:sample(soil),green:sample([21,47,18]),light:sample([71,52,26]),
        muted:sample([21,23,22]),water:sample([2,6,100]),far:sample(soil,9500),error:gl.getError()};
      dispose();
      return result;
    }),{serve:archiveRoute()});
    assert.equal(result.error,0);
    for (const field of [result.dry,result.green,result.muted]) {
      assert.equal(field.still,0);
      assert.ok(field.change>0 && field.change<30);
    }
    assert.equal(result.water.change,0);
    assert.equal(result.far.change,0);
    assert.ok(result.dry.mean[0]-result.dry.mean[2]>.08*255);
    assert.ok(result.green.mean[1]-result.green.mean[0]>.04*255);
    assert.ok(result.light.mean[1]-result.dry.mean[1]>.145*.2*255);
  });

  if (process.argv.includes('--ova')) test('Konya Ovası at 1900 m, fixed camera and resolution',async()=>{
    const result = await withWorldPage(page=>page.evaluate(async()=>{
      const {worldScene} = await import('/tools/qa/world-scene.mjs');
      const {greatCircle} = await import('/src/maps/world/geo.js');
      const T = await import('three');
      const route = greatCircle({lat:37.544,lon:32.477},{lat:37.576,lon:32.523});
      const origin = route.at(route.distanceM*.5);
      const {camera,scene,renderer,settle,dispose,floor} = await worldScene({origin,altitude:1900,width:1280,height:720});
      camera.rotation.set(-.51,-origin.headingDeg*Math.PI/180,0,'YXZ');
      await settle((s,ms)=>s.loaded>=20 && !s.pending && s.cover && !s.coverRequests && s.dem && !s.warming && ms>3200);
      const u = floor.surveyPages, detail = u.uDetailTex.value;
      const neutral = new T.DataTexture(new Uint8Array([128,128,128,255]),1,1);
      neutral.needsUpdate = true;
      const gl = renderer.getContext();
      const frames = [neutral,detail].map(map=>{
        u.uDetailTex.value = map;
        renderer.render(scene,camera);
        const w = 250, h = 110, data = new Uint8Array(w*h*4);
        gl.readPixels(230,20,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
        const luma = i=>.23*data[i]+.68*data[i+1]+.09*data[i+2];
        let sum = 0;
        for (let i=4; i<data.length; i+=4) if (i%(4*w)) sum+=Math.abs(luma(i)-luma(i-4));
        return {contrast:sum/((w-1)*h),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
          image:renderer.domElement.toDataURL().split(',')[1]};
      });
      neutral.dispose();
      dispose();
      return frames;
    }),{viewport:{width:1280,height:720},serve:archiveRoute()});
    const { mkdir,writeFile } = await import('node:fs/promises');
    await mkdir('.cache/tek51',{recursive:true});
    for (const [i,name] of ['before','after'].entries()) {
      const {width,height,image} = result[i];
      assert.deepEqual([width,height],[1280,720]);
      await writeFile('.cache/tek51/field-'+name+'.png',Buffer.from(image,'base64'));
    }
    const [before,after] = result.map(f=>f.contrast);
    assert.ok(after>before*1.05 && after<before*1.8,[before,after].join(' / '));
  });
}
