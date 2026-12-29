// CPU checks on the scalar GLSL shared by the aerial and MVT page tables.
// Test the weight of the actual page, independently of its RGB/land mask.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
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
