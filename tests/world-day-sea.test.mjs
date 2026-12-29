// node tests/world-day-sea.test.mjs [--webgl]
import assert from 'node:assert/strict';
import test from 'node:test';
import { seaColours, glintGLSL } from '../src/world-sf/sea.js';
import { materialFixture } from './world-material-fixture.mjs';

test('the flight surface uses SF and Turkish sea colours, including through the date line', t=>{
  const { terrain,u,shader,material } = materialFixture(t);
  const sample = (lon,lat,dt=0)=>{
    terrain.update({lon,lat,altitudeM:300,x:0,z:0},dt);
    return ['Deep','Ocean','Shallow'].map(k=>u['uWater'+k].value.toArray());
  };
  const match = (actual,{deep,ocean,shallow})=>{
    for (const [i,colour] of [deep,ocean,shallow].entries())
      for (const [j,v] of colour.entries()) assert.ok(Math.abs(v-actual[i][j])<1e-9);
  };
  match(sample(-122.45,37.77),seaColours('sf'));
  match(sample(28.97,41.02),seaColours('ist'));
  match(sample(29.1,36.53),seaColours('tr',500000));
  assert.deepEqual(sample(179.99999,10),sample(-179.99999,10));
  let previous = sample(12,39);
  for (let lon=12.05;lon<30;lon+=.05) {
    const next = sample(lon,39);
    assert.ok(next.flat().every((v,i)=>Math.abs(v-previous.flat()[i])<.001));
    previous = next;
  }
  assert.equal(material.defines.SF_WATER,2);
  assert.equal(material.defines.WORLD_FLIGHT,1);
  assert.equal(shader.uniforms.uWaterOcean,u.uWaterOcean);
  const source = shader.fragmentShader;
  assert.ok(source.includes(glintGLSL('sfDist')));
  assert.ok(source.includes('vec3 shelfColor=mix(uWaterShallow,vec3(.015,.128,.125),.82*dEnc.b)'));
  assert.ok(source.includes('wcol = mix(shelfColor, deep'));
  assert.ok(source.includes('coastHint=clamp(1.-image.a,0.,1.)'));
  assert.ok(source.includes('sfLandA < 1.0'));
  assert.ok(source.includes('smoothstep(maxSlope, maxSlope * 1.8, faceSlope)'));
  assert.ok(!source.includes('texture2D(uImg, vSfUv)'));
});

test('native wave phase and time survive an origin change even with an unloaded overview', t=>{
  const { terrain,u,shader } = materialFixture(t);
  assert.equal(u.uWaveTex.value.image.width,1);
  assert.equal(u.uNight.value,0);
  const code = shader.fragmentShader;
  const samples = code.split('\n').filter(line=>line.includes('textureGrad(uWaveTex'));
  assert.equal(samples.filter(line=>/foamN|float sets/.test(line)).length,2);
  const rapids=samples.filter(line=>line.includes('drift*'));
  assert.equal(samples.length-rapids.length,8,'native ocean and surf samples');
  assert.equal(rapids.length,2,'two phases only on mapped bright rapids');
  assert.ok(rapids.every(line=>line.includes('uSfAnchor / 97.0')));
  assert.ok(samples.every(line=>line.includes('fract(') && line.includes('uSfAnchor')));
  assert.ok(code.includes('sfWaveSlope(vSfNear, sfDist, sfGx, sfGy)'));
  const p = {lon:179.999999,lat:10,altitudeM:1400,x:8192*1132+4096-.1,z:-4096-.1};
  terrain.update(p,.25);
  const first = u.uSfAnchor.value.clone();
  const phase = (x,a,w)=>(x-a)/w+(a/w-Math.floor(a/w));
  terrain.update({...p,lon:-179.999999,x:p.x+.2,z:p.z+.2},0);
  const second = u.uSfAnchor.value;
  assert.equal(u.uTime.value,.25);
  for (const k of ['x','y']) {
    assert.equal(second[k]-first[k],8192);
    for (const period of [2900,1100,67,23.3,241,7.9,31,610,97]) {
      const x = k==='x'?p.x:p.z;
      const shift = phase(x,first[k],period)-phase(x,second[k],period);
      assert.ok(Math.abs(shift-Math.round(shift))<1e-9);
    }
  }
  terrain.update(p,.125);
  assert.equal(u.uTime.value,.375);
});

