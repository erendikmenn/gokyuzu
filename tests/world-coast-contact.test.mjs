// Keep wheel contact and forced landings consistent with the beach
// correction, without changing airport surveys or inferring a new coast.
import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {DataTexture} from 'three';
import {vectors} from './world-bridge-fixtures.mjs';
import {coverTile} from '../src/maps/world/survey-cover.js';
import {coastField,coastSide} from '../src/maps/world/coast-field.js';
import {beachAt,beachContacts,wetAt,wetContacts,pierAt,pierContacts,pierFootprint} from '../src/maps/world/coast-contact.js';
import {coverLayer,coverPlan} from '../src/maps/world/cover.js';

const sea=(kind='ocean')=>vectors([],{
  water:[[{class:kind},[[2048,-32],[4160,-32],[4160,4160],[2048,4160]],3]],
  landcover:[[{class:'sand',subclass:'beach'},[[0,0],[2420,0],[2420,4096],[0,4096]],3]],
});
function pixels(size,night) {
  const out=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++) {
    const wet=i%size>=size/2;
    out[i*4+2]=!night && wet ? 255 : 0;
    out[i*4+3]=night && wet ? 0 : 255;
  }
  return out;
}

for(const size of [512,768])for(const night of [false,true])
test('only dry mapped beach beside marine water '+size+(night?' night':' day'),()=>{
  const bytes=pixels(size,night),p=4*(Math.floor(size/2)*size+1+Math.floor((size-2)*.47));
  const shelf=kind=>{
    const {layers:l}=coverTile(sea(kind));
    return coastField(bytes.buffer,size,l.landcover,l.water,night);
  };
  const field=shelf('ocean');
  assert.equal(beachContacts(shelf('lake'),bytes.buffer,size,night),undefined);
  assert.equal(beachContacts(new Uint8Array(coastSide**2*2),bytes.buffer,size,night),undefined);
  const mask=()=>beachContacts(field,bytes.buffer,size,night);
  const contact=(bits,u,v)=>beachAt(bits,size,u,v,field);
  const before=mask();
  // The low resolution shoreline goes from 0 to 1 here. At .432 the
  // sand channel has reached .80 even if one full-size texel has not.
  assert.equal(contact(before,.432,.5),true,'dry side of the sand transition');
  assert.equal(contact(before,.430,.5),false,'wet side of the sand transition');
  assert.equal(contact(before,.431,.5),true,'the same shoreline at either resolution');
  assert.equal(before.byteLength,size**2/8);
  // Test the changed texel itself and a point between it and its dry
  // neighbour. At .47/.5 the changed texel contributes only 40% or less.
  const x=(p/4)%size,y=Math.floor(p/4/size);
  const dry=(fraction=1)=>contact(mask(),(x-1.5+fraction)/(size-2),(y-.5)/(size-2));
  assert.equal(dry(),true);
  assert.equal(contact(before,.21,.5),false,'sand far from a coast');
  assert.equal(contact(before,.51,.5),false,'polygon extending into the sea');
  assert.equal(contact(before,.4998,.5),false,'water still visible between dry and wet texels');
  assert.equal(contact(before,.5-.5/(size-2),.5),true,'last completely dry texel');
  if(night)bytes[p+3]=249;
  else bytes[p+2]=46;
  assert.equal(dry(),false,'partially covered water edge');
  assert.equal(dry(.9),false,'mostly wet partial edge');
  assert.equal(dry(.1),true,'filter land coverage before deciding whether a wheel touches water');
  const coverage=night?249/255:1-((46/255+.055)/1.055)**2.4;
  const threshold=.015/(1-coverage);
  assert.equal(dry(threshold-.001),true);
  assert.equal(dry(threshold+.001),false);
  assert.equal(contact(mask(),.47,.5),true,'one partial texel among three dry neighbours');
  // Diagonally opposite equal samples must interpolate along both axes.
  const channel=night?3:2;
  const q=p-4*size-4+channel;
  const saved=bytes[q];
  bytes[q]=bytes[p+channel];
  const both=mask();
  for(const fx of [.1,.45,.8,.99])for(const fy of [.05,.4,.95]){
    const mixed=(1-fx)*(1-fy)+fx*fy;
    assert.equal(contact(both,(x-1.5+fx)/(size-2),(y-1.5+fy)/(size-2)),
      mixed*(1-coverage)<=.015,'diagonal partial texels '+fx+', '+fy);
  }
  bytes[q]=saved;
  if(night)return;
  bytes[p+2]=0;
  bytes[p]=234;
  const surface=(weight=1)=>beachAt(mask(),size,(x-1.5+weight)/(size-2),(y-.5)/(size-2),field,1,1,true);
  for(const k of [1,3,4,6,255/32,5]){
    bytes[p+3]=32*k;
    assert.equal(dry(),k===5,'only a track or footpath is allowed over sand');
    assert.equal(surface(),k!==6,'an at-grade road is solid, a raised bridge retains water');
    assert.ok(surface(.1),'sand continues through a road shoulder');
    assert.ok(dry(.10),'a road 10% inside the filter footprint cannot erase the beach');
    const red=((234/255+.055)/1.055)**2.4;
    const boundary=(.44+.67)/2/red;
    assert.ok(dry(boundary-.001),'visible sand at the shoulder');
    assert.equal(dry(boundary+.001),k===5,'paving darkens the sand only after filtering');
  }
  // A footpath and a bridge with the same red level have different classes.
  bytes[p-4]=234;
  bytes[p-1]=6*32;
  assert.ok(dry(.51));
  assert.equal(dry(.49),false,'bridge dominates the four class weights');
  assert.equal(surface(0),false,'bridge centre is separate from the ground');
  assert.equal(surface(1),true,'footway at the visible surface');
  bytes[p+3]=3*32;
  assert.equal(surface(.49),false,'most of the covered texel is raised deck');
  assert.equal(surface(.51),true,'most of the covered texel is the at-grade road');
});

