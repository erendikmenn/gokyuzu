// CPU only. Exercise the actual atlas hooks, including the local mip.
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { ShaderLib, Vector3 } from 'three';
import { cityMaterialLayers, cityMaterialState } from '../src/world-sf/city_material.js';
import { cityMaterials } from '../src/maps/world/city-materials.js';
import { applyCityDaylight } from '../src/maps/world/city-daylight.js';
import { applyCityFoundation } from '../src/maps/world/city-foundation.js';
import { lampPower, twilightSky } from '../src/maps/world/twilight.js';
import { named } from '../src/maps/world/city-styles.js';

function compile(m) {
  const s={...ShaderLib.standard,uniforms:{}};
  m.onBeforeCompile(s);
  return {vertex:s.vertexShader,fragment:s.fragmentShader,defines:m.defines,
    uniforms:Object.keys(s.uniforms),key:m.customProgramCacheKey()};
}
const initial={...cityMaterialState};
const state=nightWin=>({nightWin,litSpread:true,winGain:1.02,streetBounce:nightWin});
const pair=b=>[b.material,b.materialFar];
const maps='#include <lights_fragment_maps>',end='#include <lights_fragment_end>';
let fragment;
for(const packed of [false,true]) {
  const base=cityMaterialLayers([],state(false),packed);
  const world=cityMaterialLayers([],state(false),packed);
  const keys=new Set();
  for(const [i,m] of pair(world).entries()) {
    const plain=compile(pair(base)[i]);
    applyCityFoundation(pair(base)[i]);
    applyCityFoundation(m);
    const native=compile(pair(base)[i]);
    assert.notEqual(native.key,plain.key,'the foundation has its own program');
    applyCityDaylight(m);
    const day=compile(m);
    keys.add(day.key);
    assert.notEqual(day.key,native.key,'concurrent native regions keep their own program');
    const block=day.fragment.split(maps)[1].split(end)[0].trim();
    assert.match(block,/NUM_SUN_LIGHTS > 0/);
    assert.doesNotMatch(block,/\b(?:texture\w*|uniform|varying|for|while|discard|reflectedLight|totalEmissiveRadiance)\b/);
    fragment??=block;
    assert.equal(block,fragment,'same response across layouts and LODs');
    assert.deepEqual({...day,key:native.key,fragment:day.fragment.replace('\n'+block+'\n','')},native,
      'only the incident light changes, ahead of the Standard BRDF');
    if(!packed)for(const daylight of [false,true]) {
      const city=cityMaterials({daylight},false,{});
      assert.deepEqual(compile(city.select(i===0)),day,'preview matches the full shader in both grades');
      city.dispose();
    }
  }
  assert.equal(keys.size,2);
  for(const b of [base,world])for(const m of [...pair(b),b.materialFarBatch])m.dispose();
}

// The global survey uses the native night shader with a higher gain on
// illuminated panes. At partial twilight only the reflected sky is added.
// The rest of the shader, defines and uniforms must remain identical.
for(const ctx of [{nightK:1},{nightK:.75},{nightK:.501},{nightK:.5},{nightK:.25},{nightK:.001},{renderer:{isWebGPURenderer:true}}]) {
  const night=ctx.nightK>0;
  const city=cityMaterials(ctx,night,{}),original=cityMaterialLayers([],state(night));
  for(const [i,m] of pair(original).entries()) {
    // The node materials know the native key only.
    if(!ctx.renderer)applyCityFoundation(m);
    const actual=compile(city.select(i===0)),reference=compile(m);
    if(night) {
      assert.equal(reference.defines.CITY_WIN_GAIN,'1.020');
      assert.equal(actual.defines.CITY_NIGHT_WIN,1);
      assert.equal(actual.defines.CITY_WIN_GAIN,'1.380');
      reference.defines={...reference.defines,CITY_WIN_GAIN:'1.380'};
      const power=lampPower(ctx.nightK);
      assert.equal(city.select(i===0).userData.uniforms.uCityNight.value,power);
      if(power<1) {
        const tag='#include <emissivemap_fragment>';
        const start=actual.fragment.indexOf(tag)+tag.length;
        const end=actual.fragment.indexOf('\n#ifdef CITY_NIGHT_WIN',start);
        const fill=actual.fragment.slice(start,end);
        assert.ok(fill.includes(twilightSky));
        assert.match(fill,/totalEmissiveRadiance.*1\.-dusk/);
        assert.doesNotMatch(fill,/\b(?:texture\w*|discard|for|while)\b/);
        reference.key+='-world-twilight';
        reference.uniforms.push('uTwilightSun');
        reference.fragment='uniform vec4 uTwilightSun;\n'+reference.fragment.replace(tag,tag+fill);
      }
    } else {
      assert.equal(actual.defines?.CITY_WIN_GAIN,undefined);
      assert.equal(actual.defines?.CITY_NIGHT_WIN,undefined);
    }
    assert.deepEqual(actual,reference);
    m.dispose();
  }
  original.materialFarBatch.dispose();
  city.dispose();
}
assert.deepEqual(cityMaterialState,initial);

