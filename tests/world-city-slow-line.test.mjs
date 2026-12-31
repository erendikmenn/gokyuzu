import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { named } from '../src/maps/world/city-styles.js';

// On a slow line the world's cities start with the small facade atlas and
// take the full one in flight. Only the files that are asked for matter
// here: the encoder, the atlas loader and the country sets are stand-ins.
const asked=[],regions=[],released=[];
const net={down:new Set(),missing:new Set(),set:null,bare:false};
globalThis.__slowLine={
  encoder:{family:'bc'},
  async atlas(url,{spare}){
    asked.push(url);
    if(net.down.has(url))throw new TypeError('Failed to fetch');
    if(net.missing.has(url))throw Object.assign(new Error('404'),{status:404});
    const part=name=>({name,color:{setRGB(){}},defines:{},onBeforeCompile(){},customProgramCacheKey:()=>'',dispose(){released.push(url+name);},roof:spare[7]});
    return {meta:{cell:/256/.test(url)?256:/128/.test(url)?128:512},textures:[],uniforms:{uCityNight:{value:0}},
      material:part('near'),materialFar:part('far'),materialFarBatch:part('batch')};
  },
  async fill(atlas,id){
    regions.push(id+'/'+atlas.meta.cell);
    if(net.bare)throw new TypeError('Failed to fetch');
    if(atlas.meta.cell===512)await net.set?.();
    atlas.material.roof=id;
    return true;
  }
};
const swap={
  'gpu-bc.js':['textureEncoder','export const textureEncoder=async()=>globalThis.__slowLine.encoder;'],
  'city_material.js':['createCityMaterial','export const createCityMaterial=(r,url,a,k,e,state)=>globalThis.__slowLine.atlas(url,state);'],
  'city-regional.js':['fillRegion','export const fillRegion=(r,e,atlas,id)=>globalThis.__slowLine.fill(atlas,id);']
};
const hooks=registerHooks({
  resolve(name,context,next){
    const file=name.split('/').pop();
    if(!swap[file]||!context.parentURL?.endsWith('/city-materials.js'))return next(name,context);
    const real=next(name,context).url;
    return {url:'data:text/javascript,'+encodeURIComponent(`export * from '${real}';`+swap[file][1]),shortCircuit:true};
  }
});
const { cityMaterials }=await import('../src/maps/world/city-materials.js');
hooks.deregister();

