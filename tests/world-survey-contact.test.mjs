import assert from 'node:assert/strict';
import { createSurveyImagery } from '../src/maps/world/survey-imagery.js';

// Real stream, synthetic straight-alpha survey tiles. Check both rings
// without uploading textures or calling readPixels during contact.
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
async function join(n,mask,longitude=0) {
  const at=(x,y)=>({lon:longitude+x/(512*n),lat:-y/(512*n),altitudeM:500});
  const ids=new Map();
  for(let dy=-1;dy<=0;dy++)for(let dx=-1;dx<=0;dx++) {
    const x=((longitude+180+360)*n+dx)%(360*n),y=90*n+dy;
    ids.set('s2/'+n+'/'+x+'/'+y+'.webp',mask[dx+1+(dy+1)*2]);
  }
  globalThis.irtifaHasAsset=id=>ids.has(id);
  globalThis.irtifaSurface=async id=>ids.has(id)?new Uint8Array([ids.get(id)]):null;
  const u={},layer=createSurveyImagery(renderer,u,{id:n===50?'high':'low'});
  for(let i=0;i<25;i++){layer.update(at(.01,.01),.17);await new Promise(r=>setImmediate(r));}
  assert.equal(layer.stats.waterRimKiB,8);
  const before=reads;
  return {at:(x,y)=>layer.water(at(x,y)),cells:u.uPhotoPage.value,
    close(){assert.equal(reads,before);layer.dispose();assert.equal(layer.stats.waterRimKiB,0);}};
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
  assert.equal(diag.at(.01,.01),true,'stale diagonal never contributes');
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
  neighbour.z=0;assert.equal(pair.at(-.005,2),true,'pending upload');
  neighbour.z=1;neighbour.w=1;assert.equal(pair.at(-.005,2),true,'legacy neighbour');
  neighbour.w=2;neighbour.x+=3;assert.equal(pair.at(-.005,2),true,'stale modulo slot');
  pair.close();
}
console.log('PASS 20/50 contact at four-way and date line joins, fractional rims, expiry and disposal');
