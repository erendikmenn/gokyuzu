import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fromHalfFloat } from 'three/src/extras/DataUtils.js';
import { PbfWriter } from 'pbf';
import { heightSurvey,heightTags } from '../src/maps/world/city-height-survey.js';
import { cityGeometry } from '../src/maps/world/city-geometry.js';
import { cells, dimensions, repeats, storeys } from '../src/maps/world/city-styles.js';
import { cityProfile, vertexBudget } from '../src/maps/world/city-profile.js';

for(const base of ['atlas','packs/atlas_256','packs/atlas_128']) {
  const path='assets/sf/city/'+base+'/atlas.json';
  if(!fs.existsSync(path))continue;
  const {layers}=JSON.parse(fs.readFileSync(path));
  assert.deepEqual(cells,layers.map(({index,name,W,H,floors})=>({index,name,width:W,height:H,floors})));
}
const cell=name=>cells.find(c=>c.name===name);
assert.equal(repeats(cell('glass_blue'),12.1),2);
assert.ok(Math.abs(repeats(cell('glass_blue'),2.4)-.4)<1e-9);
assert.equal(storeys(cell('glass_blue'),11.9),1.5);
assert.deepEqual(dimensions({'building:levels':4,'building:min_level':1},60,0,''),{height:12,base:3});
assert.equal(dimensions({render_height:2,render_min_height:3},60,0,''),null);

assert.equal(dimensions({height:'26,512'},280,0,'').height,26.512);
assert.equal(dimensions({'building:levels':'2,4,6'},700,0,'').height,18);
const ladyDiana=heightSurvey(6066,9294).get(3772038431);
assert.equal(heightTags({render_height:512},ladyDiana).render_height,26.512);
const updated={render_height:27};
assert.equal(heightTags(updated,ladyDiana),updated,'a newer survey supersedes an old correction');
const elsewhere={render_height:512};
assert.equal(heightTags(elsewhere,heightSurvey(6066,9295)?.get(3772038431)),elsewhere);
assert.equal(heightTags({render_height:901},heightSurvey(9687,6209).get(2557566667)).render_height,18);
assert.equal(heightTags({render_height:1582},heightSurvey(11506,7301).get(3324617561)).render_height,12);
assert.ok(dimensions(heightTags({render_height:633},heightSurvey(13477,6206).get(173465787)),422,173465787,'').height<13);
assert.ok(dimensions(heightTags({render_height:400},heightSurvey(10197,6417).get(1401989444)),235,1401989444,'').height<13,'28 is the house number of this office, not its storeys');
const arch={render_height:134,render_min_height:0};
assert.equal(heightTags(arch,heightSurvey(8179,5444)?.get(2579934138)),arch,'the arch of Wembley is 134 m high. The 60 m belong to the roof');
// Huts of Rocinha whose height is that of the hill above the sea.
for(const [key,raw] of [[384588791,60],[2276992648,70],[3798691181,50],[3980386104,60]])
  assert.ok(dimensions(heightTags({render_height:raw},heightSurvey(6223,9267).get(key)),90,key,'').height<13,'hut '+key);
// Three tall towers in Hangzhou share this outline. Their crowns start at 200 m.
assert.equal(heightSurvey(13662,6746)?.get(1315942252),undefined);
assert.equal(dimensions({render_height:710},148,0,'').height,710,'do not cap real towers');
{
  // A second row for one plan would replace the first without notice.
  const text=fs.readFileSync(new URL('../src/maps/world/city-height-survey.js',import.meta.url),'utf8');
  const rows=[...text.matchAll(/^  (\[\d.*\]),$/gm)].map(m=>JSON.parse(m[1]));
  assert.ok(rows.length>500);
  assert.equal(new Set(rows.map(r=>r.slice(0,3).join())).size,rows.length);
  for(const [x,y,key,raw,,metres,storeys] of rows) {
    assert.ok(!(metres&&storeys)&&(metres||3*storeys)!==raw,'row '+[x,y,key]);
    assert.equal(heightSurvey(x,y).get(key).raw,raw);
  }
}
const badPart=heightTags({render_height:2240,render_min_height:27},heightSurvey(10902,6417).get(3452160639));
const estimate=dimensions(badPart,1087,3452160639,'');
assert.ok(estimate.height>27&&estimate.height<40&&estimate.base===27);

const hospital=heightTags({render_height:140,render_min_height:58},heightSurvey(10362,6794).get(1179071218));
assert.deepEqual(dimensions(hospital,48528,1179071218,''),{height:42,base:0},'a base above the corrected height is wrong too');