for(const size of [512,768])for(const night of [false,true])
test('complete water footprint excludes partial shores and roads '+size+(night?' night':' day'),()=>{
  const bytes=pixels(size,night),mask=()=>wetContacts(bytes.buffer,night);
  const mixed=mask();
  assert.equal(mixed.byteLength,size*size/8);
  assert.equal(wetAt(mixed,size,.5,.5),false);
  assert.equal(wetAt(mixed,size,.51,.5),true);
  assert.equal(wetAt(mixed,size,.49,.5),false);
  for(let p=0;p<bytes.length;p+=4)bytes[p+(night?3:2)]=night?0:255;
  assert.equal(mask(),true,'uniform water needs no buffer');
  const stride=4*size,centre=(size/2-1)*(stride+4);
  for(const channel of night?[3]:[0,1,2]){
    for(const corner of [0,4,stride,stride+4]){
      const i=centre+corner+channel,original=bytes[i];
      bytes[i]=original?254:1;
      assert.equal(wetAt(mask(),size,.5,.5),false);
      bytes[i]=original;
    }
  }
  bytes.fill(night?255:0);
  assert.equal(mask(),false,'dry page needs no buffer');
});

const location=(x,y)=>({lon:x/16384*360-180,
  lat:Math.atan(Math.sinh(Math.PI*(1-y/8192)))*180/Math.PI,altitudeM:175});
