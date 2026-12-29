// Exercise the WebGPURenderer conversion without a device, canvas or
// shader compiler. The stock node library ignores GLSL patch functions.
import assert from 'node:assert/strict';
import { Group, Material, MeshStandardMaterial } from 'three';
import { stockVerge } from '../src/maps/world/world-airfield-stock.js';
import StandardNodeLibrary from 'three/src/renderers/webgpu/nodes/StandardNodeLibrary.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { sample } from './world-airfield-fixtures.mjs';
import { available, directory } from './world-airfield-archive.mjs';
import { budget, release, resources } from './world-airfield-resources.mjs';

const library=new StandardNodeLibrary();
function convert(mesh) {
  assert.ok(mesh?.material,mesh?.name);
  assert.equal(mesh.material.onBeforeCompile,Material.prototype.onBeforeCompile,mesh.name+' needs no GLSL patch');
  const node=library.fromMaterial(mesh.material);
  assert.ok(node?.isNodeMaterial);
  assert.equal(node.map,mesh.material.map);
  return node;
}
function paving(mesh) {
  const node=convert(mesh), {uv,position}=mesh.geometry.attributes;
  assert.ok(uv && uv.count===position.count && node.map?.isDataTexture);
  const {width,data}=node.map.image;
  assert.ok(data.byteLength<=4096);
  return u=>{
    const i=Math.floor(u*width)*4;
    return data.slice(i,i+3);
  };
}
for (const id of ['SBGR','EGLL','KJFK','LFPG']) for (const compact of [false,true]) for (const night of [0,1]) {
  const record=available ? await directory.get(id) : sample(id);
  const utm=freeGrid(record),{airport,field}=airportRecord(record,utm);
  const root=new Group();
  const ctx={renderer:{isWebGPURenderer:true,capabilities:{maxTextureSize:compact?4096:16384}}};
  const site=gameAirfield(root,field,[airport],utm,night,ctx);
  const initial=budget(root);
  site.update(site.gate);
  assert.deepEqual(budget(root),initial,'no transient extra draw at the stand');
  const taxi=root.getObjectByName('taxiways'),apron=root.getObjectByName('aprons');
  const ink=root.getObjectByName('taxi-markings');
  const margin=convert(root.getObjectByName('taxi-verge'));
  const mask=margin.map.image;
  assert.ok(mask.data.byteLength<=4096 && mask.data[3]===0);
  assert.equal(mask.data[(mask.width*16+16)*4+3],255);
  assert.ok(margin.transparent && !margin.depthWrite);
  const taxiColor=paving(taxi),concrete=paving(apron),paint=paving(ink);
  const a=apron.geometry.attributes.uv.getX(0);
  const p=taxi.geometry.attributes.uv;
  const tar=taxiColor((p.getX(0)+p.getX(1))/2);
  assert.ok(tar[0]<70 && concrete(a)[0]>tar[0]+24,'asphalt darker than apron');
  const {uv,stripe}=ink.geometry.attributes;
  const yellow=c=>c[0]>195 && c[1]>92 && c[2]<35;
  for (const edge of [0,1]) {
    const i=stripe.array.findIndex((v,j)=>j%2 && v===edge)>>1;
    assert.ok(i>=0);
    const sample=t=>paint(uv.getX(i)*(1-t)+uv.getX(i+1)*t);
    assert.equal(yellow(sample(.5)),!edge,'solid centre, split edges');
    for (const d of [.26,.74]) assert.equal(yellow(sample(d)),true);
    for (const d of [0,1]) assert.ok(sample(d)[0]<40,'dark outer stroke');
  }
  assert.equal(ink.material.emissive.r>0,!!night);
  const [verge,course]=root.children[0].children;
  const skirt=convert(verge),strip=convert(course),markings=convert(course.children[0]);
  assert.ok(strip.color.r<markings.color.r && (markings.emissive.r>0)===!!night);
  assert.ok(skirt.vertexColors && !skirt.depthWrite);
  const rgba=verge.geometry.attributes.color;
  assert.equal(rgba.itemSize,4);
  assert.equal(rgba.getW(0),0,'fade the outside of the strip into the ground');
  assert.ok(rgba.array.some((v,i)=>i%4===3 && v===255),'cover the underlying OSM stroke');
  const hall=root.getObjectByName('terminals'),facade=convert(hall);
  const attributes=hall.geometry.attributes;
  assert.ok(facade.map?.isDataTexture);
  for (let i=0;i<attributes.detail.count;i++) if (attributes.detail.getZ(i)!==3) {
    assert.ok(attributes.uv.getY(i)>.91,'roof and plain metal do not use a gate window or door');
  }
  assert.equal(!!facade.emissiveMap,!!night);
  if (night) {
    const {data,width,height}=facade.emissiveMap.image;
    assert.ok(data.byteLength<=65536 && facade.emissive.r>facade.emissive.b);
    let lit=0;
    for (let i=0;i<width*height;i++) if (data[i*4]>0) {
      lit++;
      assert.ok(i/width>height*.39 && i/width<height*.91,'light stays in the glazing');
    }
    assert.ok(lit>width*height*.1);
  }
  const released=new Map();
  for (const item of resources(root)) {
    released.set(item,0);
    item.addEventListener('dispose',()=>released.set(item,released.get(item)+1));
  }
  const costs=budget(root);
  assert.ok(costs.textures<(compact?6:7.1)*1048576 && costs.buffers<3*1048576);
  assert.ok(costs.draws<=30 && costs.triangles<(compact?55000:66000));
  release(site,root);
  for (const [item,n] of released) assert.equal(n,1,item.name||item.type);
  console.log('PASS',id,night?'night':'day',compact?'compact':'full','stock material conversion and disposal');
}

// Every inset rectangle has the same two-dimensional extents as the
// Cartesian mesh. Check winding and covered area, including soft strips.
for (const rows of [1,804]) for (const soft of [false,true]) {
  const material=new MeshStandardMaterial({color:0x797c55});
  const g=stockVerge(122,4018,60,3900,soft,material,rows);
  const {position:p,color,uv,normal}=g.attributes;
  const loop=2*(rows+1), rings=soft?2:4;
  assert.equal(p.count,rings*loop);
  assert.equal(g.index.count/3,2*loop*(rings-1)+2*rows);
  for (let row=1;row<rows;row++) {
    assert.ok(p.getZ(row)>p.getZ(row-1));
    for (let ring=0;ring<rings;ring++) {
      assert.equal(p.getZ(ring*loop+row),p.getZ(row));
      assert.equal(p.getZ((ring+1)*loop-1-row),p.getZ(row));
    }
  }
  for(let i=0;i<p.count;i++) {
    assert.equal(normal.getY(i),1);
    assert.equal(color.getW(i),i<loop?0:1);
    assert.ok(Math.abs(uv.getX(i)*122-61-p.getX(i))<.001);
    assert.ok(Math.abs(uv.getY(i)*4018-2009+p.getZ(i))<.001);
  }
  assert.equal(p.getX(loop)-p.getX(0),24);
  assert.equal(p.getZ(loop)-p.getZ(0),34);
  let area=0;
  for(let i=0;i<g.index.count;i+=3) {
    const [a,b,c]=g.index.array.subarray(i,i+3);
    const twice=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-
      (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
    assert.ok(twice>0,'the verge faces the pilot');
    area+=twice/2;
  }
  assert.ok(Math.abs(area-122*4018)<.01,'the fade bands cover the full surface once');
  g.dispose();
  material.dispose();
}
