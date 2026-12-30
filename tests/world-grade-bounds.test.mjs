import assert from 'node:assert/strict';
import { DataUtils } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
import { reliefSampler } from '../src/maps/world/game-terrain.js';
import { fitToGrade } from '../src/maps/world/building-grade.js';
import { gradeBounds, clearOfSlope } from '../src/maps/world/grade-bounds.js';

let seed=35817;
function random() {
  seed=Math.imul(seed,1664525)+1013904223|0;
  return (seed>>>0)/4294967296;
}
function scene(lon,lat,medium=false) {
  const i=Math.floor(lon+180),j=Math.floor(90-lat),slot=i%3+3*(j%3);
  const columns=medium?91:1200,steps=medium?90:1200;
  const cx=Math.floor((lon+180-i)*steps),cy=Math.floor((90-lat-j)*steps);
  const raw=new Uint16Array(columns*columns);
  const tiles=[],regional=new Float32Array(9),cells=Array.from({length:9},()=>({x:-1,y:-1,z:0}));
  for(let v=Math.max(0,cy-28);v<Math.min(columns,cy+29);v++) {
    for(let u=Math.max(0,cx-28);u<Math.min(columns,cx+29);u++)
      raw[v*columns+u]=DataUtils.toHalfFloat(705+22*Math.cos(.46*u+.8*v)+random()*8);
  }
  tiles[slot]=raw;
  cells[slot]={x:i,y:j,z:1};
  regional[slot]=Number(medium);
  const survey={tiles,fields:[]};
  const uniforms={uRelief:{value:cells},uRegional:{value:regional},
    uPeakArea:{value:{w:0}},uGlobalFade:{value:0},uHeadroom:{value:10000}};
  const sample=reliefSampler(uniforms,survey);
  const utm=freeGrid({lon:lon+.33,lat:lat-.7});
  const [x,north]=utm.fwd(lon,lat);
  const entry={lon,lat,half:20015114.44*Math.cos(lat*Math.PI/180)/16384,
    axes:surfaceFrame(utm,lon,lat),mesh:{position:{x,z:-north}},
    source:{pos:new Float32Array(8*3),normal:new Int8Array(8*3)}};
  const patch=()=>gradeBounds(entry,utm,uniforms,survey);
  const ground=(u,v)=>sample(utm.inv(u,-v));
  return {entry,uniforms,cell:cells[slot],survey,ground,patch};
}
const a={},b={};
let skipped=0,checked=0;
for(const [lon,lat,medium] of [[2.24,48.85],[-46.63,-23.558],[14.32,69.52],[75.31,-36.8,true]]) {
  const {entry,uniforms,survey,cell,ground,patch}=scene(lon,lat,medium);
  const p=patch();
  assert.ok(p&&p.field.length<=48*48);
  const {source:{pos,normal},half,axes:[xx,xz,zx,zz]}=entry;
  const {x,z}=entry.mesh.position;
  for(let i=0;i<1152;i++) {
    const u=half*(2*random()-1),v=half*(2*random()-1);
    const w=random()*70+1,d=random()*28+1;
    const previous=705,h=previous+3+random()*22;
    for(let j=0;j<4;j++) {
      pos[j*3]=u+(j===0||j===3?-w:w);
      pos[j*3+1]=h;
      pos[j*3+2]=v+(j<2?-d:d);
      normal[j*3+1]=127;
    }
    pos[13]=pos[16]=previous-7;
    const baseline=ground(x+xx*u+zx*v,z+xz*u+zz*v);
    entry.bounds=null;
    fitToGrade(a,entry,0,8,previous,baseline,ground);
    entry.bounds=p;
    let probes=0;
    fitToGrade(b,entry,0,8,previous,baseline,(x,z)=>{probes++;return ground(x,z);});
    assert.deepEqual(a,b);
    if(probes)checked++;else skipped++;
  }
  cell.z=.2;assert.equal(patch(),null);
  cell.z=1;uniforms.uPeakArea.value.w=1;assert.equal(patch(),null);
  uniforms.uPeakArea.value.w=0;
  survey.fields=[{x,z,radius:2600}];assert.equal(patch(),null);
}
assert.ok(skipped>1000&&checked>1000);
assert.equal(scene(29,79).patch(),null);
assert.equal(scene(179.999,34).patch(),null);
const fixture={x:5,y:5,sx:1,sy:1,pad:.08,radius:3,width:11,minX:0,minY:0,maxX:10,maxY:10,
  field:new Float32Array(121).fill(100)};
const square=[-2,5,-2,2,5,-2,2,5,2,-2,5,2];
const clear=()=>clearOfSlope(fixture,square,0,square.length,0,100,-4);
assert.ok(clear());
fixture.field[4*11+5]=107;
assert.equal(clear(),false,'a DEM ridge inside a wide footprint');
fixture.field[4*11+5]=96;
assert.equal(clear(),false,'a hollow in the same footprint');
fixture.field[4*11+5]=100;
fixture.minX=4;
assert.equal(clear(),false,'an adjoining degree fades independently');
console.log('PASS conservative DEM crop against '+(skipped+checked)+' exact lots, '+skipped+' skipped and '+checked+' measured');