test('real worker transfer, slot age, seam, date line, reuse and disposal',async t=>{
  const original=new Map();
  function temporary(key,value){
    original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    globalThis[key]=value;
  }
  t.after(()=>{
    for(const [key,prev]of original)if(prev)Object.defineProperty(globalThis,key,prev);
    else delete globalThis[key];
  });
  const point=location(.47,8192.5),edge=location(.47,8192.07);
  const shared={uNight:{value:0},uLandscape:{value:1},uDepthTex:{value:new DataTexture()}};
  const tile=coverPlan(point,3)[0];
  const bytes=gzipSync(sea());
  let received,worker,failShelf=false;
  temporary('matchMedia',()=>({matches:false}));
  temporary('irtifaHasAsset',key=>key==='osm/'+tile.key);
  temporary('irtifaVector',key=>key===tile.key?Uint8Array.from(bytes).buffer:null);
  temporary('irtifaStage',{});
  temporary('irtifaWorldLive',false);
  temporary('OffscreenCanvas',class {
    constructor(size){this.size=size;}
    getContext(){return new Proxy({
      getImageData:()=>({data:pixels(this.size,!!shared.uNight.value)})},
      {get:(o,k)=>o[k]??(()=>{})});}
  });
  temporary('self',{postMessage(data,transfer) {
    received([data.beach?.byteLength,transfer?.includes(data.beach?.buffer),
      data.wet?.byteLength,transfer?.includes(data.wet?.buffer)]);
    worker.onmessage({data:structuredClone(data,{transfer})});
  }});
  await import('../src/maps/world/cover-worker.js');
  temporary('Worker',class {
    constructor(){worker=this;}
    postMessage(data){self.onmessage({data});}
    terminate(){worker=null;}
  });
  const renderer={capabilities:{maxTextureSize:4096},initTexture(){},
    copyTextureToTexture(src){if(failShelf && src.image.width===coastSide)throw Error('upload stopped');}};
  const cover=coverLayer(renderer,shared);
  const seaPoint=location(.53,8192.5);
  const frame=(origin=point)=>cover.update(origin,.1,origin,{});
  async function install(dark){
    shared.uNight.value=+dark;
    const reply=new Promise(done=>{received=done;});
    frame();
    assert.equal(cover.beach(point),false);
    assert.deepEqual(await reply,[32768,true,32768,true]);
    await new Promise(done=>setImmediate(done));
    frame();
    assert.equal(cover.beach(point),false,'terrain still fading in');
    assert.ok(cover.coastConfidence(seaPoint)<.1,'recent slot cannot override a dry survey');
    for(let i=0;i<7;i++)frame();
    assert.equal(cover.coastConfidence(seaPoint),1);
    assert.equal(cover.coastConfidence(point),0);
    assert.ok(cover.coastConfidence(location(.53,8192.07))<.1,'missing neighbour');
    assert.equal(cover.coastConfidence(location(3.53,8192.5)),0,'stale modulo slot');
  }
  try{
    await install(false);
    assert.equal(cover.beach(point),true);
    assert.equal(cover.beach(edge),false,'no dry strip beyond the visible join');
    assert.equal(cover.beach(location(3.47,8192.5)),false,'stale modulo slot');
    assert.equal(cover.beach(location(.53,8192.5)),false);
    frame(location(16383.94,8192.5));
    const t=(.59-.48)/.99;
    assert.ok(Math.abs(cover.coastConfidence(seaPoint)-(1-t*t*(3-2*t)))<1e-9);
    assert.equal(cover.beach(point),true,'the aircraft and the query straddle the date line');
    frame();
    await install(true);
    assert.equal(cover.beach(point),true);
    shared.uLandscape.value=0;
    assert.equal(cover.beach(point),false);
    shared.uLandscape.value=1;
    failShelf=true;
    await install(false);
    assert.equal(cover.beach(point),false,'no visual recovery after an upload error');
    failShelf=false;
    await install(true);
    assert.equal(cover.beach(point),true);
  } finally {cover.dispose();}
  assert.equal(cover.beach(point),false);
  assert.equal(cover.coastConfidence(seaPoint),0);
  shared.uDepthTex.value.dispose();
});