if (process.argv.includes('--webgl')) test('day sea pixels on the game material',async()=>{
  const { withWorldPage } = await import('../tools/qa/world-page.mjs');
  const { archiveRoute } = await import('../tools/qa/world-archive.mjs');
  const result = await withWorldPage(page=>page.evaluate(async()=>{
    const { surfacePixels } = await import('/tests/world-surface-pixels.mjs');
    const {u,gl,scene,camera,read,color,texture,mean,diff,dispose} = await surfacePixels();
    color(2,6,100);
    const deep = read(), still = diff(deep,read());
    camera.position.x += .015;
    const drift = diff(deep,read());
    camera.position.x -= .015;
    u.uTime.value += .3;
    const waves = read();
    const scale = u.uWaveScale.value;
    u.uWaveScale.value = 0;
    const flat = read();
    u.uWaveScale.value = scale;
    // The World depth input carries a coast field. Paint wet cells in
    // the real slot layout and hold the source photo and waves fixed.
    const {DataArrayTexture}=await import('three');
    const side=u.uCoverSide.value,{x,y}=u.uCoverAnchor.value;
    const bytes=new Uint8Array(4*4*side*side*4);
    for(let i=2;i<bytes.length;i+=4)bytes[i]=255;
    const wet=new DataArrayTexture(bytes,4,4,side*side);
    wet.needsUpdate=true;
    const slots=u.uCoverSlots.value;
    let sun;
    scene.traverse(o=>{if(o.material?.uniforms===u)sun=o.material.userData.uniforms.uShelfSolar;});
    const cover=u.uCoverMap.value,depth=u.uDepthTex.value,solar=sun.value;
    u.uCoverMap.value=wet;
    sun.value=.7;
    const r=Math.floor(side/2);
    for(let j=y-r;j<=y+r;j++)for(let i=x-r;i<=x+r;i++){
      const slot=(i+u.uSlotShift.value)%side+side*(j%side);
      slots[slot].set(i,j,1,2);
    }
    u.uDepthTex.value=texture([0,0,0]);
    const offshore=read();
    u.uDepthTex.value=texture([255,0,0]);
    const shoal = read();
    sun.value=-.09;
    const dusk=read();
    sun.value=solar;
    u.uDepthTex.value=depth;
    u.uCoverMap.value=cover;
    for(const s of slots)s.set(-1,-1,0,0);
    wet.dispose();
    color(1,3,65);
    const bleed = diff(waves,read());
    camera.rotation.x = -.52;
    const rim = read();
    scene.traverse(o=>{ if (o.isDirectionalLight || o.isSunLight) o.intensity=0; });
    const shade = read();
    const result = {error:gl.getError(),still,drift,bleed,contrast:diff(waves,flat),motion:diff(deep,waves),
      deep:mean(waves,1),shoal:mean(shoal,1),offshore:mean(offshore,1),dusk:diff(offshore,dusk),
      rim:mean(rim,2),blue:mean(waves,2),sun:diff(rim,shade)};
    dispose();
    return result;
  }),{serve:archiveRoute()});
  assert.equal(result.error,0);
  assert.equal(result.still,0);
  assert.ok(result.bleed<1 && result.drift<3);
  assert.ok(result.contrast>0 && result.contrast<90 && result.motion>0);
  assert.ok(result.shoal>result.offshore && result.dusk<1,JSON.stringify(result));
  assert.ok(result.shoal>result.deep && result.rim>result.blue && result.sun>0,JSON.stringify(result));
});
