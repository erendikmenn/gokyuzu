// SF and the national Turkish chart warm the next HUD image from a render
// callback. A failed prefetch must not become another render loop.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group} from 'three';
import {MAPS} from '../src/maps/index.js';
import {streamRegions} from '../src/maps/world/region-stream.js';
import {regionCatalog} from '../src/maps/world/region-grid.js';
import {routeProjection} from '../src/maps/world/game-route.js';

const loadJSON=path=>path.endsWith('packs.json')?{}:readFile(path,'utf8').then(JSON.parse);
const regions=regionCatalog({loadJSON});
const sf={lon:-122.4,lat:37.78},lagoon={lon:29.1028,lat:36.5402};
const utm=routeProjection(sf,lagoon);
for(const [id,target] of [['sf',sf],['tr',lagoon]]){
  const [x,n]=utm.fwd(target.lon,target.lat),focus={x,z:-n,y:1000};
  const ctx={focus,map:{utm,fields:[],regions},loader:{loadJSON}};
  const world=streamRegions(ctx,{object:new Group(),stats:{},showGlobe(){},update(){},dispose(){},updateSigns(){}},
    MAPS,{async terrain(){return {object:new Group(),tree:{},update(){},dispose(){}};},layers:[]});
  await world.ready;
  const inside=world.chartAt(focus);
  assert.equal(inside.image,id==='sf'?'bay-map':'tr-map');
  // Walk straight south in the loaded artwork until the native square ends.
  const [,,a,b]=inside.axes;
  const at=d=>({x:focus.x+d*a,z:focus.z+d*b,y:focus.y});
  let end=0;
  while(end<1300000&&world.chartAt(at(end))===inside)end+=250;
  assert.ok(end>2600&&end<1300000);
  const p=at(end-1600);
  assert.equal(world.chartAt(p),inside);
  let attempts=0,calls=0,down=true;
  globalThis.document={createElement(){
    attempts++;
    const ctx={fillRect(){},drawImage(){},getImageData(){return {data:new Uint8ClampedArray(4)};},putImageData(){}};
    return {getContext:()=>ctx};
  }};
  globalThis.irtifaHasAsset=()=>false;
  globalThis.irtifaAtlas=async()=>{calls++;return down?null:{close(){}};};
  ctx.playable=true;
  for(let i=0;i<25;i++){
    assert.equal(world.chartAt(p),inside);
    await new Promise(setImmediate);
  }
  assert.equal(attempts,1,id+' allocates just one HUD sheet');
  const first=calls;
  assert.ok(first>0);
  // An explicit request across the same boundary can recover immediately.
  down=false;
  const outside=world.chartAt(at(end+500));
  assert.equal(typeof outside.image,'function');
  assert.ok((await outside.image())?.img);
  assert.equal(calls,first*2);
  await outside.image();
  assert.equal(calls,first*2);
  delete globalThis.document;
  delete globalThis.irtifaAtlas;
  delete globalThis.irtifaHasAsset;
  world.dispose();
}
console.log('PASS SF and Turkish chart edge preloads stop after one failure and allow an explicit retry');