for(const size of [512,768])test('filtered pier coverage at night and over daylight water '+size,()=>{
  const pixels=new Uint8Array(size*size*4),i=(size/2-1)*(size+1);
  const t=x=>(size/2-1.5+x)/(size-2);
  const sample=(x,y)=>pierAt(mask,size,t(x),t(y),true);
  let mask=pierContacts(pixels.buffer,true);
  assert.equal(sample(.5,.5),0,'open water');
  for(let p=2;p<pixels.length;p+=4)pixels[p]=pixels[p+1]=255;
  pixels.set([0,0,0,0],4*i);
  pixels.set([235,0,0,255],4*(i+1));
  mask=pierContacts(pixels.buffer,false);
  assert.equal(mask.byteLength,size*size/8);
  const day=(x,y)=>pierAt(mask,size,t(x),t(y),false);
  assert.deepEqual([...pixels.slice(4*i,4*i+8)],[236,0,0,255,235,0,0,255]);
  assert.equal(day(0,0),1);
  assert.equal(day(1,0),0,'an adjacent plaza is not a pier');
  assert.ok(day(0,.48)>.5 && day(0,.50)<.5,'filter red in linear space');
  pixels.set([0,0,255,16],4*i);
  pixels.set([0,0,255,88],4*(i+size));
  mask=pierContacts(pixels.buffer,false);
  assert.deepEqual([...pixels.slice(4*i,4*i+4)],[221,0,16,255]);
  assert.equal(mask.byteLength,size*size/8+8);
  assert.equal(day(0,0),1);
  assert.equal(day(0,1),0,'antialiasing outside the carriageway is wet');
  pixels.fill(0);
  pixels.set([16,16,0,239],4*i);
  pixels.set([16,16,0,127],4*(i+1));
  pixels.set([16,16,0,128],4*(i+size));
  pixels.set([16,16,0,255],4*(i+size+1));
  mask=pierContacts(pixels.buffer,true);
  assert.equal(mask.byteLength,size*size/8+12,'only three partial samples');
  assert.equal(sample(0,0),239/255);
  assert.ok(sample(1,0)<.5 && sample(0,1)>.5);
  assert.equal(sample(1,1),1);
  assert.ok(Math.abs(sample(.25,.75)-(3*239+127+9*128+3*255)/(16*255))<1e-10);
  pixels.fill(0);
  for(let p=2;p<pixels.length;p+=4)pixels[p]=pixels[p+1]=255;
  pixels.set([0,0,255,96],4*i);
  pixels.set([0,0,255,96],4*(i+size));
  const support=pierFootprint(pixels);
  pixels.set([198,0,96,4*32],4*i); // at-grade service road
  pixels.set([198,0,255,4*32],4*(i+size+1)); // same road on the diagonal
  pixels.set([198,0,255,4*32],4*(i+1)); // the same road off deck
  pixels.set([198,0,96,6*32],4*(i+size)); // elevated crossing
  mask=pierContacts(pixels.buffer,false,support.slice());
  assert.equal(day(0,0),1,'service road uses the final signed distance');
  assert.equal(day(.3,0),1,'a road contributes distance to a 70% deck tap');
  // All four red distances are inside the road. Over a fully wet photo
  // without sand, surveyStreets restores exactly 1 - (1-x)*y of land.
  assert.ok(Math.abs(day(.2,.375)-.70)<1e-10,'the crossing contributes distance before its weight is removed');
  assert.ok(Math.abs(day(.3,.3)-.79)<1e-10,'the diagonal also contributes to the filter');
  assert.equal(day(0,.5),.5,'half of the footprint is at grade');
  assert.ok(day(0,.49)>.5 && day(0,.51)<.5,'the bridge side remains water');
  assert.equal(day(1,1),0,'a diagonal without a pier stays wet');
  assert.equal(day(1,0),0,'the service road alone does not extend the pier');
  const east=location(8192+t(1),8192.5);
  assert.equal(pierAt(mask,size,(east.lon+180)*16384/360-8192,t(0),false),0,
    'longitude round-off cannot bring the pier back at the next texel centre');
  assert.equal(day(0,1),0,'an elevated span does not dry the channel');
  assert.equal(day(.8,1),0,'a bridge and an off-pier road cannot supply pier support');
  // The raised texel can also be just outside the polygon. At rd=0
  // the shader covers half the road before excluding the raised share.
  pixels.set([130,0,255,6*32],4*(i+1));
  mask=pierContacts(pixels.buffer,false,support);
  const linear=byte=>((byte/255+.055)/1.055)**2.4;
  const edge=(linear(198)-6/14)/(linear(198)-linear(130));
  assert.ok(Math.abs(day(edge,0)-.5*(1-edge))<1e-10,'filter unequal sRGB distances at the pier boundary');
  pixels.fill(0);
  pixels.set([16,16,0,255],4*i);
  pixels.set([16,16,1,255],4*(i+1));
  pixels.set([16,15,0,255],4*(i+size));
  pixels.set([16,16,0,0],4*(i+size+1));
  mask=pierContacts(pixels.buffer,true);
  assert.equal(mask.byteLength,size*size/8);
  assert.equal(sample(.5,0),.5,'blend support once, without squaring alpha');
  assert.equal(sample(.5,.5),.25,'lamps and fully transparent pixels give no support');
});