const extent=4096, span=40030228.88/16384;
const rect=(x,y,w,d)=>[[x,y],[x+w,y],[x+w,y+d],[x,y+d]];
function tile(features,road) {
  const p=new PbfWriter();
  const zig=n=>n<0?-2*n-1:2*n;
  function layer(name,type,features) {
    p.writeMessage(3,(_,l)=>{
      l.writeVarintField(15,2);l.writeStringField(1,name);l.writeVarintField(5,extent);
      let index=0;
      for(const {tags,rings} of features) {
        const tagsIndex=[];
        for(const [key,value] of Object.entries(tags)) {
          l.writeStringField(3,key);
          l.writeMessage(4,(_,v)=>{
            if(typeof value==='string')v.writeStringField(1,value);
            else if(typeof value==='boolean')v.writeBooleanField(7,value);
            else v.writeVarintField(5,value);
          });
          tagsIndex.push(index,index);index++;
        }
        l.writeMessage(2,(_,f)=>{
          f.writePackedVarint(2,tagsIndex);f.writeVarintField(3,type);
          let x=0,y=0;
          const commands=[];
          for(const ring of rings) {
            for(let j=0;j<ring.length;j++) {
              if(j===0)commands.push(9);
              if(j===1)commands.push(8*(ring.length-1)+2);
              const [u,v]=ring[j];commands.push(zig(u-x),zig(v-y));x=u;y=v;
            }
            if(type===3)commands.push(15);
          }
          f.writePackedVarint(4,commands);
        });
      }
    });
  }
  layer('building',3,features);
  if(road)layer('transportation',2,[{tags:{class:'primary'},rings:[road]}]);
  return p.finish();
}
const job={size:768,x:6069,y:9295,lat:0};
const outer=rect(500,500,140,120),hole=rect(520,520,80,60).reverse();
const source=tile([
  {tags:{render_height:47,render_min_height:3},rings:[outer,hole,rect(1700,700,60,60)]},
  {tags:{render_height:7},rings:[rect(1520,1400,22,18)]},
  {tags:{render_height:65,hide_3d:true},rings:[rect(2200,2200,90,90)]},
  {tags:{render_height:9},rings:[rect(-80,50,100,80),rect(4000,1000,192,50)]},
]);
const city=cityGeometry(source,job);
assert.deepEqual(city,cityGeometry(source,{...job,night:true}));
assert.equal(city.anchors.length,9,'one height anchor per owned exterior, never one for a hole');
assert.equal(city.ends.length,3);
assert.equal(city.ends.at(-1),city.faces.length);
assert.equal(city.anchors.at(-1),city.pos.length/3);
assert.equal(new Set(Object.values(city).map(a=>a.buffer)).size,Object.keys(city).length);
function validate({pos,normal,layer,uv,tint,faces,ends,anchors}) {
  assert.equal(pos.length,normal.length);assert.equal(layer.length,uv.length);
  assert.equal(tint.length,4*pos.length/3);assert.equal(layer.length,2*pos.length/3);
  assert.ok(pos.every(Number.isFinite));assert.ok(uv instanceof Uint16Array);assert.ok(uv.every(value=>Number.isFinite(fromHalfFloat(value))));
  let first=0,lo=0;
  for(let i=0;i<ends.length;i++) {
    const hi=anchors[i*3+2];
    for(let j=lo;j<hi;j++) {
      assert.equal(layer[2*j+1],layer[2*lo+1]);
      assert.ok(layer[2*j]<cells.length);
    }
    for(let j=first;j<ends[i];j+=3) {
      const a=faces[j]*3,b=faces[j+1]*3,c=faces[j+2]*3;
      assert.ok(Math.min(a,b,c)>=lo*3&&Math.max(a,b,c)<hi*3);
      const ax=pos[b]-pos[a],ay=pos[b+1]-pos[a+1],az=pos[b+2]-pos[a+2];
      const bx=pos[c]-pos[a],by=pos[c+1]-pos[a+1],bz=pos[c+2]-pos[a+2];
      const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
      const dot=nx*normal[a]+ny*normal[a+1]+nz*normal[a+2];
      assert.ok(dot>126*Math.hypot(nx,ny,nz),'outward unit normal matches the winding of a non-empty triangle');
      assert.ok(ny>=0);
    }
    first=ends[i];lo=hi;
  }
}
validate(city);
let roofArea=0;
const levels=[];
for(let i=0;i<city.ends[0];i+=3) {
  const [a,b,c]=city.faces.slice(i,i+3).map(n=>3*n);
  const p=city.pos;
  levels.push(p[a+1],p[b+1],p[c+1]);
  if(city.normal[a+1]!==127)continue;
  roofArea+=((p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]))*.5;
}
assert.ok(Math.abs(roofArea-(140*120-80*60)*(span/extent)**2)<.05);
assert.equal(Math.min(...levels),3);assert.equal(Math.max(...levels),47);
assert.ok(city.normal.some((n,i)=>i%3===1&&n>0&&n<127),'sloped, separately shaded hip faces');
const edge=[{tags:{render_height:62},rings:[rect(1000,1000,120,120)]}];
const shop=cityGeometry(tile(edge,[[900,990],[1250,990]]),job);
assert.ok(shop.layer.some((v,i)=>i%2===0&&v===cell('gf_lobby').index));
const dense=tile([{tags:{render_height:18},rings:Array.from({length:4000},(_,i)=>rect(20+i%80*44,20+Math.floor(i/80)*65,24,26))}]);
for(const compact of [false,true]) {
  const out=cityGeometry(dense,{...job,size:compact?512:768});
  assert.ok(out.pos.length/3<=vertexBudget(compact));
  assert.ok(out.faces instanceof (compact?Uint16Array:Uint32Array));
  assert.equal(out.ends.length,compact?3276:4000);
  validate(out);
}
assert.equal(cityProfile(), 'high');
assert.equal(cityProfile({id:'ultra',deviceClass:'software'}),'software');
assert.equal(cityProfile({id:'ultra'}), 'high');
const mega=tile([{tags:{render_height:18},rings:Array.from({length:12000},(_,i)=>rect(12+i%120*33,12+Math.floor(i/120)*37,20,24))}]);
let last;
for(const [id,expected] of [['software',1800],['low',4800],['medium',9000],['high',12000]]) {
  const profile=cityProfile({id,deviceClass:id==='software'?'software':'desktop'});
  const out=cityGeometry(mega,{...job,size:768,cityProfile:profile});
  assert.equal(out.ends.length,expected);
  assert.ok(out.pos.length/3<=vertexBudget(false,profile));
  if(last)assert.deepEqual(last.anchors,out.anchors.subarray(0,last.anchors.length));
  assert.ok(out.faces instanceof (id==='software'?Uint16Array:Uint32Array));
  last=out;
}
console.log('PASS world MVT polygons, heights, atriums, street fronts, roof slopes, atlas UVs, winding and bounded LOD geometry');
