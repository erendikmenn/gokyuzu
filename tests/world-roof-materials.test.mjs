import assert from 'node:assert/strict';
import { styleFor,cells } from '../src/maps/world/city-styles.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';

const plan={height:11,base:0,area:620,key:0,zone:'residential',tags:{}};
const style=(zone,index,tags={})=>styleFor({...plan,zone,key:index*2048,tags},0,0);
function palette(zone,n) {
  const out={};
  for(let i=0;i<n;i++) {
    const name=style(zone,i,{building:'yes'}).roof.name;
    out[name]=(out[name]||0)+1;
  }
  return out;
}
assert.deepEqual(palette('industrial',9),{roof_metal:3,roof_membrane:4,roof_gravel:2});
assert.deepEqual(palette('commercial',9),{roof_gravel:4,roof_membrane:3,roof_concrete:2});
assert.deepEqual(palette('residential',10),{roof_gravel:4,roof_tar:3,roof_membrane:3});
assert.deepEqual(palette('parking',10),{roof_concrete:10});
assert.equal(style('parking',0,{'roof:material':'gravel'}).roof.name,'roof_gravel');
assert.equal(style('industrial',4,{'roof:material':'zinc'}).roof.name,'roof_metal');
assert.equal(style('industrial',1,{building:'office'}).roof.name,'roof_membrane');
const ring=[{x:490,y:490},{x:520,y:490},{x:520,y:515},{x:490,y:515},{x:490,y:490}];
const mesh=makeCityMesh([{...plan,rings:[ring],corners:4,cx:-7,cz:-9.5}],
  {road:(x,z,nx,nz)=>nz<0?2:0},{lat:0,size:768,cityProfile:'high'},1024,1024);
const layers=[];
for(let i=4;i<mesh.pos.length/3;i+=4)layers.push(cells[mesh.layer[2*i]].name);
assert.deepEqual(layers,['gf_storefront','apartment_stucco','rear_stucco','rear_stucco','rear_stucco']);
console.log('PASS SF warehouse, commercial, apartment and parking roofs, source materials and rear elevations');