if(process.argv.includes('--webgl'))test('mapped piers stay dry at night, bridges keep the water beneath',{timeout:15000},async()=>{
  const {withWorldPage}=await import('../tools/qa/world-page.mjs');
  const deck=x=>[[x,1000],[x+720,1000],[x+720,3000],[x,3000]];
  const tile=vectors([[{class:'pier'},deck(660),3],[{class:'pier',brunnel:'bridge'},deck(2710),3]],
    {water:[[{class:'ocean'},[[0,0],[4096,0],[4096,4096],[0,4096]],3]]});
  const {archiveRoute}=await import('../tools/qa/world-archive.mjs');
  const hits=await withWorldPage(page=>page.evaluate(async input=>{
    const {wetAt,pierAt}=await import('/src/maps/world/coast-contact.js');
    const worker=new Worker('/js/dunya-2712-v1/map-worker.js'),hits=[];
    try {
      for(const size of [512,768])for(const night of [false,true]){
        const bytes=Uint8Array.from(input).buffer;
        const mask=await new Promise((resolve,reject)=>{
          worker.onmessage=e=>e.data.wet&&e.data.pier?resolve(e.data):reject(Error('missing water mask'));
          worker.onerror=reject;
          worker.postMessage({id:hits.length+1,size,night,bytes,z:14,lat:0},[bytes]);
        });
        hits.push({
          wet:[.25,.5,.75].map(u=>wetAt(mask.wet,size,u,.5)),
          pier:[.25,.5,.75].map(u=>pierAt(mask.pier,size,u,.5,night)),size,night,bytes:mask.pier.byteLength,
        });
      }
      return hits;
    } finally {worker.terminate();}
  },Array.from(gzipSync(tile))),{domOnly:true,serve:archiveRoute()});
  assert.equal(hits.length,4);
  for(const h of hits){
    assert.deepEqual(h.wet,[false,true,true]);
    assert.deepEqual(h.pier,[1,0,0]);
    const extra=h.bytes-h.size*h.size/8;
    assert.ok(extra>=0 && extra<=4*2*h.size,'sparse antialiased perimeter only');
  }
});

