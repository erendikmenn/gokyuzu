import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group,PerspectiveCamera} from 'three';
import {regionCatalog} from '../src/maps/world/region-grid.js';
import {streamRegions} from '../src/maps/world/region-stream.js';
import {routeProjection} from '../src/maps/world/game-route.js';
import {terrainInputs} from '../src/world-sf/terrain-inputs.js';

const sf={lon:-122.4,lat:37.78},ist={lon:28.97,lat:41.02};
const utm=routeProjection(ist,sf),camera=new PerspectiveCamera();
const [x,north]=utm.fwd(sf.lon,sf.lat),arrival={x,z:-north,y:2000},sea={x:2400000,z:20000,y:2000};
const catalog=regionCatalog({loadJSON:async path=>JSON.parse(await readFile(path,'utf8'))});
const metadata=await catalog.read('sf');
const registry={sf:{id:'sf',assets:'assets/sf/',data:'data/sf/'}};
const flush=()=>new Promise(done=>setImmediate(done));
const calls=[];
function request(name,init={}) {
  const {signal}=init;
  return new Promise((resolve,reject)=>calls.push({name:name.split('/').at(-1),signal,resolve,reject}));
}
const regions={read:id=>request(id)};
let mounts=0,disposed=0,released=0;
function start(initial=false){
  const context={map:{fields:[],regions,utm},playable:!initial,loader:{loadJSON:request},focus:initial?arrival:sea};
  const original={object:new Group(),stats:{},getHeight:()=>1,levelAt:()=>1,isWater:()=>true,
    update(){},showGlobe(value){this.visible=value;},dispose(){},updateSigns(){}};
  return streamRegions(context,original,registry,{
    terrainInputs:(assets,signal)=>terrainInputs(assets,signal,request,request),
    async terrain(ctx){
      const buf=await ctx.terrainInputs.index(),wave=await ctx.terrainInputs.waves();
      assert.equal(buf.byteLength,90);
      assert.equal(wave.name,'live');
      mounts++;
      return {tree:{},object:new Group(),getHeight:()=>29,isWater:()=>false,update(){},
        dispose(){disposed++;}};
    },
    layers:[],
  });
}
function move(game,where) {
  camera.position.copy(where);
  game.update(1/60,camera);
}
function batch(){
  const group=calls.splice(0);
  assert.deepEqual(group.map(r=>r.name).sort(),['index.bin','landmarks.json','packs.json','sf','waves_lo.png']);
  const [first,...rest]=group.filter(r=>r.signal);
  assert.equal(rest.length,3);
  assert.ok(rest.every(r=>r.signal===first.signal));
  assert.equal(group.find(r=>r.name==='sf').signal,undefined,'navigation keeps its shared directory');
  return Object.fromEntries(group.map(r=>[r.name,r]));
}
function late(previous) {
  const index=new ArrayBuffer(84);
  previous.sf.resolve(metadata);
  previous['index.bin'].resolve(index);
  previous['waves_lo.png'].resolve({name:'old',close(){released++;}});
  previous['packs.json'].reject(new Error('late 502'));
  previous['landmarks.json'].resolve({});
  return index;
}
const game=start();
await game.ready;
move(game,arrival);
move(game,arrival);
const cancelled=batch();
move(game,sea);
assert.ok(cancelled['index.bin'].signal.aborted);
await flush();
assert.equal(game.stats.regionLoading,null,'a stalled directory cannot block a new approach');
assert.equal(mounts,0);
move(game,arrival);
const next=batch();
const stale=late(cancelled);
next['index.bin'].resolve(new ArrayBuffer(90));
next.sf.resolve(metadata);
next['landmarks.json'].resolve({});
next['waves_lo.png'].resolve({name:'live',close(){throw Error('live picture was released');}});
await flush();
assert.equal(stale.byteLength,0);
assert.equal(released,1);
assert.equal(mounts,0,'wait for the actual pack manifest');
next['packs.json'].resolve({});
await flush();
move(game,arrival);
assert.equal(game.stats.region,'sf');
assert.equal(game.visible,false);
assert.equal(game.getHeight(x,-north),29);
assert.ok(!game.stats.regionError);
assert.equal(mounts,1);
assert.equal(calls.length,0);
game.dispose();
assert.equal(disposed,1);
const quit=start();
await quit.ready;
move(quit,arrival);
const last=batch();
quit.dispose();
assert.ok(last['waves_lo.png'].signal.aborted);
const bytes=late(last);
await flush();
assert.equal(bytes.byteLength,0);
assert.equal(released,2);
assert.equal(mounts,1);
assert.equal(quit.object.children.length,0);
// Starting directly inside the original survey also opens both terrain
// files before the navigation directory, pack or landmark list resolves.
const cold=start(true);
const first=batch();
first['index.bin'].resolve(new ArrayBuffer(90));
first['waves_lo.png'].resolve({name:'live',close(){throw Error('released a claimed wave');}});
first.sf.resolve(metadata);
first['landmarks.json'].resolve({});
first['packs.json'].resolve({});
await cold.ready;
assert.equal(calls.length,0);
assert.equal(cold.stats.region,'sf');
assert.equal(mounts,2);
cold.dispose();
assert.equal(disposed,2);
console.log('PASS simultaneous region start, quick re-entry, single consumer, late abort and disposal');
