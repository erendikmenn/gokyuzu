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

// The block up to the alpha it leaves, by day and by night.
const at=source.indexOf('float land=uNight>.5'),end=source.indexOf('image.a=mix(image.a,1.,strength);',at);
assert.ok(at>0&&end>at&&end<source.indexOf('streetLights=features.rgb*',at),'fills before the lamps and the streets are drawn');
const pick=(name,from=at)=>new RegExp(name+'=(.*);').exec(source.slice(from,end))[1].replace(/([\d.]+)\.(?=[-)*,;\s>])/g,'$1');
const test=/float strength=[^;]*;\s*(?:\/\/.*\s*)*if\((.*)\) \{/.exec(source.slice(at,end));
assert.ok(test,'fills the land under a picture of water');
const smoothstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const run=new Function('mix','smoothstep','abs','floor','max','coverage','slot','explicitCoast','closeCoast','image','features','uNight','vSfWorld',
  'const shore='+(/shore=(floor\()uCoverSlots\[.*\]\.w\)/.test(source)?'floor(slot)':'slot')+',land='+pick('float land')+
  ',strength='+pick('float strength')+';return '+test[1]+'?mix(image.a,1,strength):image.a;').bind(null,mix,smoothstep,Math.abs,Math.floor,Math.max);
for(const name of ['explicitCoast','closeCoast'])assert.ok(photoSamples.includes('float '+name+'=0.;'),name+' starts without a page');
// How much of the wet ground is land afterwards.
const filled=(slot,list,{wet=1,land=1,coverage=1,height=60}={})=>{
  const [day,night]=[0,1].map(uNight=>run(coverage,slot,...pages(list),{a:1-wet},
    uNight?{a:land,b:.3}:{a:1-land,b:1-land},uNight,{y:height}));
  assert.equal(day,night,'the same at night');
  return day-(1-wet);
};

const atlas=[],degree=[1,2,1],quarter=[4,2,1],fine=[20,2,1],finest=[50,2,1];
// Inland: the globe, the atlas and one degree.
for(const list of [atlas,[degree]])assert.equal(filled(0,list),1,'dry land of the survey is land');
assert.equal(filled(0,[degree,[4,2,.5]]),.5,'fades with the finer page');
for(const list of [[quarter],[fine],[degree,quarter,fine],[finest]])assert.equal(filled(0,list),0,'a finer picture shows water the survey lacks');
assert.equal(filled(0,[[20,1,1]]),1,'one without a land mask does not');
assert.equal(filled(0,atlas,{land:0}),0,'a mapped lake stays water');
assert.equal(filled(0,atlas,{coverage:0}),0,'nothing without a survey');
assert.equal(filled(0,atlas,{wet:0}),0,'a dry picture is left alone');
assert.equal(filled(0,atlas,{height:0}),0,'nor is a lagoon at sea level changed');
assert.equal(filled(0,atlas,{height:-20}),1,'below the sea it is');
for(const [height,share] of [[.5,0],[2.25,.5],[-2.25,.5],[4,1]])assert.equal(filled(0,atlas,{height}),share,'sets in between 0.5 and 4 m');
assert.match(source.slice(at,end),/float filled=\(1\.-image\.a\)\*land\*strength;[\s\S]*image\.rgb=mix\(image\.rgb,ground,filled\);/,'the new land has the colour of land');
assert.equal(filled(.25,[degree]),1,'a pier is no ocean');
// At the level of the sea any page with a land mask has the last word.
for(const slot of [1,1.25,2]) {
  assert.equal(filled(slot,atlas,{height:0}),1);
  for(const list of [[degree],[quarter],[fine]])assert.equal(filled(slot,list,{height:0}),0);
  // Above it both sides of the edge of a cell follow the same rule.
  for(const height of [4,60])for(const list of [atlas,[degree],[quarter],[fine],[degree,[4,2,.5]]])
    assert.equal(filled(slot,list,{height}),filled(0,list,{height}),'no line along the edge of a cell');
}
console.log('PASS lake shores of the survey, finer pictures, sea level, night, sea coasts and missing pages');
