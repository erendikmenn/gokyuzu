import assert from 'node:assert/strict';
import * as T from 'three';
import { parisPark } from '../src/maps/world/paris-park.js';
import { createGameTerrain } from '../src/maps/world/game-terrain.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const { Group }=T;

const x=1012356,z=-2678440;
const utm={ fwd:(lon,lat)=>[x+(lon-2.2945)*73300,-z+(lat-48.85837)*111319] };
for(const night of [0,1]) {
  const scene=new Group();
  let h=0, samples=0;
  const park=parisPark(scene,utm,night,()=>{ samples++; return h; });
  park.update({x:x+90000,z});
  assert.equal(scene.children.length,0);
  park.update({x,z});
  const [trees,bridge]=scene.children;
  assert.equal(trees.count,4010);
  assert.ok(trees.boundingSphere.radius<1500);
  assert.ok(Math.abs(bridge.position.x-x+178)<2);
  assert.ok(Math.abs(bridge.position.z-z+166)<2);
  assert.ok(trees.instanceMatrix.array.every(Number.isFinite));
  assert.ok(bridge.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(bridge.geometry.index.count<1500);
  h=34;
  for(let i=0;i<24;i++) {
    samples=0;
    park.update({x,z});
    assert.ok(samples<180);
  }
  for(let i=0;i<trees.count;i++) assert.equal(trees.instanceMatrix.array[16*i+13],34);
  assert.equal(bridge.position.y,40);
  const near=trees.geometry.drawRange.count;
  park.update({x:x+4000,z,altitudeM:900});
  assert.ok(trees.geometry.drawRange.count<=near/4);
  assert.ok(trees.geometry.drawRange.start===near);
  park.update({x,z,altitudeM:4900});
  assert.ok(!trees.visible && !bridge.visible);
  park.update({x,z,altitudeM:600});
  assert.ok(trees.visible && bridge.visible);
  assert.equal(trees.geometry.drawRange.count,near);
  let releases=0;
  for(const asset of [trees,trees.geometry,trees.material,bridge.geometry]) {
    asset.addEventListener('dispose',()=>releases++);
  }
  park.update({x:x+9500,z});
  // The material keeps its programs for the next visit.
  assert.equal(releases,3);
  assert.equal(scene.children.length,0);
  park.update({x,z});
  assert.equal(scene.children.length,2);
  releases=0;
  park.dispose();
  assert.equal(releases,1);
  park.update({x,z});
  assert.equal(scene.children.length,0);
}
// The bright side of the crowns stays in the south-west, where the sun is, in
// a grid that turns on the way. Where the sun is fixed in the grid (WebGPU),
// so is the bright side.
for(const [turn,sunTurns] of [[0,true],[1.3,true],[-2.1,true],[1.3,false]]) {
  const c=Math.cos(turn),s=Math.sin(turn),scene=new Group();
  let fwd=utm.fwd;
  const park=parisPark(scene,{fwd:(lon,lat)=>fwd(lon,lat)},0,()=>0,{sunTurns});
  park.update({x,z});
  fwd=(lon,lat)=>{const [e,n]=utm.fwd(lon,lat);return [x+c*(e-x)-s*(n+z),-z+s*(e-x)+c*(n+z)];};
  park.reproject();
  park.update({x,z});
  const {position:p,color}=scene.children[0].geometry.attributes;
  let east=0,north=0;
  for(let i=0;i<p.count;i++){east+=p.getX(i)*color.getX(i);north-=p.getZ(i)*color.getX(i);}
  const want=-.75*Math.PI+(sunTurns?turn:0),got=Math.atan2(north,east);
  assert.ok(Math.cos(got-want)>.999,`${turn} ${sunTurns}: ${got} for ${want}`);
}
{
  // In flight: linked from afar, built hidden a part a frame, shown at 7 km.
  const scene=new Group(),asked=[];
  let h=30,samples=0,most=0;
  const ctx={playable:false,renderer:{isWebGLRenderer:true},
    precompile:stand=>{asked.push(stand);return Promise.reject(Error('lost'));}};
  const park=parisPark(scene,utm,.5,()=>{samples++;return h;},ctx);
  const fly=(d,frames=1,altitudeM=0)=>{
    for(let i=0;i<frames;i++) {
      samples=0;
      park.update({x:x+d,z,altitudeM});
      most=Math.max(most,samples);
    }
  };
  const seen=()=>scene.children.length===2&&scene.children.every(m=>m.visible);
  fly(29000);
  assert.equal(asked.length,0,'the loading screen links with the scene');
  ctx.playable=true;
  fly(31000);
  assert.equal(asked.length,0);
  fly(29000,3);
  assert.equal(asked.length,1);
  fly(8900,20);
  assert.equal(scene.children.length,0);
  fly(8700);
  assert.equal(scene.children.length,0,'not all in the first frame');
  // The last work on the trees, and the bridge in a frame after it.
  const {computeBoundingSphere}=T.InstancedMesh.prototype;
  let bounds=0,frames=0;
  T.InstancedMesh.prototype.computeBoundingSphere=function(){bounds=frames;return computeBoundingSphere.call(this);};
  while(!scene.children.length&&frames<20){frames++;fly(8600);}
  T.InstancedMesh.prototype.computeBoundingSphere=computeBoundingSphere;
  assert.ok(bounds&&frames>bounds,'the bridge has a frame of its own');
  assert.equal(scene.children.length,2);
  assert.ok(most<=900,'trees placed in one frame: '+most);
  assert.ok(!seen());
  const [trees,bridge]=scene.children;
  const {material}=trees;
  // The stand-in has what the programs of both depend on.
  const [flat,tree]=asked[0].children;
  assert.equal(material.name,'world-painted');
  assert.ok(flat.material===material&&tree.material===material&&bridge.material===material);
  assert.ok(!flat.isInstancedMesh&&tree.isInstancedMesh&&tree.instanceColor);
  for(const name of ['position','color'])
    for(const [a,b] of [[flat,bridge],[tree,trees]])
      assert.equal(a.geometry.attributes[name].itemSize,b.geometry.attributes[name].itemSize);
  assert.ok(Math.abs(material.color.r-.1)<1e-9);
  // Heights which come while it is hidden are there when it shows.
  h=42;
  fly(7100,24);
  assert.ok(!seen());
  fly(6900);
  assert.ok(seen());
  const plain=new Group(),other=parisPark(plain,utm,.5,()=>42);
  other.update({x:x+6900,z});
  assert.ok(plain.children[0].visible,'there at once for who starts close by');
  assert.deepEqual(trees.instanceMatrix.array,plain.children[0].instanceMatrix.array);
  assert.deepEqual(trees.instanceColor.array,plain.children[0].instanceColor.array);
  assert.equal(bridge.position.y,plain.children[1].position.y);
  other.dispose();
  // Once it is in view only the block that has changed goes to the card.
  trees.instanceMatrix.clearUpdateRanges();
  const {version}=trees.instanceMatrix, old=trees.instanceMatrix.array.slice();
  h=50;
  fly(6900,3);
  assert.equal(trees.instanceMatrix.version,version+3);
  const ranges=trees.instanceMatrix.updateRanges;
  assert.equal(ranges.length,3,'they wait for the next upload');
  trees.instanceMatrix.array.forEach((v,i)=>{
    if(v!==old[i])assert.ok(ranges.some(r=>i>=r.start&&i<r.start+r.count));
  });
  assert.ok(ranges.every(r=>r.count<=16*168));
  // It stays to 9 km, also when the origin of the map moves.
  fly(8900);
  assert.ok(seen());
  let gone=0;
  material.addEventListener('dispose',()=>gone++);
  utm.fwd=(f=>(lon,lat)=>{const [a,b]=f(lon,lat);return [a+500,b];})(utm.fwd);
  park.reproject();
  assert.equal(scene.children.length,0);
  // (from here on the park is 500 m further east)
  fly(9450);
  assert.ok(seen());
  assert.notEqual(scene.children[0],trees);
  assert.equal(scene.children[0].position.x,trees.position.x+500);
  assert.equal(scene.children[0].material,material);
  fly(9600);
  assert.equal(scene.children.length,0);
  // Coming back it is hidden again until 7 km, with the same programs.
  fly(8600,12);
  assert.ok(scene.children.length===2&&!seen());
  fly(7000);
  assert.ok(seen());
  assert.equal(asked.length,1);
  // From above: built hidden, shown below 4750 m.
  fly(9600);
  fly(1000,2,4900);
  assert.equal(scene.children.length,0);
  fly(1000,12,4900);
  assert.ok(scene.children.length===2&&!seen());
  // The ground below gets finer on the way down, and the trees follow it.
  h=63;
  fly(1000,24,4900);
  most=0;
  fly(1000,1,4700);
  assert.ok(seen());
  assert.ok(most<=180,'nothing is built in the frame that shows it');
  scene.children[0].instanceMatrix.array.forEach((v,i)=>{if(i%16===13)assert.equal(v,63);});
  // A new origin while it is hidden above: in parts again.
  fly(1000,1,4900);
  park.reproject();
  fly(1000,1,4900);
  assert.equal(scene.children.length,0);
  // Passing high above does not count as seen.
  fly(9600);
  fly(1000,12,4900);
  fly(6500,1,4700);
  assert.ok(!seen());
  // Half built it waits while it is too far, and a new origin starts it anew.
  fly(9600);fly(8600,3);
  fly(9400);
  assert.equal(samples,0);
  utm.fwd=(f=>(lon,lat)=>{const [a,b]=f(lon,lat);return [a,b+700];})(utm.fwd);
  park.reproject();
  fly(8000,12);fly(5000);
  {
    const [now]=scene.children, m=now.instanceMatrix.array;
    assert.equal(now.position.z,trees.position.z-700);
    for(let i=0;i<now.count;i++)assert.ok(Math.hypot(m[16*i+12],m[16*i+14])<1500);
  }
  utm.fwd=(f=>(lon,lat)=>{const [a,b]=f(lon,lat);return [a,b-700];})(utm.fwd);
  park.reproject();
  // A jump while it is half built.
  const comes=()=>{
    let n=0;
    most=0;
    while(!seen()&&n<20) {
      n++;
      fly(1500);
      assert.ok(seen()||!scene.children.some(m=>m.visible),'half a park');
    }
    assert.ok(seen(),'it never came');
    assert.ok(most<=900,'trees placed in one frame after a jump: '+most);
    return n;
  };
  fly(9600);fly(8600,3);
  assert.equal(scene.children.length,0);
  assert.ok(comes()>1);
  // A jump from afar: ten frames, and a few to spare.
  fly(90000);
  assert.ok(comes()<=12);
  // A jump out to where it is not built anew: what has begun goes on.
  fly(90000);
  fly(6500,4);
  fly(9450,10);
  assert.ok(seen());
  // In view it does not go away for a new origin, nor for two in a row.
  park.reproject();park.reproject();
  fly(1500);
  assert.ok(seen());
  // That holds for the park which was in view, not for the next one.
  fly(1500,1,4900);
  park.reproject();
  assert.ok(comes()>1,'the one before was in view');
  park.reproject();
  fly(90000);
  assert.ok(comes()>1);
  fly(1500,1,4900);
  park.reproject();
  assert.ok(comes()>1,'hidden above it was not in view');
  // Behind the loading screen nobody waits for a frame.
  ctx.playable=false;
  fly(90000);fly(1500);
  assert.ok(seen());
  ctx.playable=true;
  // Leaving while it is half built.
  fly(9600);fly(8600,3);fly(20000);fly(9400,20);
  assert.equal(scene.children.length,0);
  assert.equal(gone,0);
  park.dispose();
  assert.equal(gone,1);
}
{
  // The terrain hands it the flight's context and every new origin.
  globalThis.fetch=async()=>new Response(null,{status:204});
  T.TextureLoader.prototype.load=()=>new T.Texture();
  const grid=freeGrid({lat:48.85837,lon:2.2945}), asked=[];
  let shift=0;
  const moved={...grid,fwd:(lon,lat)=>{const [a,b]=grid.fwd(lon,lat);return [a+shift,b];},
    inv:(a,b)=>grid.inv(a-shift,b)};
  const terrain=createGameTerrain({
    renderer:{isWebGLRenderer:true,capabilities:{maxTextureSize:1024},initTexture(){},copyTextureToTexture(){}},
    map:{id:'world',utm:moved,fields:[],field:{id:'TEST'}},runways:{airports:[]},
    focus:{x:20000,y:600,z:0},quality:{id:'low',deviceClass:'desktop'},nightK:0,
    playable:true,precompile:async object=>{asked.push(object);},
  });
  const trees=()=>terrain.object.getObjectByName('world-paris-trees');
  const at=x=>terrain.update(.05,{position:{x,y:600,z:0}});
  try {
    at(20000);
    assert.ok(!trees());
    assert.ok(asked.some(o=>o.children?.some(m=>m.isInstancedMesh)),'linked ahead');
    // (after a jump it takes ten frames)
    for(let i=0;i<12;i++)at(3000);
    assert.ok(Math.abs(trees().position.x)<5);
    shift=5000;
    terrain.reproject();
    at(8000);
    assert.ok(Math.abs(trees().position.x-5000)<5);
  } finally { terrain.dispose(); }
}
// A low sun dims the crowns, and the level deck still more. The default sun
// and everything above it leave them alone.
{
  const at=(el,{night=0,cover=0}={})=>{
    const scene=new Group(),y=el===undefined?undefined:Math.sin(el*Math.PI/180);
    parisPark(scene,utm,night,()=>30,y===undefined?undefined:{sunDirection:{x:0,y,z:-1},air:{cover}}).update({x,z});
    const [trees,bridge]=scene.children;
    const {array}=bridge.geometry.attributes.color;
    // The first slab: its top, then its sides.
    return {crown:[...trees.instanceColor.array.slice(0,3)],deck:[...array.slice(0,3)],wall:[...array.slice(12,15)]};
  };
  const plain=at(),low=at(3);
  for(const el of [20,50])assert.deepEqual(at(el),plain);
  // A closed sky keeps its brightness. At night the material alone is dim.
  assert.deepEqual(at(3,{cover:.5}),plain);
  assert.deepEqual(at(-10,{night:1}),plain);
  for(let i=0;i<3;i++) {
    assert.ok(low.crown[i]<.4*plain.crown[i]);
    assert.ok(low.wall[i]<.6*plain.wall[i]);
    assert.ok(low.deck[i]/plain.deck[i]<low.crown[i]/plain.crown[i]);
  }
}
console.log('Paris park placement, streaming and cleanup OK');