// The incident light math is component-wise. Evaluate one linear channel
// of the injected block with three's own vector operations, without a
// second copy of the coefficients. This does not emulate the GPU or BRDF.
const body=fragment.replace(/^#.*$/gm,'').replace(/\b(?:float|vec3) /g,'const ')
  .replace('-geometryViewDir','geometryViewDir.clone().negate()');
const shade=runInNewContext(`({viewMatrix,nonPerturbedNormal,geometryNormal,geometryViewDir,
  material,cityMat,vFacade,sunLights,envMapIntensity,iblIrradiance,radiance})=>{
  ${body}
  return {diffuse:iblIrradiance,specular:radiance};
}`,{dot:(a,b)=>a.dot(b),reflect:(v,n)=>v.reflect(n),saturate:x=>Math.max(0,Math.min(1,x)),
  abs:Math.abs,max:Math.max,vec3:x=>x,pow2:x=>x*x,RECIPROCAL_PI:1/Math.PI});
const up=new Vector3(0,1,0),wall=new Vector3(0,0,1);
function sample({h=16,mask=1,roughness=.08,rayX=.6,rayY=.2,sunX=.75,sunZ=-.56,
  sky=.25,ground=.04,sun=2.2,face=wall,normal=face,roll=0}={}) {
  const rotate=v=>v.clone().normalize().applyAxisAngle(wall,roll);
  return shade({viewMatrix:[null,{xyz:rotate(up)}],nonPerturbedNormal:rotate(face),
    geometryNormal:rotate(normal),geometryViewDir:rotate(new Vector3(rayX,rayY,.75)),
    material:{roughness},cityMat:{b:mask},vFacade:{y:h},
    sunLights:[{direction:rotate(new Vector3(sunX,.35,sunZ)),color:sun}],
    envMapIntensity:1,iblIrradiance:sky,radiance:ground});
}

const pane=sample(),stone=sample({mask:0}),foot=sample({h:0}),low=sample({h:2});
assert.deepEqual({...sample({face:up,normal:wall})},{diffuse:.25,specular:.04},'roof with a perturbed normal');
assert.deepEqual({...sample({sun:0,sky:0,ground:0})},{diffuse:0,specular:0},'no emission');
assert.equal(sample({ground:2}).specular,2,'keep a bright PMREM glint');
assert.equal(sample({roughness:1}).specular,.04);
assert.equal(stone.specular,.04);
assert.equal(foot.specular,.04);
assert.ok(foot.diffuse<.25 && .25<low.diffuse && low.diffuse<pane.diffuse);
assert.ok(low.specular>foot.specular && low.specular<pane.specular);
assert.equal(pane.diffuse,stone.diffuse);
assert.ok(1.3*.25<stone.diffuse && stone.diffuse<2*.25);
assert.ok(.08<pane.specular && pane.specular<.25);
assert.ok(sample({mask:.1}).specular<pane.specular);
assert.ok(sample({sunZ:.56}).diffuse<stone.diffuse,'sun on the opposite wall');
const other=sample({rayX:-.6});
assert.ok(other.specular<pane.specular,'different reflection at the same grazing angle');
assert.equal(other.diffuse,pane.diffuse,'turning the camera does not relight stone');
assert.equal(sample({rayY:3}).specular,.04,'steep reflection sees the ground');
const half=sample({sky:.125,ground:.02,sun:1.1});
for(const k of ['diffuse','specular']) {
  assert.equal(half[k]*2,pane[k],'linear response to incident light');
  assert.ok(Math.abs(sample({roll:1.2})[k]-pane[k])<1e-12,'camera roll');
  assert.equal(sample({h:-2})[k],foot[k],'buried skirt');
}

// Exercise the actual roughness and partial window coverage of the local
// mip. A glazed curtain wall and punched stone must not become one finish.
const city=cityMaterials({},false,{});
const {data,width,height}=city.select(true).userData.uniforms.tCityMat.value.image;
function reflected(cell) {
  const count=width*height;
  let sum=0;
  for(let i=0;i<count;i++) {
    const p=4*(cell.index*count+i);
    sum+=sample({mask:data[p+2]/255,roughness:data[p+1]/255}).specular;
  }
  return sum/count;
}
const solid=reflected(named.blank_stucco),office=reflected(named.office_stone);
assert.ok(Math.abs(solid-.04)<1e-10 && office>solid);
assert.ok(reflected(named.glass_dark)>office && reflected(named.glass_blue)>office);
city.dispose();
console.log('PASS World city daylight, incident sky and reflected street, native, twilight and night isolation');
