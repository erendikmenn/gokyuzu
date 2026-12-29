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
  pages,(k,first)=>first+k.x%3+3*(k.y%3),
  (p,n)=>({x:(p.x+n*360)%(n*360),y:p.y}),
  (a,b)=>a.x!==b.x||a.y!==b.y,d=>d,(a,b,t)=>smooth(t));
for(const [n,first] of [[1,0],[4,9],[20,18],[50,31]]) {
  const p={x:-1,y:3};
  const cell=pages[first+2]={xy:{x:n*360-1,y:3},z:.2,w:2};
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
  const taps=shader.split('\n').filter(line=>line.includes('textureLod('+name));
  assert.equal(taps.length,1,'no additional layer reads');
  assert.doesNotMatch(shader,/texelFetch\(|textureGrad\(|texture2D\(/);
}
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
material.dispose();
console.log('PASS coincident survey gaps, peak share change per metre',oldPeak,peak);
