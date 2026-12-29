// Real stream, synthetic straight-alpha survey tiles. Check both rings
// without uploading textures or calling readPixels during contact.
import assert from 'node:assert/strict';
import { createSurveyImagery } from '../src/maps/world/survey-imagery.js';

let reads=0;
globalThis.createImageBitmap=async blob=>({
  width:512,height:512,alpha:new Uint8Array(await blob.arrayBuffer())[0],close(){}
});
globalThis.OffscreenCanvas=class {
  getContext(){return {
    clearRect(){},drawImage(image){this.alpha=image.alpha;},
    getImageData(){
      reads++;
      const data=new Uint8Array(512*512*4).fill(this.alpha);
      if(this.alpha===111) {
        // A single fully dry second texel on the left edge.
        data.fill(0);data[512*4+3]=255;
      }
      if(this.alpha===117)for(let i=0;i<512*512;i++)data[4*i+3]=(3*(i%512)+41*(i>>9))%256;
      return {data};
    },
  };}
};
const renderer={initTexture(){},copyTextureToTexture(){}};
async function join(n,mask,longitude=0,parent,fill,overview) {
  const at=(x,y)=>({lon:longitude+x/(512*n),lat:-y/(512*n),altitudeM:500});
  const ids=new Map();
  for(let dy=-1;dy<=0;dy++)for(let dx=-1;dx<=0;dx++) {
    const x=((longitude+180+360)*n+dx)%(360*n),y=90*n+dy;
    const alpha=mask[dx+1+(dy+1)*2];
    if(alpha!=null)ids.set('s2/'+n+'/'+x+'/'+y+'.webp',alpha);
    if(overview!=null)ids.set('s2/1/'+((longitude+540+dx)%360)+'/'+(90+dy)+'.webp',overview);
    if(parent!=null){
      const p=n===50?20:4;
      const px=((longitude+540)*p+dx)%(360*p),py=90*p+dy;
      ids.set('s2/'+p+'/'+px+'/'+py+'.webp',parent);
    }
  }
  if(fill!=null)for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    ids.set('s2/'+n+'/'+(180*n+dx)+'/'+(90*n+dy)+'.webp',fill);
  }
  globalThis.irtifaHasAsset=id=>ids.has(id);
  globalThis.irtifaSurface=async id=>ids.has(id)?new Uint8Array([ids.get(id)]):null;
  const u={},layer=createSurveyImagery(renderer,u,{id:n===50?'high':'low'});
  for(let i=0;i<25;i++){layer.update(at(.01,.01),.17);await new Promise(r=>setImmediate(r));}
  assert.equal(layer.stats.waterRimKiB,0,'full masks also supply border alpha');
  const before=reads;
  return {at:(x,y,coast)=>layer.water(at(x,y),coast),cells:u.uPhotoPage.value,stats:layer.stats,
    close(){
      assert.equal(layer.stats.contactPages,ids.size);
      assert.equal(reads,before);
      layer.dispose();
      assert.equal(layer.stats.waterRimKiB,0);
      assert.equal(layer.stats.contactPages,0);
      assert.equal(layer.stats.waterMaskKiB,0);
    }};
}
// Above a measured +2 m surface, null would fall back to dry land.
{
  const photo=await join(20,[0,0,0,0],0,0,null,255);
  const wet=()=>photo.at(128,128,()=>1);
  const coarse=photo.cells.slice(9,18),near=photo.cells.slice(18,27);
  for(const p of [...coarse,...near])p.z=0;
  assert.equal(wet(),true,'a dry overview cannot hide a full water polygon');
  for(const ring of [coarse,near])for(const t of [.1,.5,.9,1]){
    for(const p of ring)p.z=t;
    assert.equal(wet(),true,'mapped water throughout separate 4 and 20 fades');
    if(ring===coarse && t===1){
      assert.equal(photo.at(128,128,()=>0),null,'a coarse wet image alone is insufficient');
      assert.equal(photo.at(128,128,()=>.6),null,'a partial vector cannot confirm coarse water');
    }
  }
  photo.close();
}
// At a missing northwest corner the shader's surveyJoin has zero
// support. A partial fine blend would report 255/4 = 63.75 (water)
// even though the 20/degree parent is solid land. Check the inverse too.
for(const longitude of [0,-180])for(const wet of [false,true]) {
  const parentAlpha=wet?0:255,other=255-parentAlpha;
  const missing=await join(50,[null,other,other,parentAlpha],longitude,parentAlpha);
  assert.equal(missing.at(0,0),wet,'missing diagonal uses the parent at the corner');
  assert.equal(missing.at(.01,.01),wet,'missing diagonal inside the half-texel');
  assert.equal(missing.at(.5,.5),wet,'the geographic fade continues past the border texel');
  missing.close();

  for(const side of [0,1,2]) {
    const ready=await join(50,[other,other,other,parentAlpha],longitude,parentAlpha);
    const x=longitude===0?9000:0;
    const col=(x-1+side%2+18000)%18000,row=4499+(side>>1);
    const page=ready.cells[31+col%3+3*(row%3)];
    assert.equal(ready.at(0,0),!wet,'complete quartet owns contact');
    const saved=page.clone();
    page.z=0;
    assert.equal(ready.at(0,0),wet,'absent neighbour');
    page.z=.24;
    assert.equal(ready.at(0,0),wet,'new page is still fading in');
    page.z=1;page.w=1;
    assert.equal(ready.at(0,0),wet,'mixed source');
    page.w=2;page.x+=3;
    assert.equal(ready.at(0,0),wet,'stale x tag');
    page.copy(saved);page.y+=3;
    assert.equal(ready.at(0,0),wet,'stale y tag');
    page.copy(saved);
    assert.equal(ready.at(0,0),!wet,'reinstalled neighbour');
    ready.close();
  }
}
// Exercise an actual replan and late response for the same key. Here
// the 50/degree corner is inside a single 20/degree parent page.
{
  const here={lon:.02,lat:-.02,altitudeM:360};
  const diagonal='s2/50/9000/4500.webp',jobs=[];
  const values=new Map([[diagonal,0],['s2/50/9000/4501.webp',0],
    ['s2/50/9001/4500.webp',0],['s2/50/9001/4501.webp',255],['s2/20/3600/1800.webp',255]]);
  globalThis.irtifaHasAsset=id=>values.has(id);
  globalThis.irtifaSurface=async (id,signal)=>{
    if(id===diagonal)return new Promise(resolve=>jobs.push({resolve,signal}));
    return values.has(id)?new Uint8Array([values.get(id)]):null;
  };
  const layer=createSurveyImagery(renderer,{}, {id:'high'});
  const tick=async(count,p=here)=>{
    for(let i=0;i<count;i++){layer.update(p,.17);await new Promise(r=>setImmediate(r));}
  };
  await tick(24);
  assert.equal(jobs.length,1);
  assert.equal(layer.water(here),false,'pending diagonal falls through to the dry parent');
  await tick(1,{...here,lon:61});
  assert.ok(jobs[0].signal.aborted);
  await tick(10);
  assert.equal(jobs.length,2);
  jobs[0].resolve(new Uint8Array([255]));
  await tick(8);
  assert.equal(layer.stats.contactPages,4,'aborted diagonal never installed');
  jobs[1].resolve(new Uint8Array([0]));
  await tick(8);
  assert.equal(layer.stats.contactPages,5);
  assert.equal(layer.water(here),true,'only the fresh diagonal restores fine water');
  layer.dispose();
}
for(const n of [20,50]) {
  for(const longitude of [0,-180])for(const land of [false,true]) {
    const alpha=land?255:0;
    const join4=await join(n,[255-alpha,255-alpha,255-alpha,alpha],longitude);
    const {at}=join4;
    assert.equal(at(.5,.5),!land,'texel centre unaffected');
    assert.equal(at(.01,.01),land,'three neighbours at 0.49 per axis reverse contact');
    for(const i of [-.49,-.25,-.01,0,.01,.25,.49])for(const j of [-.49,-.25,-.01,0,.01,.25,.49]){
      const share=(i+.5)*(j+.5);
      assert.equal(at(i,j),(land?share:1-share)*255<80,'alpha '+[n,longitude,land,i,j]);
    }
    join4.close();
  }
  // A lone dry diagonal must push the result above 80 at 0.49
  // on both axes when the other three samples carry 30/255 land.
  const diag=await join(n,[255,30,30,30]);
  assert.equal(diag.at(.01,.01),false);
  assert.equal(diag.at(.09,.09),true);
  diag.cells.find(c=>c.x===180*n-1&&c.y===90*n-1).x-=3;
  assert.equal(diag.at(.01,.01),null,'stale diagonal and no parent have no authority');
  diag.close();
  const row=await join(n,[0,0,0,111]);
  assert.equal(row.at(-.01,.5),true);
  assert.equal(row.at(-.01,1),true,'tangent interpolation precedes threshold');
  assert.equal(row.at(-.01,1.25),false,'one-pixel pier contributes across the seam');
  assert.equal(row.at(-.5,1.5),true);
  row.close();
  const pair=await join(n,[0,0,0,163]);
  const neighbour=pair.cells.find(c=>c.x===180*n&&c.y===90*n);
  assert.equal(pair.at(-.01,2),true,'79.87 land');
  assert.equal(pair.at(-.005,2),false,'80.685 land');
  neighbour.z=0;assert.equal(pair.at(-.005,2),null,'pending upload');
  neighbour.z=1;neighbour.w=1;assert.equal(pair.at(-.005,2),null,'legacy neighbour');
  neighbour.w=2;neighbour.x+=3;assert.equal(pair.at(-.005,2),null,'stale modulo slot');
  pair.close();
}