const FULL='assets/sf/city/atlas/',SMALL='assets/sf/city/packs/atlas_256/',TINY='assets/sf/city/packs/atlas_128/';
let clock=1000;
const now=performance.now,timeout=globalThis.setTimeout;
performance.now=()=>clock;
globalThis.setTimeout=f=>setImmediate(f); // (the wait for a country's set)
const settle=async()=>{for(let i=0;i<20;i++)await new Promise(setImmediate);};
function start({slowLine=true,id='high',deviceClass='desktop',playable=false,at=[48.857,2.352]}={}) {
  asked.length=regions.length=released.length=0;
  net.down.clear();net.missing.clear();net.set=null;net.bare=false;
  const ctx={slowLine,playable,quality:{id,deviceClass},renderer:{isWebGLRenderer:true}},stats={};
  const city=cityMaterials(ctx,false,stats);
  // As the game does: every frame says where it is and asks for the atlas.
  const fly=async seconds=>{
    for(let t=0;t<seconds;t++){city.visit(...at);city.load();await settle();clock+=1000;}
  };
  return {ctx,stats,city,fly};
}
try {
  {
    const {ctx,stats,city,fly}=start();
    await fly(20);
    assert.deepEqual(asked,[SMALL],'nothing more behind the loading screen');
    ctx.playable=true;
    await fly(5);
    assert.deepEqual(asked,[SMALL],'the first seconds of the flight have the line for themselves');
    await fly(5);
    assert.deepEqual(asked,[SMALL,FULL]);
    assert.equal(stats.cityAtlas,'sf-512');
    assert.deepEqual(regions,['france/256','france/512'],'the country comes with it');
    city.select(true);
    assert.equal(released.filter(x=>x.startsWith(SMALL)).length,3,'the small one is given back');
    await fly(60);
    assert.deepEqual(asked,[SMALL,FULL],'once');
    city.dispose();
  }
  {
    // A lost connection: the small one stays up, the full one is tried again.
    const {ctx,stats,city,fly}=start();
    await fly(2);
    ctx.playable=true;net.down.add(FULL);
    await fly(9);
    assert.equal(stats.cityAtlas,'sf-256');
    assert.equal(released.length,0);
    net.down.clear();
    await fly(90);
    assert.equal(stats.cityAtlas,'sf-512');
    city.dispose();
  }
  {
    // A file that is not there is not asked for again.
    const {ctx,stats,city,fly}=start();
    await fly(2);
    ctx.playable=true;net.missing.add(FULL);
    await fly(90);
    assert.deepEqual(asked,[SMALL,FULL]);
    assert.equal(stats.cityAtlas,'sf-256');
    city.dispose();
  }
  {
    // The line fails during the start: the smallest first, then both steps.
    const {ctx,stats,city,fly}=start();
    net.down.add(SMALL);
    await fly(1);
    assert.equal(stats.cityAtlas,'sf-128');
    net.down.clear();ctx.playable=true;
    await fly(90);
    assert.equal(stats.cityAtlas,'sf-512');
    city.dispose();
  }
  {
    // Turned down to low meanwhile: not before the player leaves it again.
    const {ctx,city,fly}=start(),high=ctx.quality;
    await fly(2);
    ctx.playable=true;ctx.quality={...high,id:'low'};
    await fly(30);
    assert.deepEqual(asked,[SMALL]);
    ctx.quality=high;
    await fly(10);
    assert.deepEqual(asked,[SMALL,FULL]);
    city.dispose();
  }
  {
    // The country's set takes long: its small one stays up until then.
    const {ctx,stats,city,fly}=start();
    let there;
    net.set=()=>new Promise(done=>{there=done;});
    await fly(2);
    ctx.playable=true;
    await fly(40);
    assert.deepEqual(regions,['france/256','france/512']);
    assert.equal(stats.cityAtlas,'sf-256','no walls of San Francisco in Paris');
    there();
    await fly(1);
    assert.equal(stats.cityAtlas,'sf-512');
    city.dispose();
  }
  {
    // It does not come at all: the same, and both are tried again.
    const {ctx,stats,city,fly}=start();
    net.set=()=>{throw new TypeError('Failed to fetch');};
    await fly(2);
    ctx.playable=true;
    await fly(9);
    assert.equal(stats.cityAtlas,'sf-256');
    assert.equal(released.filter(x=>x.startsWith(FULL)).length,3,'the bare one is given back');
    net.set=null;
    await fly(90);
    assert.equal(stats.cityAtlas,'sf-512');
    assert.equal(regions.at(-1),'france/512');
    city.dispose();
  }
  {
    // Little memory, and the line fails during the start: up to the small one.
    const {ctx,stats,city,fly}=start({deviceClass:'entry'});
    net.down.add(SMALL);
    await fly(1);
    assert.equal(stats.cityAtlas,'sf-128');
    net.down.clear();ctx.playable=true;
    await fly(90);
    assert.equal(stats.cityAtlas,'sf-256');
    assert.ok(!asked.includes(FULL));
    city.dispose();
  }
  {
    // Low after a lost connection: no second try before the player leaves it.
    const {ctx,city,fly}=start(),high=ctx.quality;
    await fly(2);
    ctx.playable=true;net.down.add(FULL);
    await fly(8);
    assert.deepEqual(asked,[SMALL,FULL]);
    net.down.clear();ctx.quality={...high,id:'low'};
    await fly(90);
    assert.deepEqual(asked,[SMALL,FULL]);
    ctx.quality=high;
    await fly(2);
    assert.deepEqual(asked,[SMALL,FULL,FULL]);
    city.dispose();
  }
  // The browser saves data, or the computer has little memory for two atlases.
  for(const [says,files] of [[{connection:{saveData:true}},[SMALL]],[{deviceMemory:4},[SMALL]],[{deviceMemory:8},[SMALL,FULL]]]) {
    const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator');
    Object.defineProperty(globalThis,'navigator',{value:{onLine:true,...says},configurable:true});
    try {
      const {ctx,city,fly}=start();
      await fly(2);ctx.playable=true;await fly(30);
      assert.deepEqual(asked,files,JSON.stringify(says));
      city.dispose();
    } finally {
      if(saved)Object.defineProperty(globalThis,'navigator',saved);
      else delete globalThis.navigator;
    }
  }
  // The roofs until the country's set is there: grey in Paris, red in Rome, and
  // the full atlas takes over what the small one shows.
  for(const [at,id,standIn] of [[[48.857,2.352],'france','roof_gravel'],[[41.9,12.48],'italy','roof_tile']]) {
    const {ctx,stats,city,fly}=start({at}),roof=()=>city.select(true).roof;
    net.bare=true;
    await fly(2);
    assert.equal(roof(),named[standIn].index,id);
    ctx.playable=true;
    await fly(10);
    assert.equal(stats.cityAtlas,'sf-512');
    assert.equal(roof(),named[standIn].index,id+' after the full atlas');
    net.bare=false;
    await fly(90);
    assert.equal(roof(),id);
    city.dispose();
  }
  {
    // From Zurich over Rome out to sea before any set came: the full atlas
    // has the roofs of the last country.
    const at=[47.37,8.54],{ctx,stats,city,fly}=start({at}),roof=()=>city.select(true).roof;
    net.bare=true;
    await fly(2);
    assert.equal(roof(),named.roof_gravel.index);
    ctx.playable=true;
    at.splice(0,2,41.9,12.48);await fly(1);
    at.splice(0,2,41,10.8);await fly(10);
    assert.equal(stats.cityAtlas,'sf-512');
    assert.equal(roof(),named.roof_tile.index);
    city.dispose();
  }
  {
    // A set that is there stays through the exchange.
    const {ctx,stats,city,fly}=start({at:[41.9,12.48]}),seen=new Set();
    await fly(2);
    ctx.playable=true;
    for(let i=0;i<40;i++){await fly(1);seen.add(city.select(true).roof);}
    assert.equal(stats.cityAtlas,'sf-512');
    assert.deepEqual([...seen],['italy']);
    city.dispose();
  }
  for(const [options,only] of [[{slowLine:false},FULL],[{id:'low'},SMALL],[{deviceClass:'tablet'},SMALL],[{deviceClass:'phone'},TINY],[{deviceClass:'entry'},SMALL],[{deviceClass:'software'},SMALL],[{slowLine:false,deviceClass:'entry'},FULL]]) {
    const {ctx,city,fly}=start(options);
    await fly(2);ctx.playable=true;await fly(30);
    assert.deepEqual(asked,[only],JSON.stringify(options));
    city.dispose();
  }
} finally {performance.now=now;globalThis.setTimeout=timeout;}
console.log('PASS world cities start small on a slow line and take the full facades in flight');