// A dry intermediate vector mask is insufficient if an all-water
// photograph or the final night shader can submerge the pier again.
if(process.argv.includes('--webgl'))test('a pier remains land over a transparent survey, without a beach',{timeout:35000},async()=>{
  const {withWorldPage}=await import('../tools/qa/world-page.mjs');
  const {archiveRoute}=await import('../tools/qa/world-archive.mjs');
  const origin=location(811.5,8351.5);
  const deck=x=>[[x-48,1536],[x+48,1536],[x+48,2560],[x-48,2560]];
  const tile=vectors([[{class:'pier'},deck(1968),3],
    [{class:'pier'},deck(1328),3],[{class:'service'},[[1281,1550],[1281,2540]]],[{class:'pier',brunnel:'bridge'},deck(2208),3]],
    {water:[[{class:'ocean'},[[-32,-32],[4160,-32],[4160,4160],[-32,4160]],3]]});
  const result=await withWorldPage(page=>page.evaluate(async({origin,tile})=>{
    const {loadWorldAssets}=await import('/src/maps/world/game-data.js');
    const {worldScene}=await import('/tools/qa/world-scene.mjs');
    await loadWorldAssets(new URL('/js/dunya-2712-v1/',document.baseURI),new URLSearchParams('live=0'));
    const canvas=new OffscreenCanvas(512,512);
    canvas.getContext('2d').clearRect(0,0,512,512);
    const wet=await canvas.convertToBlob({type:'image/webp'});
    const surface=globalThis.irtifaSurface,has=globalThis.irtifaHasAsset;
    globalThis.irtifaSurface=(k,s)=>k.startsWith('s2/')?wet.arrayBuffer():surface(k,s);
    globalThis.irtifaHasAsset=k=>k.startsWith('s2/')||k.startsWith('osm/')||has(k);
    globalThis.irtifaVector=key=>key==='811-8351'?Uint8Array.from(tile).buffer:null;
    const result=[];
    for(const night of [false,true]){
      const size=480,altitude=480;
      const scene=await worldScene({origin,width:size,height:size,altitude,archive:false,night});
      const {floor,renderer,camera}=scene;
      camera.rotation.x=-Math.PI/2;
      const u=floor.surveyPages;
      try{
        await scene.settle((s,ms)=>!s.warming && ms>650 && s.cover &&
          u.uPhotoPage.value.slice(18,27).every(p=>p.z===1&&p.w===2) &&
          u.uCoverSlots.value.some(p=>p.x===811 && p.y===8351 && p.w>=1 && p.z===1));
        const gl=renderer.getContext();
        const width=2*altitude*Math.tan(camera.fov*Math.PI/360);
        const step=40030228.88*Math.cos(origin.lat*Math.PI/180)/16384/4096;
        // 1920*(size-2)/4096 ends in 1/16 at both supported sizes.
        // The left edge has 15/16 coverage over transparent water.
        const edge=(128-.4375*4096/(u.uCoverMap.value.image.width-2))*step;
        const offset=step*80;
        const sample=(x,n=9)=>{
          const p=new Uint8Array(n*n*4),half=Math.floor(n/2);
          gl.readPixels(Math.floor(size*(.5+(x-camera.position.x)/width))-half,size/2-half,n,n,gl.RGBA,gl.UNSIGNED_BYTE,p);
          return {wet:floor.isWater(x,0),rgb:[0,1,2].map(k=>p.filter((_,i)=>i%4===k).reduce((a,b)=>a+b,0)/(n*n))};
        };
        const row={night,pier:sample(-offset),edge:sample(-edge,1),sea:sample(0),bridge:sample(2*offset),error:gl.getError()};
        if(!night) {
          // This edge covers only 5/8 of the texel. The final service road
          // raises the signed distance into the dry part of its field.
          const inner=u.uCoverMap.value.image.width-2;
          const lane=(1280+.125*4096/inner-2048)*step;
          camera.position.x=lane;
          camera.updateMatrixWorld();
          renderer.render(scene.scene,camera);
          row.lane=sample(lane,1);
          // The next tap is on the same road, 40% of a pixel outside
          // the pier marker. The rendered red distance remains dry.
          const beside=lane-.4*4096*step/inner;
          camera.position.x=beside;
          camera.updateMatrixWorld();
          renderer.render(scene.scene,camera);
          row.beside=sample(beside,1);
        }
        const mark=u.uCoverSlots.value.find(p=>p.x===811&&p.y===8351);
        mark.z=0;
        row.hidden=floor.isWater(-offset,0);
        mark.z=1;
        mark.x+=25;
        row.evicted=floor.isWater(-offset,0);
        mark.x-=25;
        for(const v of u.uPhotoPage.value)v.z=0;
        row.gap=floor.isWater(-offset,0);
        result.push(row);
      }finally{scene.dispose();}
    }
    return result;
  },{origin,tile:Array.from(gzipSync(tile))}),{serve:archiveRoute()});
  for(const r of result) {
    const note=JSON.stringify(result);
    assert.equal(r.error,0,note);
    assert.equal(r.pier.wet,false,note);
    assert.ok(r.edge.rgb[0]>r.sea.rgb[0]+1,note);
    assert.equal(r.edge.wet,false,note);
    if(!r.night) {
      assert.ok(r.lane.rgb[0]>r.sea.rgb[0]+1,note);
      assert.equal(r.lane.wet,false,note);
      assert.ok(r.beside.rgb[0]>r.sea.rgb[0]+1,note);
      assert.equal(r.beside.wet,false,note);
    }
    assert.equal(r.sea.wet,true,note);
    assert.equal(r.bridge.wet,true,note);
    assert.equal(r.gap,false,note);
    assert.equal(r.hidden,true,note);
    assert.equal(r.evicted,true,note);
    assert.ok(r.pier.rgb[0]>r.sea.rgb[0]+1,note);
  }
});

