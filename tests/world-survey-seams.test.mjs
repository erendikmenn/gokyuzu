// CPU checks on the scalar GLSL shared by the aerial and MVT page tables.
// Test the weight of the actual page, independently of its RGB/land mask.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ShaderLib } from 'three';
import { createTerrainShared } from '../src/world-sf/terrain-material.js';
import { flightMaterial } from '../src/maps/world/survey-material.js';
import { coverShader } from '../src/maps/world/cover.js';
import { coverTile } from '../src/maps/world/survey-cover.js';
import { photoSlot } from '../src/maps/world/photo-window.js';
import { photoSamples } from '../src/maps/world/surface-samples.js';
import { surveyFiles } from '../tools/qa/world-survey-files.mjs';

const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
// With the fourth page absent, factoring the two direct sides separately
// used to give full strength on one side of a join and half on the other.
const previous=(here,x,y,u,v)=>here*mix(x,1,u)*mix(y,1,v);
assert.equal(previous(1,1,1,0,.5)-previous(1,1,0,0,.5),.5);
const source=/float surveyJoin\(([^)]*)\)\s*\{([^}]+)\}/.exec(coverShader);
assert.ok(source,'the two samplers need one four-way coverage rule');
const join=new Function('mix','min',source[1].replace(/(?:float|vec2) /g,''),
  source[2].replace(/float /g,'const ')).bind(null,mix,Math.min);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b);
let checks=0;
for(const a of [0,.22,.71,1])for(const b of [0,.17,.88,1])
  for(const c of [0,.33,.6,1])for(const d of [0,.1,.76,1]) {
    close(join(a,b,c,d,{x:0,y:0}),Math.min(a,b,c,d));
    for(let i=0;i<=32;i++) {
      const t=smooth(i/32);
      close(join(a,b,c,d,{x:0,y:t}),join(b,a,d,c,{x:0,y:t}));
      close(join(a,b,c,d,{x:t,y:0}),join(c,d,a,b,{x:t,y:0}));
      close(join(a,b,c,d,{x:1,y:t}),mix(Math.min(a,c),a,t));
      close(join(a,b,c,d,{x:t,y:1}),mix(Math.min(a,b),a,t));
      const w=join(a,b,c,d,{x:t,y:1-t});
      assert.ok(w>=0 && w<=a+1e-12);
      checks++;
    }
  }
for(let i=0;i<=24;i++)for(let j=0;j<=24;j++){
  const x=smooth(i/24),y=smooth(j/24);
  close(join(1,1,1,1,{x,y}),1);
  close(join(1,1,1,0,{x,y}),1-(1-x)*(1-y));
  close(join(1,0,0,1,{x,y}),x*y);
  close(join(1,0,1,0,{x,y}),x);
}
assert.match(coverShader,/coverOpacity\(idx\+dir\)/);
assert.match(photoSamples,/photoOpacity\(tile\+dir/);
// Exercise the actual tag rejection, including a stale page at the same
// modulo slot, and two ready images with incompatible alpha conventions.
const [,body]=/float photoOpacity\([^)]+\)\s*\{([^}]+)\}/.exec(photoSamples);
const pages=[];
const opacity=new Function('uPhotoPage','surveyIndex','wrapCell','notEqual','any','smoothstep',
  'neighbour','n','first','kind',body.replace(/vec[24] /g,'const ')).bind(null,
  pages,(k,first)=>photoSlot(k.x,k.y,first),
  (p,n)=>({x:(p.x+n*360)%(n*360),y:p.y}),
  (a,b)=>a.x!==b.x||a.y!==b.y,d=>d,(a,b,t)=>smooth(t));