// Full geographic transitions extend far beyond the half-pixel sample.
// Reproduce both signs of the contact, with one missing side or corner,
// then probe the entire fade at 1/4-pixel spacing and on the date line.
const age=t=>{t=Math.min(1,t);return t*t*(3-2*t);};
for(const n of [50,20])for(const lon of [0,-180])for(const absent of [0,1,2]){
  for(const fine of [0,255,35,156]){
    const parent=fine<80?255:0;
    const group=[fine,fine,fine,fine];group[absent]=null;
    const edge=await join(n,group,lon,parent);
    const passed=[];
    for(const offset of [.49,.51,...Array.from({length:260},(_,i)=>.25*i)]) {
      const t=age(offset/(512*.105));
      const support=absent===0?1-(1-t)**2:t;
      const expected=parent+(fine-parent)*support<80;
      assert.equal(edge.at(offset,offset),expected,'full blend '+[n,lon,absent,fine,offset]);
      if(passed.at(-1)!==expected)passed.push(expected);
    }
    assert.equal(passed.length,2,'only one threshold crossing');
    edge.close();
  }
}

// On the exact geographic boundary, the youngest of four pages sets
// support. A steadily arriving page must change the contact at most once.
for(const n of [50,20]) {
  const fade=await join(n,[0,0,0,0],0,255);
  const youngest=fade.cells.find(c=>c.x===180*n-1&&c.y===90*n-1);
  for(let i=0;i<=100;i++){
    youngest.z=i/100;
    assert.equal(fade.at(.01,.01),(1-age(youngest.z))*255<80,'geographic age '+i);
  }
  fade.close();
  const unsupported=await join(n,[null,0,0,0]);
  assert.equal(unsupported.at(.51,.51),null,'nearly invisible detail cannot invent coverage');
  assert.equal(unsupported.at(37,37),null,'missing parent doubles the geographic fade');
  assert.equal(unsupported.at(108,108),true,'fully supported water');
  unsupported.close();
}
// With no 4/degree or 50/degree image, a dry 1/degree survey is
// still visible behind the fading 20/degree page, including at 0 m.
for(const longitude of [0,-180]) {
  const dry=await join(20,[null,null,null,255],longitude,null,null,255);
  assert.equal(dry.at(20,20),false,'dry overview supports a dry detail corner');
  assert.equal(dry.at(20,256),false,'dry overview supports a dry detail edge');
  assert.equal(dry.at(-20,256),false,'dry terrain continues into the missing page');
  dry.close();
  const wet=await join(20,[null,null,null,255],longitude,null,null,0);
  assert.equal(wet.at(20,256),true,'a wet survey may dominate a faint dry edge');
  assert.equal(wet.at(108,256),false,'dry detail dominates inside');
  wet.close();
  const seam=await join(20,[null,null,null,0],longitude,255);
  assert.equal(seam.at(1,256),false,'4/degree remains visible under the fading tile');
  assert.equal(seam.at(-1,256),false,'the same dry 4/degree land across the empty slot');
  assert.equal(seam.at(109,256),true,'fine water in the interior is authoritative');
  seam.close();
}
const coarse=await join(20,[null,null,null,null],0,0);
assert.equal(coarse.at(.5,.5),null,'4/degree is a background only');
coarse.close();
// All blocks in this alternating field are nonuniform, exercising the
// worst-case allocation and exact linear lookup at and between centres.
const blocks=await join(50,[],0,null,117);
assert.equal(blocks.stats.waterMaskKiB,9*258);
for(let y=0;y<512;y+=7)for(let x=0;x<512;x+=3){
  const value=(3*x+41*y)%256;
  assert.equal(blocks.at(x+.5,y+.5),value<80,'centre '+[x,y]);
  if(x<511)assert.equal(blocks.at(x+.75,y+.5),(.75*value+.25*((value+3)%256))<80,'linear '+[x,y]);
}
blocks.close();
console.log('PASS contact at 1/4/20/50 fades, four-way joins, fractional borders, expiry and disposal');
