// A lake keeps the shore of the survey. The pictures under it have up to a
// kilometre between two pixels and must not paint water on the slopes around.
import assert from 'node:assert/strict';
import {photoSamples} from '../src/maps/world/surface-samples.js';
import {flightMaterial} from '../src/maps/world/survey-material.js';
import {readFileSync} from 'node:fs';

assert.equal(typeof flightMaterial,'function');
const source=readFileSync(new URL('../src/maps/world/survey-material.js',import.meta.url),'utf8');
const mix=(a,b,t)=>a*(1-t)+b*t,step=(edge,x)=>Number(x>=edge);

// What the pages leave behind, from the coarsest to the finest.
const lines=['explicitCoast','closeCoast'].map(name=>{
  const m=new RegExp(name+'=(mix\\('+name+',.*\\));').exec(photoSamples);
  assert.ok(m,name+' follows the pages');
  return new Function('mix','step','tag','n','support',name,'return '+m[1]).bind(null,mix,step);
});
const pages=list=>list.reduce((a,[n,w,support])=>lines.map((f,i)=>f({w},n,support,a[i])),[0,0]);

const rule=/float strength=(.*);\n\s*if\((.*)\) \{\n\s*float filled=(.*);/.exec(source);
assert.ok(rule,'fills the land under a picture of water');
const run=new Function('coverage','shore','explicitCoast','closeCoast','image','land',
  'const strength='+rule[1]+';return '+rule[2]+'?'+rule[3]+':0;');
const filled=(shore,list,{wet=1,land=1,coverage=1}={})=>run(coverage,shore,...pages(list),{a:1-wet},land);

const atlas=[],degree=[1,2,1],quarter=[4,2,1],fine=[20,2,1],finest=[50,2,1];
// Inland: the globe and the atlas, one degree and a quarter of a degree.
for(const list of [atlas,[degree],[degree,quarter]])assert.equal(filled(0,list),1,'dry land of the survey is land');
assert.equal(filled(0,[degree,[20,2,.5]]),.5,'fades with the fine page');
for(const list of [[fine],[degree,quarter,fine],[finest]])assert.equal(filled(0,list),0,'a fine picture knows its banks better');
assert.equal(filled(0,[[20,1,1]]),1,'one without a land mask does not');
assert.equal(filled(0,atlas,{land:0}),0,'a mapped lake stays water');
assert.equal(filled(0,atlas,{coverage:0}),0,'nothing without a survey');
assert.equal(filled(0,atlas,{wet:0}),0,'a dry picture is left alone');
// At the sea nothing changes: any page with a land mask has the last word.
for(const shore of [1,2]) {
  assert.equal(filled(shore,atlas),1);
  for(const list of [[degree],[quarter],[fine]])assert.equal(filled(shore,list),0);
}
console.log('PASS lake shores of the survey, fine pictures, sea coasts and missing pages');