for(const [n,first] of [[1,0],[4,9],[20,18],[50,31]]) {
  const p={x:-1,y:3};
  const cell=pages[photoSlot(360*n-1,3,first)]={xy:{x:n*360-1,y:3},z:.2,w:2};
  close(opacity(p,n,first,2),smooth(.2));
  cell.z=1;
  close(opacity(p,n,first,2),1);
  close(opacity(p,n,first,1),0);
  close(opacity(p,n,first,0),0);
  cell.xy.x-=3;
  close(opacity(p,n,first,2),0);
}
for(const [shader,name] of [[coverShader,'uCoverMap'],[photoSamples,'uWorldImages']]) {
  assert.match(shader,/=[ ]*surveyJoin\(/);
  // Retain one unconditional lookup. The globe may also sample the far
  // side of the linear footprint when that footprint actually straddles a page.
  const taps=source=>source.split('\n').filter(line=>line.includes('textureLod('+name)).length;
  const regional=shader.replace(/#ifdef WORLD_FLIGHT[^]*?#endif/g,'');
  assert.equal(taps(regional),1,'regional and vector lookups stay single-tap');
  const atlas=shader.split('vec4 atlasTexel(')[1]?.split('#endif')[0] || '';
  assert.equal(taps(atlas),shader===photoSamples?1:0,'one overview lookup per valid ring slot');
  assert.equal(taps(shader)-taps(atlas),shader===photoSamples?2:1);
  assert.doesNotMatch(regional,/atlasTexel\(/);
  assert.doesNotMatch(regional,/edgeTexel\(/);
  assert.doesNotMatch(shader,/texelFetch\(|textureGrad\(|texture2D\(/);
}
assert.equal(photoSamples.match(/atlasTexel\(/g)?.length,5,'one overview helper, home and three neighbours');
assert.equal(photoSamples.match(/edgeTexel\(/g)?.length,4,'one helper and at most three neighbours');
assert.match(photoSamples,/if\(tag\.w>1\.5 && opacity>0\.\)/);
assert.match(photoSamples,/if\(tap\.x>0\. && x>0\. && diagonal>0\.\)/);
console.log('PASS',checks,'four-way survey joins, partial ages, diagonal gaps, complete and isolated pages');

// Optional Sydney extract © OpenStreetMap contributors, OpenFreeMap, ODbL.
// A pond, a secondary road and a wood actually cross the same z14 edge.
// Compare both sides at the same ordinate, not just at the corner itself.
const path='.cache/simge51/map.json';
if(existsSync(path)) {
  const {read,index}=await surveyFiles([path]);
  const [w,e,s,se]=['15073-9833','15074-9833','15073-9834','15074-9834'].map(key=>index['osm/'+key]);
  if(w && e && s && !se) {
    function crossing(row,direction,layer,kind) {
      const data=gunzipSync(read(row),{maxOutputLength:6000000});
      const l=coverTile(data).layers[layer],edge=direction*l.extent;
      const result=[];
      for(let i=0;i<l.length;i++){
        const f=l.feature(i);
        if(f.properties.class!==kind)continue;
        for(const ring of f.loadGeometry())for(let j=1;j<ring.length;j++){
          const a=ring[j-1],b=ring[j];
          if((a.x>edge)===(b.x>edge))continue;
          result.push((a.y+(edge-a.x)*(b.y-a.y)/(b.x-a.x))/l.extent);
        }
      }
      return result;
    }
    for(const [layer,kind] of [['water','pond'],['landcover','wood'],['transportation','secondary']]) {
      const right=crossing(e,0,layer,kind);
      const y=crossing(w,1,layer,kind).find(t=>t>.82 && t<1 && right.some(b=>Math.abs(b-t)<1/2048));
      assert.ok(y,kind+' spans both surveys');
      const inward={x:0,y:smooth((1-y)/.43)};
      assert.ok(previous(1,1,1,0,inward.y)-previous(1,1,0,0,inward.y)>.5);
      close(join(1,1,1,0,inward),join(1,1,0,1,inward));
    }
    console.log('PASS Sydney buffered pond, wood and road across the missing south-east corner');
  }
}

// At 30° N a 4/° boundary and a 20/° boundary coincide. If the two
// surveys end together their old fades compound over the shorter band.
// Measure the transfer of weight, not an invented rendered brightness.
const scale=/edge\s*\*=\s*([^;]+);/.exec(photoSamples);
assert.ok(scale,'use the coverage of the preceding photo, separate from its water mask');
const edgeScale=new Function('mix','parent','return '+scale[1]).bind(null,mix);
assert.equal(edgeScale(1),1);
const [,radius]=photoSamples.match(/if\(min\(edge.x,edge.y\)<([.\d]+)\)/);
const falloff=(metres,n,parent)=>smooth(Math.min(1,metres*n/111195*edgeScale(parent)/radius));
let oldPeak=0,peak=0,lastOld=0,last=0;
for(let m=0;m<=1600;m++){
  const medium=falloff(m,4,1),original=falloff(m,20,1),fine=falloff(m,20,medium);
  const old=mix(medium,1,original),weight=mix(medium,1,fine);
  assert.ok(weight>=last && weight<=old+1e-12);
  oldPeak=Math.max(oldPeak,old-lastOld);
  peak=Math.max(peak,weight-last);
  lastOld=old;last=weight;
  // A covered neighbour retains every texel even above an absent parent.
  close(join(1,1,1,1,{x:fine,y:fine}),1);
  close(falloff(m,20,1),smooth(Math.min(1,m*20/111195/.105)));
}
assert.equal(last,1);
assert.ok(peak<.75*oldPeak);
assert.equal(falloff(1200,20,0),1,'bounded exposure of isolated aerial pages');
assert.match(photoSamples,/float parent=support;\s+support=0\.;\s+if \(weight<=\.0\) return under;/);
const material=flightMaterial({daylight:true,quality:{deviceClass:'desktop'}},
  createTerrainShared({rootMinX:0,rootMinZ:0}));
const shader={...ShaderLib.standard,uniforms:{}};
material.onBeforeCompile(shader);
const fragment=shader.fragmentShader;
assert.equal(material.defines.WORLD_FLIGHT,1);
assert.ok(fragment.indexOf('float surveyJoin(')<fragment.indexOf('vec4 photoLayer('));
assert.deepEqual([...fragment.matchAll(/image=photoLayer\(image,geo,(\d+)\..*,support\);/g)].map(m=>+m[1]),[4,20,50]);
assert.match(fragment,/image=blendSurvey\(image,legacyLand\(rgb,true\)/);
assert.match(fragment,/image=atlasLayer\(image,geo,reach\);/);
assert.ok(fragment.indexOf('image=atlasLayer(')<fragment.indexOf('image=photoLayer('));
material.dispose();
console.log('PASS coincident survey gaps, peak share change per metre',oldPeak,peak);

// node tests/world-survey-seams.test.mjs --webgl
// Sample the production shader at the date line. Colour the four touching
// quadrants, leaving all *opposite* edges black to catch flipped coordinates.
if(process.argv.includes('--webgl')) {
  const {withWorldPage}=await import('../tools/qa/world-page.mjs');
  const {geoGLSL}=await import('../src/maps/world/precision.js');
  const result=await withWorldPage(page=>page.evaluate(({src,geo,join,slots})=>{
    const gl=document.createElement('canvas').getContext('webgl2');
    const program=gl.createProgram();
    function attach(kind,body) {
      const sh=gl.createShader(kind);
      gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+body);
      gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);
    }
    attach(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}');
    attach(gl.FRAGMENT_SHADER,`
#define WORLD_FLIGHT
uniform highp sampler2DArray uWorldImages;
uniform vec4 uPhotoPage[40], uCityBasis;
uniform vec2 uLagoonOrigin, point;
uniform float level;
uniform int first;
uniform bool tint;
out vec4 colour;
float reads=0.;
vec4 counted(highp sampler2DArray images,vec3 at,float lod) {
  reads+=1.;
  return textureLod(images,at,lod);
}
${geo}
${join}
${src.replaceAll('textureLod(uWorldImages,','counted(uWorldImages,')}
void main() {
  vec4 ground=vec4(.8,.2,0.,1.);
  vec4 value=first==27 ? atlasLayer(ground,point/level,1.)
                       : photoLayer(ground,point/level,level,first,1.);
  colour=tint ? vec4(waterTint,value.a,explicitCoast,reads*.2)
              : vec4(value.rg,value.a,reads*.2);
}`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.disable(gl.DITHER);
    const uniform=name=>gl.getUniformLocation(program,name);
    const maps=gl.TEXTURE_2D_ARRAY;
    gl.bindTexture(maps,gl.createTexture());
    gl.texParameteri(maps,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(maps,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(maps,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(maps,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texStorage3D(maps,1,gl.RGBA8,8,8,40);
    const rows=[];
    for(const [n,first] of [[1,0],[4,9],[20,18],[50,31]]) {
      gl.uniform1f(uniform('level'),n);gl.uniform1i(uniform('first'),first);
      const pages=new Float32Array(40*4).fill(-1);
      function set(dx,dy,alpha=255,age=1,kind=2) {
        const slot=slots[n][dx+2*dy], pixels=new Uint8Array(8*8*4);
        for(let y=4*dy;y<4*dy+4;y++)for(let x=4*dx;x<4*dx+4;x++)
          pixels.set(dx===dy?[0,255,0,alpha]:[255,0,0,alpha],(y*8+x)*4);
        gl.texSubImage3D(maps,0,0,0,slot,8,8,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        pages.set([dx?360*n-1:0,9*n-dy,age,kind],slot*4);
      }
      function read(x,y,latitude=9) {
        gl.uniform4fv(uniform('uPhotoPage[0]'),pages);
        gl.uniform2f(uniform('uGeoWhole'),0,latitude);
        gl.uniform2f(uniform('point'),x,y);
        gl.drawArrays(gl.TRIANGLES,0,3);
        const sample=new Uint8Array(4);
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,sample);
        return Array.from(sample);
      }
      set(0,0);set(1,0);set(0,1);set(1,1);
      const q=.25,epsilon=.00001;
      const r={n,inside:read(q,q),limit:read(.063,q),x:read(0,q),y:read(q,0),
        right:read(1/32,q),left:read(-1/32,q),north:read(q,-1/32),
        corners:[-epsilon,epsilon].flatMap(a=>[-epsilon,epsilon].map(b=>read(a,b)))};
      set(1,1,255,0);r.missingCorner=read(0,0);
      set(1,0,0);r.wet=read(0,q);
      set(1,0,255,.5);r.fading=read(0,q);
      set(1,0,255,1,0);r.mixed=read(0,q);
      set(1,0,255,1,1);set(0,0,255,1,1);r.legacy=read(0,q);
      set(1,0);set(0,0);pages[slots[n][1]*4]-=9;r.stale=read(0,q);
      pages[first*4+1]=0;r.pole=read(q,0,0);
      pages[slots[n][2]*4+1]=180*n-1;r.south=read(q,-epsilon,180);
      // The data texture retains RGB beneath alpha zero. Colour is a
      // separate signal, never a replacement for measured land coverage.
      gl.uniform1i(uniform('tint'),1);
      function colour(pixel,age=1,kind=2){
        set(0,0,255,age,kind);
        const data=new Uint8Array(8*8*4);
        for(let j=0;j<data.length;j+=4)data.set(pixel,j);
        gl.texSubImage3D(maps,0,0,0,first,8,8,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
        return read(q,q);
      }
      const cyan=[0,96,102,0];
      r.reef=colour(cyan);
      r.partial=colour(cyan,.5);
      r.dry=colour([0,96,102,255]);
      r.white=colour([113,113,113,0]);
      r.deep=colour([2,5,49,0]);
      r.composite=colour(cyan,1,1);
      gl.uniform1i(uniform('tint'),0);
      rows.push(r);
    }
    // The overview ring has two rows and wraps across 72 five-degree
    // columns. Its legacy colours, not alpha, determine land coverage.
    const pages=new Float32Array(40*4).fill(-1);
    const east=[0,255,0,255], west=[255,0,0,255], water=[0,0,96,255];
    gl.uniform1i(uniform('first'),27);
    gl.uniform1f(uniform('level'),.2);
    function put(dx,dy,colour,age=1) {
      const slot=27+dx+2*dy, pixels=new Uint8Array(8*8*4);
      for(let y=4*dy;y<4*dy+4;y++)for(let x=4*dx;x<4*dx+4;x++)
        pixels.set(colour,(y*8+x)*4);
      gl.texSubImage3D(maps,0,0,0,slot,8,8,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      pages.set([dx?71:0,2-dy,age,1],slot*4);
    }
    function atlas(x,y,latitude=10) {
      gl.uniform4fv(uniform('uPhotoPage[0]'),pages);
      gl.uniform2f(uniform('uGeoWhole'),0,latitude);
      gl.uniform2f(uniform('point'),x,y);
      gl.drawArrays(gl.TRIANGLES,0,3);
      const pixel=new Uint8Array(4);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return Array.from(pixel);
    }
    put(0,0,east);put(0,1,west);put(1,0,west);put(1,1,east);
    const e=.00001,q=.25;
    const overview={
      inside:atlas(q,q),west:atlas(-q,q),x:atlas(0,q),y:atlas(q,0),
      left:atlas(-1/32,q), right:atlas(1/32,q),
      corners:[-e,e].flatMap(x=>[-e,e].map(y=>atlas(x,y)))
    };
    put(1,0,water);
    overview.wet=atlas(0,q);
    put(1,0,west,.5);
    overview.loading=atlas(0,q);
    put(1,0,west);pages[28*4]=69;
    overview.stale=atlas(0,q);
    overview.other=atlas(-e,q);
    pages[27*4+1]=0;pages[29*4+1]=35;
    overview.north=atlas(q,0,0);overview.south=atlas(q,0,180);
    return {rows,overview,error:gl.getError()};
  },{src:photoSamples,geo:geoGLSL,join:source[0],
    slots:Object.fromEntries([[1,0],[4,9],[20,18],[50,31]].map(([n,first])=>[n,
      [0,1,2,3].map(k=>photoSlot(k%2?360*n-1:0,9*n-(k>>1),first))]))}));
  assert.equal(result.error,0);
  function check(r,expected) {
    for(let i=0;i<4;i++)assert.ok(Math.abs(r[i]-expected[i])<=2,r+' vs '+expected);
  }
  for(const row of result.rows){
    for(const p of [row.inside,row.limit])check(p,[0,255,255,51]);
    for(const p of [row.x,row.y])check(p,[128,128,255,102]);
    for(const p of row.corners)check(p,[128,128,255,204]);
    check(row.right,[64,191,255,102]);
    for(const p of [row.left,row.north])check(p,[191,64,255,102]);
    check(row.wet,[0,255,128,102]);
    check(row.fading,[166,89,255,102]);
    assert.equal(row.legacy[3],51);
    check(row.reef,[255,0,255,51]);
    check(row.partial,[128,128,128,51]);
    check(row.dry,[0,255,255,51]);
    for(const p of [row.white,row.deep])check(p,[0,0,255,51]);
    assert.equal(row.composite[0],0,'legacy RGB has no verified water mask');
    for(const p of [row.stale,row.mixed,row.missingCorner,row.pole,row.south])check(p,[204,51,255,51]);
  }
  const q=result.overview, a=q.inside, b=q.west;
  // BMNG colours are graded by legacyLand before interpolation.
  check(a,[36,213,255,51]);check(b,[189,11,255,51]);
  assert.equal(a[3],51);
  const pair=(x,y,t,reads=2)=>[mix(x[0],y[0],t),mix(x[1],y[1],t),255,51*reads];
  check(q.x,pair(a,b,.5));check(q.y,pair(a,b,.5));
  for(const corner of q.corners)check(corner,pair(a,b,.5,4));
  check(q.left,pair(a,b,.75));check(q.right,pair(a,b,.25));
  check(q.wet,[a[0],a[1],128,102]);
  const globe=[204,51];
  check(q.loading,pair(a,pair(globe,b,.5),.5));
  check(q.stale,pair(a,globe,.5,1));check(q.other,q.stale);
  check(q.north,[a[0],a[1],255,102]);check(q.south,[b[0],b[1],255,102]);
  console.log('PASS four photo levels and overview, edges, poles, load, eviction and 1/2/4 tap budget');
}
