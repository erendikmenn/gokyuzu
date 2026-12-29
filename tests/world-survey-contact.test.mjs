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
      return {data};
    },
  };}
};
const renderer={initTexture(){},copyTextureToTexture(){}};
async function join(n,mask,longitude=0,parent) {
  const at=(x,y)=>({lon:longitude+x/(512*n),lat:-y/(512*n),altitudeM:500});
  const ids=new Map();
  for(let dy=-1;dy<=0;dy++)for(let dx=-1;dx<=0;dx++) {
    const x=((longitude+180+360)*n+dx)%(360*n),y=90*n+dy;
    const alpha=mask[dx+1+(dy+1)*2];
    if(alpha!=null)ids.set('s2/'+n+'/'+x+'/'+y+'.webp',alpha);
    if(parent!=null){
      const px=((longitude+540)*20+dx)%7200,py=1800+dy;
      ids.set('s2/20/'+px+'/'+py+'.webp',parent);
    }
  }
  globalThis.irtifaHasAsset=id=>ids.has(id);
  globalThis.irtifaSurface=async id=>ids.has(id)?new Uint8Array([ids.get(id)]):null;
  const u={},layer=createSurveyImagery(renderer,u,{id:n===50?'high':'low'});
  for(let i=0;i<25;i++){layer.update(at(.01,.01),.17);await new Promise(r=>setImmediate(r));}
  assert.equal(layer.stats.waterRimKiB,2*ids.size);
  const before=reads;
  return {at:(x,y)=>layer.water(at(x,y)),cells:u.uPhotoPage.value,
    close(){assert.equal(reads,before);layer.dispose();assert.equal(layer.stats.waterRimKiB,0);}};
}
// At a missing northwest corner the shader's surveyJoin has zero
// support. A partial fine blend would report 255/4 = 63.75 (water)
// even though the 20/degree parent is solid land. Check the inverse too.
for(const longitude of [0,-180])for(const wet of [false,true]) {
  const parentAlpha=wet?0:255,other=255-parentAlpha;
  const missing=await join(50,[null,other,other,parentAlpha],longitude,parentAlpha);
  assert.equal(missing.at(0,0),wet,'missing diagonal uses the parent at the corner');
  assert.equal(missing.at(.01,.01),wet,'missing diagonal inside the half-texel');
  assert.equal(missing.at(.5,.5),wet,'centre still belongs to the fine page');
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
  assert.equal(layer.stats.waterRimKiB,8,'aborted diagonal never installed');
  jobs[1].resolve(new Uint8Array([0]));
  await tick(8);
  assert.equal(layer.stats.waterRimKiB,10);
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
console.log('PASS 20/50 contact at four-way and date line joins, fractional rims, gaps, expiry and disposal');
