// Mapped sea and lakes stay level where coarse heights climb out of them.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {coastSide as s,coastCells as n,coastRim as r,lakeField,lakeLevel} from '../src/maps/world/coast-field.js';
import {shelfGLSL} from '../src/maps/world/coast-shelf.js';

// A water layer with one square, in units of a tile.
const layer=(list,extent=4096)=>({extent,length:list.length,feature:i=>{
  const [kind,a,b,more]=list[i],ring=[[a,a],[b,a],[b,b],[a,b],[a,a]].map(([x,y])=>({x:x*extent,y:y*extent}));
  return {type:3,extent,properties:{class:kind,...more},loadGeometry:()=>[ring]};
}});
const at=(field,x,y)=>field[2*((y+r)*s+x+r)];

assert.equal(lakeField(undefined),undefined);
assert.equal(lakeField(layer([['river',.1,.9]])),undefined,'a river may slope');
assert.equal(lakeField(layer([['lake',.5,.53]])),undefined,'a pond is not worth a page');
assert.equal(lakeField(layer([['lake',.1,.9,{intermittent:1}]])),undefined,'nor is a dry one');
const field=lakeField(layer([['river',0,.2],['lake',.25,.75]]));
assert.equal(field.length,2*s*s);
assert.equal(at(field,64,64),255);
assert.equal(at(field,10,10),0,'the river stays out');
assert.ok(at(field,31,64)&&at(field,30,64)&&!at(field,28,64),'two cells past the shore');
for(let i=1;i<field.length;i+=2)assert.equal(field[i],0,'no beach and no veto');

// Most of the lake is at 16 m, its edge climbs.
const shore=(u,v)=>16+Math.max(0,Math.abs(u-.5)-.18)*900;
assert.equal(lakeLevel(field,shore),16);
assert.ok(Math.abs(lakeLevel(field,(u,v)=>shore(u,v)+.3*Math.sin(90*u))-16)<.5,'rough heights');
assert.equal(lakeLevel(field,()=>NaN),null,'heights not in yet');
assert.equal(lakeLevel(field,(u,v)=>300*u+200*v),null,'nothing level');

// The ground reads the same tag and levels as the cover writes.
const read=file=>readFileSync(new URL('../src/maps/world/'+file,import.meta.url),'utf8');
assert.match(shelfGLSL,/uniform float uLakeLevel\[25\];/);
assert.match(shelfGLSL,/bool lake=owner\.w<-\.5;/);
assert.match(read('cover.js'),/image\.counts\?\.lake \? -1 : 2/);
assert.match(read('cover.js'),/new Float32Array\(25\)\.fill\(1e5\)/);
const ground=read('survey-material.js');
assert.ok(ground.indexOf('level.y*smoothstep(')>ground.indexOf('${surveyStreets}'),'after the streets and the water are drawn');
assert.ok(ground.indexOf('level.y*smoothstep(')<ground.indexOf('coastHint=clamp('),'before the waves');
console.log('PASS level sea and lakes');
