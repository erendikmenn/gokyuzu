import assert from 'node:assert/strict';
import { cells,styleFor } from '../src/maps/world/city-styles.js';

const style=(tags={},key=123,height=156,zone='commercial')=>
  styleFor({tags,key,area:1728,height,base:0,zone},34,-118);
const finish=(...args)=>style(...args).tower;
// The OMT extract has colour, often without a material. Adjacent towers
// in LA carry these same tags with different geometry and unrelated keys.
const bronze=finish({colour:'#585647'},2879523803);
assert.deepEqual(bronze,finish({colour:'#585647'},237523336));
assert.ok(bronze.tint[0]>bronze.tint[2]&&bronze.tint[0]<130);
const two=finish({colour:'#41423d;#dbcdb3'});
assert.ok(two.tint[0]<two.trim[0]&&two.trim[0]>two.trim[2]);
assert.equal(finish({colour:'#11181e'}).wall,'glass_dark');
const terra=finish({colour:'#9c5b31'});
assert.ok(terra.tint[0]>terra.tint[1]&&terra.tint[1]>terra.tint[2]);
assert.ok(['grid_precast','deco_stone'].includes(terra.wall));
assert.equal(finish({colour:'#5a81a0'}).wall,'glass_blue');
assert.deepEqual(finish({colour:'lightgrey'}),finish({colour:'light_gray'}));
assert.deepEqual(finish({colour:'#000'}),finish({colour:'black'}));
assert.deepEqual(finish({colour:' #fff '}),finish({colour:'white'}));
assert.deepEqual(finish({colour:'invalid'}),finish());
for(const bad of ['#abcdefg','constructor','#1112233','__proto__',null,42,{}]) {
  assert.deepEqual(finish({colour:bad}),finish());
}

const glass={'building:material':'glass','building:colour':'lightblue',colour:'black'};
assert.equal(finish(glass).wall,'glass_sky');
assert.equal(finish({...glass,building:'apartments'}).wall,'glass_res');
assert.equal(finish({building:'residential','building:material':'brick'}).wall,'apartment_brick');
assert.equal(finish({'building:material':'granite'}).wall,'office_granite');
assert.ok(['piers_light','grid_precast','ribbon_light'].includes(
  finish({...glass,'building:material':'concrete'}).wall));
assert.equal(style(glass).roof,style().roof);
assert.deepEqual(style(glass).roofTint,style().roofTint);
assert.deepEqual(style(glass,123,37),style({},123,37));
for(const building of ['parking','garage','silo','industrial','warehouse','chimney','roof','stadium','church','tower']) {
  assert.equal(finish({...glass,building}),undefined);
  assert.equal(Object.hasOwn(style({building}),'tower'),false);
}
assert.equal(finish({...glass,'building:part':'spire'}),undefined);
for(let i=0;i<256;i++) {
  const s=style({colour:'#'+(i*65793).toString(16).padStart(6,'0')},i);
  assert.ok(cells.includes(s.wall)&&s.wall.floors===2);
  assert.ok(s.tint.every(c=>Number.isInteger(c)&&c>0&&c<=255));
}
console.log('PASS World high-rise atlas finishes, OMT colours, material precedence and low-rise isolation');