// Exercise the actual flight surface, terrain material and worker. Give
// both sides an empty native photograph to reproduce an overexposure gap.
if(process.argv.includes('--webgl'))test('a visible dry beach is dry on wheel contact',async()=>{
  const {withWorldPage}=await import('../tools/qa/world-page.mjs');
  const {archiveRoute}=await import('../tools/qa/world-archive.mjs');
  const origin=location(811.5,8351.5);
  const result=await withWorldPage(page=>page.evaluate(async({origin,tile})=>{
    const {loadWorldAssets}=await import('/src/maps/world/game-data.js');
    const {worldScene}=await import('/tools/qa/world-scene.mjs');
    await loadWorldAssets(new URL('/js/dunya-2712-v1/',document.baseURI),new URLSearchParams('live=0'));
    const canvas=new OffscreenCanvas(512,512);
    canvas.getContext('2d').clearRect(0,0,512,512);
    const blank=await canvas.convertToBlob({type:'image/webp'});
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#dbb474';
    ctx.fillRect(0,0,512,512);
    const dry=await canvas.convertToBlob({type:'image/webp'});
    const surface=globalThis.irtifaSurface,has=globalThis.irtifaHasAsset;
    globalThis.irtifaSurface=(key,s)=>key.startsWith('s2/')?(key.startsWith('s2/1/')?dry:blank).arrayBuffer():surface(key,s);
    globalThis.irtifaHasAsset=k=>k.startsWith('s2/')||k.startsWith('osm/')||has(k);
    globalThis.irtifaVector=key=>key==='811-8351'?Uint8Array.from(tile).buffer:null;
    const size=480,altitude=480;
    const scene=await worldScene({origin,width:size,height:size,altitude,archive:false});
    const {floor,settle,renderer,camera,dispose}=scene;
    camera.rotation.x=-Math.PI/2;
    const u=floor.surveyPages;
    try{
      await settle((s,ms)=>!s.warming && ms>700 && s.cover &&
        u.uPhotoPage.value.slice(18,27).every(p=>p.z===1) &&
        u.uCoverSlots.value.some(p=>p.x===811 && p.y===8351 && p.w===2 && p.z===1));
      const gl=renderer.getContext();
      function sample(x){
        const width=2*altitude*Math.tan(camera.fov*Math.PI/360);
        const pixels=new Uint8Array(13*13*4);
        const left=Math.floor(size*(.5+x/width))-6;
        if(left<0 || left+13>size)throw Error('shoreline sample outside the camera');
        gl.readPixels(left,size/2-6,13,13,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        const mean=[0,1,2].map(k=>Math.round(pixels.filter((_,i)=>i%4===k).reduce((a,b)=>a+b,0)/169));
        return {height:floor.getHeight(x,0),wet:floor.isWater(x,0),mean};
      }
      const tileM=40030228.88*Math.cos(origin.lat*Math.PI/180)/16384;
      const result={dry:sample(-53),rim:sample((.432-.5)*tileM),sea:sample(53),
        inland:floor.isWater(-390,0),error:gl.getError()};
      // Keep a dry 1° survey and evict the local 4/20/50 rings.
      // The visible ocean polygon must remain water before, during and
      // after a wet photograph arrives over the same position.
      const pages=u.uPhotoPage.value;
      const fine=pages.slice(9).filter(p=>p.w===2);
      const ages=fine.map(p=>p.z);
      const coarseReady=pages.slice(0,9).some(p=>p.w===2&&p.z===1);
      for(const p of fine)p.z=0;
      scene.render(0);
      result.coarseReady=coarseReady;
      result.coast=sample(53);
      result.bank=sample(-53);
      result.loading=[];
      for(const z of [.1,.25,.5,.75,.9,1]){
        fine.forEach((p,i)=>p.z=ages[i]*z);
        result.loading.push(floor.isWater(53,0));
      }
      // Force an eviction at sea level while the surveyed beach persists.
      for(const p of u.uPhotoPage.value)p.z=0;
      return {...result,level:floor.levelAt(-53,0),gap:floor.isWater(-53,0),
        offshore:floor.isWater(53,0)};
    } finally {dispose();}
  },{origin,tile:Array.from(gzipSync(sea()))}),{serve:archiveRoute()});
  assert.equal(result.error,0);
  assert.ok(result.coarseReady,JSON.stringify(result));
  assert.ok(result.bank.mean[0]>result.coast.mean[0]+30,JSON.stringify(result));
  assert.equal(result.bank.wet,false,JSON.stringify(result));
  assert.equal(result.coast.wet,true,JSON.stringify(result));
  assert.ok(result.loading.every(Boolean),'a late wet page cannot cause a second contact transition');
  assert.equal(result.dry.wet,false,JSON.stringify(result));
  assert.equal(result.sea.wet,true,JSON.stringify(result));
  assert.equal(result.rim.wet,false,JSON.stringify(result));
  assert.ok(result.rim.mean[0]>result.sea.mean[0]+30,JSON.stringify(result));
  assert.equal(result.inland,true,'a distant hole cannot be filled with beach sand');
  assert.ok(result.level>=0 && result.dry.height===0,JSON.stringify(result));
  assert.equal(result.gap,false,'a visible beach stays dry when the photograph disappears');
  assert.equal(result.offshore,true,'open water stays wet with a valid zero-height map');
  assert.ok(result.dry.mean[0]>result.sea.mean[0]+30,JSON.stringify(result));
});
