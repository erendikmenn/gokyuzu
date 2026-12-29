// CPU only. Assemble the flight shader with Three's real chunks, including
// the far-origin rewrite that runs *after* the survey hook.
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { flightMaterial } from '../src/maps/world/survey-material.js';
import { metres } from '../src/maps/world/precision.js';
import { snowHeight } from '../src/maps/world/survey-terrain.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { shadeGround } from '../src/world-sf/cloud-ground.js';
import { surveyFiles } from '../tools/qa/world-survey-files.mjs';
import { materialFixture } from './world-material-fixture.mjs';

function compile(material) {
  const shader={...T.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  return shader;
}
function build(ctx={},shared=createTerrainShared({rootMinX:0,rootMinZ:0})) {
  shared.uSfAnchor??={value:new T.Vector2()};
  const material=flightMaterial(ctx,shared);
  const shader=compile(material);
  material.dispose();
  return {...shader,key:material.customProgramCacheKey()};
}
const desktop={id:'high',deviceClass:'desktop',water:'high'};
const {vertexShader:vert,fragmentShader:frag}=build({quality:desktop});

test('only the daylight flight program opts in, including live preset changes', t=>{
  const ctx={quality:desktop,daylight:true,nightK:0};
  const {material,shader,u}=materialFixture(t);
  const key=material.customProgramCacheKey();
  assert.equal(material.name,'sf-terrain');
  assert.equal(material.defines.WORLD_FLIGHT,1);
  assert.match(shader.fragmentShader,/float slopeReach\(/);
  assert.equal(shader.uniforms.uDetailTex,u.uDetailTex);
  assert.equal(shader.uniforms.uPeak,u.uPeak);
  const initial={...terrainMaterialState};
  const native=createTerrainMaterial(createTerrainShared({rootMinX:0,rootMinZ:0}),{});
  t.after(()=>native.dispose());
  const sf=compile(native);
  assert.doesNotMatch(sf.vertexShader+sf.fragmentShader,/slopeReach|vSlopeTilt/);
  for(const quality of [{...desktop,id:'low'},{water:'simple'},
      ...['phone','tablet','entry','software'].map(deviceClass=>({...desktop,deviceClass}))]) {
    const sh=build({...ctx,quality});
    assert.doesNotMatch(sh.vertexShader+sh.fragmentShader,/slopeReach|vSlopeTilt|slopeGeo/);
  }
  for(const night of [{night:true},{nightK:1},{nightK:.1}])
    assert.doesNotMatch(build({...ctx,...night}).fragmentShader,/slopeReach/);
  assert.match(frag,/float slopeReach\(/,'classic daytime');
  const previous=globalThis.location;
  let off;
  try {
    globalThis.location={search:'?map=world&worldSlope=0'};
    off=build(ctx,u);
  } finally {
    if(previous===undefined)delete globalThis.location;
    else globalThis.location=previous;
  }
  assert.notEqual(off.key,key);
  assert.doesNotMatch(off.vertexShader+off.fragmentShader,/slopeReach|vSlopeTilt/);
  const live=flightMaterial(ctx,u);
  t.after(()=>live.dispose());
  const version=live.version;
  live.onBeforeRender();
  assert.equal(live.version,version);
  ctx.quality={...desktop,id:'low'};
  live.onBeforeRender();
  assert.equal(live.version,version+1);
  assert.equal(live.customProgramCacheKey(),off.key);
  assert.equal(compile(live).fragmentShader,off.fragmentShader);
  ctx.quality=desktop;
  live.onBeforeRender();
  assert.equal(live.customProgramCacheKey(),key);
  assert.equal(compile(live).fragmentShader,shader.fragmentShader);
  assert.deepEqual(terrainMaterialState,initial);
});

test('the flight patch preserves the DEM, mask, native water, shadows and shader budget', t=>{
  const before=terrainMaterialState.clouds;
  t.after(()=>{terrainMaterialState.clouds=before;});
  shadeGround(new T.Group(),{texture:null,at:new T.Vector4()},new T.Vector3(-.9,.4,.2));
  const base=build({quality:{...desktop,id:'low'}}), next=build({quality:desktop});
  const v=next.vertexShader,f=next.fragmentShader;
  assert.deepEqual(Object.keys(next.uniforms),Object.keys(base.uniforms));
  assert.equal(v.replace(/varying vec3 vSlopeTilt;\nfloat slopeTilt\([^}]+}\n\n/,'')
    .replace('\nvSlopeTilt.y=0.;','').replace(/\n +vSlopeTilt\.y=slopeTilt[^;]+;/,'')
    .replace('\nvSlopeTilt.xz=vTerrainNormal.xz/scale;',''),base.vertexShader);
  assert.match(v,/textureLod\(uPeak,st,0\.\);\s+vSlopeTilt\.y=slopeTilt\(vTerrainNormal\.y,code\.b\)/);
  assert.match(v,/vGroundOffset = p\.xz;\nvSlopeTilt\.xz=vTerrainNormal\.xz\/scale;/);
  for(const s of [v,f])assert.equal(s.match(/varying vec3 vSlopeTilt;/g)?.length,1);
  const samples=s=>s.match(/(?:texture\w*|texelFetch)\(\w+/g);
  const delta=s=>samples(s).filter(x=>x==='textureGrad(uDetailTex').length;
  assert.equal(delta(f)-delta(base.fragmentShader),2);
  const other=s=>samples(s).filter(x=>!x.endsWith('(uDetailTex'));
  assert.deepEqual(other(f),other(base.fragmentShader));
  const water=s=>s.slice(s.indexOf('vec3 wcol ='),s.indexOf('#include <normal_fragment_begin>'));
  assert.ok(water(f).includes('sfWaveSlope(vSfNear'));
  assert.equal(water(f),water(base.fragmentShader));
  const masks=s=>s.match(/^ *(?:image\.a|sfLandA|float snow |float bare |.*sfSnow =).*$/gm);
  assert.deepEqual(masks(f),masks(base.fragmentShader));
  assert.match(f,/min\(img\.a,sfLandA\)>=1\..*slopeOpen>0\./);
  assert.match(f,/uNight<\.5 && uDebug<\.5 && textureSize\(uDetailTex,0\)\.x>1/);
  assert.match(f,/if\(slopeWeight<1\.\)st=mix\(textureGrad\(uDetailTex, q,/);
  assert.match(f,/if\(slopeWeight<1\.\)rip=mix\(textureGrad/);
  let at=-1;
  for(const marker of ['vec2 geo=relativeUV(vGroundOffset)','slopeGeo=geo-',
      'dFdx(slopeGeo)','dFdy(-vViewPosition)','if(sfDist<7800.',
      'if(slopeWeight>0.)','bed=textureGrad','bendDx=dFdx(bend)','if(fine>0.)','joint=(textureGrad',
      'sfSnow = snow *','dFdx(relief)','if(slopeWeight>0.)','slopeDelta=slopeWeight*',
      '#include <normal_fragment_maps>','normal=normalize(normal+slopeDelta)',
      'normal = normalize(mix(wn','vec3 geometryNormal = normal','sfCloudOpen( vSfWorld )']) {
    at=f.indexOf(marker,at+1);
    assert.ok(at>=0,marker);
  }
  const cuts=f.slice(f.indexOf('const mat2 bedding'),f.indexOf('#ifdef SF_SNOW'));
  assert.doesNotMatch(cuts,/uTime|vSfWorld|vSfNear|cameraPosition|vSfUv|fract\(/);
  assert.match(cuts,/joints\*rockDx\+bendDx,joints\*rockDy\+bendDy/);
  const body=f.slice(f.indexOf('vec2 rockDx='),f.indexOf('vec3 wcol ='));
  let depth=0,derivatives=0;
  for(const [token] of body.matchAll(/[{}]|dFd[xy]\(/g)) {
    if(token==='{')depth++;
    else if(token==='}')depth--;
    else {assert.equal(depth,0,'uniform derivative flow');derivatives++;}
  }
  assert.equal(derivatives,8);
  assert.equal(depth,0);
});

// Evaluate the scalar functions emitted by the production material.
function scalar(source,name) {
  const [,params,body]=new RegExp('float '+name+'\\(([^)]*)\\)\\s*\\{([^}]+)\\}').exec(source);
  return new Function('smoothstep','clamp','max',params.replace(/(?:float|vec4) /g,''),
    body.replace(/float /g,'const ')).bind(null,(a,b,t)=>T.MathUtils.smoothstep(t,a,b),T.MathUtils.clamp,Math.max);
}
const reach=scalar(frag,'slopeReach'),fine=scalar(frag,'slopeFine');
const tilt=scalar(vert,'slopeTilt'),ground=scalar(frag,'slopeGround');

test('selective dry slopes and softer snow grades taper before the horizon and at grazing angles',()=>{
  const empty={r:0,g:0,b:0,a:1};
  assert.equal(ground(empty,1,0),1);
  assert.equal(ground(empty,1,1),0);
  for(const feature of [{r:.08},{g:.2},{b:1},{a:.91}]) {
    const sample={...empty,...feature};
    for(const t of [0,.125,.5,1])assert.equal(ground(sample,t,0),1-t);
  }
  const gain=(m,span=2,y=2400,grade=.21,green=0)=>reach(m,span,y,grade,3000,green);
  assert.equal(gain(900,1,420),0,'low coast');
  assert.equal(gain(500,1,4300,0),0,'levelled high runway');
  assert.equal(gain(500,1,2200,.01),0,'shallow dry ground');
  assert.ok(gain(500,1,3500,.01)>.2,'gentle snowfield');
  assert.equal(gain(2000),1);
  assert.ok(gain(1500,1,2400,.21,1)<.25,'green slopes');
  for(const [fn,end] of [[x=>gain(x),7800],[x=>fine(x,1),4600],
      [x=>gain(500,x),20],[x=>fine(500,x),9]]) {
    let previous=1;
    for(let i=0;i<=2000;i++){
      const v=fn(i*end/2000);
      assert.ok(v<=previous && v>=0 && previous-v<.003);
      previous=v;
    }
    assert.equal(previous,0);
    assert.equal(fn(end*10),0);
  }
  for(let i=0;i<=100;i++){
    const up=i/100;
    assert.equal(tilt(up,up),0);
    for(const measured of [0,.12,.55,.97,1]){
      const delta=tilt(up,measured);
      assert.ok(delta>=-.32 && delta<=.42 && (up-measured)*delta>=0);
    }
  }
});

test('folded stone, smoother snow and bounded slopes at grazing incidence',()=>{
  const height=/fracture=abs\([^;]+;\s+relief\.x=[^;]+;\s+relief\.y=[^;]+;/.exec(frag)[0];
  const surface=new Function('abs','bed','joint','fine','const relief={}; let '+height+' return relief;')
    .bind(null,Math.abs);
  const zero={r:0,g:0,b:0};
  for(const v of [.02,.1,.2,.4]){
    const left=surface({...zero,g:-v},zero,1),right=surface({...zero,g:v},zero,1);
    assert.equal(left.x,right.x,'a fissure has a lit side and a return face');
    assert.equal(left.y,-right.y,'the drift continues across the cleft');
    assert.ok(right.x>right.y && right.y>0);
    const chip=surface({...zero,r:v},zero,1);
    assert.ok(chip.x>0 && chip.y===0);
    assert.deepEqual(surface({...zero,r:v},zero,0),{x:0,y:0});
  }
  const [,scale]=/grad\*=inversesqrt\(([^;]+)\);/.exec(frag);
  const damp=new Function('mix','dot','grad','sfSnow','return grad/Math.sqrt('+scale+')')
    .bind(null,T.MathUtils.lerp,(a,b)=>a*b);
  for(const x of [1e-5,.02,.13,.5,2,100,1e5]){
    assert.ok(damp(x,1)<damp(x,0) && damp(x,0)<=x);
    assert.ok(damp(x,0)<.36 && damp(x,1)<=.125);
  }
});

const maps=[...frag.matchAll(/const mat2 (?:bedding|joints)=mat2\(([^)]+)\)/g)]
  .map(m=>m[1].split(',').map(Number));
const trace=Number(/slopeGeo=geo-([.\d]+)\*vSlopeTilt\.xz;/.exec(frag)[1]);

test('both projections trace the DEM uphill without a preferred compass direction',()=>{
  assert.match(vert,/vec2 scale = vec2\(max\(\.08,uGeoBasis\.x\),1\.\);/);
  assert.match(frag,/bedding\*slopeGeo,bedding\*rockDx,bedding\*rockDy/);
  assert.match(frag,/vec2 cut=joints\*slopeGeo\+bend;/);
  assert.ok(trace*metres>10 && trace*metres<20);
  for(const lat of [0,32,46,65,-72])for(const angle of [0,.43,1.3,3.5,5.7]){
    const cos=Math.cos(lat*Math.PI/180);
    const normal=new T.Vector3(Math.cos(angle),1,Math.sin(angle)).normalize();
    const dx=-trace*normal.x/cos,dz=-trace*normal.z;
    const offset=new T.Vector2(dx*cos,dz).multiplyScalar(metres);
    assert.ok(offset.dot(new T.Vector2(normal.x,normal.z))<0);
    assert.ok(Math.abs(offset.length()-trace*metres/Math.SQRT2)<1e-9);
  }
  // Orthogonal cuts in metres near the two Alpine surveys. A strongly
  // sheared footprint imprints one diagonal even on unrelated slopes.
  for(const [a,b,c,d] of maps){
    const east=new T.Vector2(a,b).divideScalar(Math.cos(46*Math.PI/180));
    const south=new T.Vector2(c,d);
    assert.ok(Math.abs(east.length()/south.length()-1)<.15);
    assert.ok(Math.abs(east.normalize().dot(south.normalize()))<.04);
  }
});

test('geographic phase survives a degree carry, the date line and a new 8 km origin',t=>{
  const {terrain,u}=materialFixture(t);
  assert.equal(maps.length,2);
  const rows=maps.flatMap(([a,b,c,d])=>[[a,c],[b,d]]);
  assert.ok(rows.flat().every(Number.isInteger));
  // If all four dot products are integers, every 2x2 minor times
  // the translation is integral. Coprime minors rule out a shared
  // sub-degree translation of the two unwarped coordinate systems.
  const minors=rows.flatMap(([x,y],i)=>rows.slice(i+1).map(([a,b])=>x*b-y*a));
  const gcd=(a,b)=>b?gcd(b,a%b):Math.abs(a);
  assert.equal(minors.reduce(gcd),1);
  const f=Math.fround;
  let worst=0;
  for(const [lon,lat] of [[8,46],[180,-33],[-180,65],[-71,-32]]) {
    const phase=direction=>{
      const x=8192*1400+4096+direction*.1;
      let lng=lon+direction*.000001;
      if(lng>180)lng-=360;
      if(lng< -180)lng+=360;
      const p={lon:lng,lat:lat-direction*.000001,x,z:-x,altitudeM:4600};
      terrain.update(p,0);
      const [a,b]=u.uGeoLocal.value.toArray().map(f);
      // A fixed geodetic point, expressed as the angular displacement
      // from either camera. Quantize the residual and each multiply.
      const east=f(a+f(.014-direction*.000001)),south=f(b+f(-.009-direction*.000001));
      const cos=f(u.uGeoBasis.value.x);
      const uv=[[0,0],[.56,-.42],[-.31,.82]].flatMap(([nx,nz])=>{
        const s=f(east-f(trace*f(nx/cos))),t=f(south-f(trace*nz));
        return rows.map(([x,y])=>f(f(x*s)+f(y*t)));
      });
      return {anchor:u.uSfAnchor.value.x,uv};
    };
    const left=phase(-1),right=phase(1);
    assert.equal(right.anchor-left.anchor,8192);
    for(let k=0;k<left.uv.length;k++){
      const delta=left.uv[k]-right.uv[k];
      worst=Math.max(worst,512*Math.abs(delta-Math.round(delta)));
    }
  }
  assert.ok(worst<.05,'512-wide phase error in texels '+worst);
  t.diagnostic('Maximum phase mismatch on flat and sloping ground '+worst+' texels');
});

// Optional, read-only Copernicus archive. At the centres of 30 m texels,
// compare with independent central differences of the packed RG elevations.
// Isolate the inclination correction at resolved, dry points. No rendered
// pixel or GPU timing is inferred from this normal or the Lambert cosine.
const archive='.cache/simge51/map.json';
test('surveyed inclination improves normals and directional light on two real DEMs',
  {skip:!existsSync(archive)},async t=>{
  const {index,read}=await surveyFiles([archive]);
  for(const [name,lon,lat,radius,alt] of [['ice',8.139,46.534,.19,5180],['alps',6.91,45.94,.226,5500]]) {
    const col=Math.floor(lon+180),row=Math.floor(90-lat);
    const peak=index['peaks/'+name+'.gz'],page=index['v1/dem/'+col+'/'+row+'.gz'];
    if(!peak||!page)return t.skip('local summit or 90 m page unavailable');
    const pixels=gunzipSync(read(peak),{maxOutputLength:2048*2048*4});
    const bytes=gunzipSync(read(page),{maxOutputLength:1200*1200*2});
    const dem=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
    const n=pixels.length/4,w=Math.sqrt(n),cos=Math.cos(lat*Math.PI/180);
    assert.equal(dem.length,1200*1200);
    assert.ok(Number.isInteger(w) && Math.abs(w-radius*7200)<1);
    const height=i=>pixels[i]*256+pixels[i+n]-500;
    const coarse=i=>T.DataUtils.fromHalfFloat(dem[i]);
    const step=2*radius*metres/w;
    const light=[new T.Vector3(-.9,.43,.25),new T.Vector3(.32,.55,-.9)].map(v=>v.normalize());
    const loss=(a,b)=>light.reduce((d,l)=>d+Math.abs(Math.max(0,l.dot(a))-Math.max(0,l.dot(b))),0);
    let count=0,normal=0,adjusted=0,sun=0,lit=0;
    for(let y=2;y<w-2;y+=4)for(let x=2;x<w-2;x+=4) {
      const dx=x+.5-w/2,dz=y+.5-w/2;
      const horizontal=step*Math.hypot(dx*cos,dz);
      if(horizontal>5800)continue;
      const u=(lon+180-col+dx*2*radius/w)*1200,v=(90-lat-row+dz*2*radius/w)*1200;
      if(u<1||u>=1198||v<1||v>=1198)continue;
      const p=Math.floor(v)*1200+Math.floor(u),s=u%1,h=v%1;
      const sample=i=>(coarse(i)*(1-s)+coarse(i+1)*s)*(1-h)+(coarse(i+1200)*(1-s)+coarse(i+1201)*s)*h;
      const a=new T.Vector3((sample(p-1)-sample(p+1))/cos,2*metres/1200,sample(p-1200)-sample(p+1200)).normalize();
      const k=y*w+x;
      const ref=new T.Vector3((height(k-1)-height(k+1))/cos,2*step,height(k-w)-height(k+w)).normalize();
      const range=Math.hypot(horizontal,alt-height(k));
      const gain=reach(range,3,height(k),1-a.y,snowHeight(lat),0);
      const change=gain*tilt(a.y,pixels[k+2*n]/255);
      const b=new T.Vector3(a.x*(1+change),a.y,a.z*(1+change)).normalize();
      normal+=a.angleTo(ref);adjusted+=b.angleTo(ref);
      sun+=loss(a,ref);lit+=loss(b,ref);
      count++;
    }
    assert.ok(count>5000 && adjusted<normal*.95 && lit<sun*.95,name);
    const degrees=sum=>(sum/count*180/Math.PI).toFixed(3);
    t.diagnostic(name+' '+count+' samples, mean normal error '+degrees(normal)+' to '+degrees(adjusted)+
      ' degrees, mean absolute cosine error '+(sun/(2*count)).toFixed(4)+' to '+(lit/(2*count)).toFixed(4));
  }
});
