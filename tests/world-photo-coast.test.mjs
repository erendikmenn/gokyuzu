// Check the land contribution before lighting. The sea shader supplies
// water separately, so a submerged texel's RGB cannot darken a dry bank.
import assert from 'node:assert/strict';
import { photoSamples } from '../src/maps/world/surface-samples.js';

const mix=(a,b,t)=>a*(1-t)+b*t;
const vec4=(rgb,a)=>({rgb,a});
const source=/vec4 blendSurvey\(([^)]+)\)\s*\{([^}]+)\}/.exec(photoSamples);
assert.ok(source,'resolve land colour and coverage together');
const blend=new Function('mix','vec4',source[1].replace(/(?:vec4|float) /g,''),
  source[2].replace(/float /g,'let ')).bind(null,mix,vec4);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b);
function verify(under,page,w) {
  const result=blend(under,page,w);
  close(result.a,mix(under.a,page.a,w));
  close(result.a*result.rgb,mix(under.a*under.rgb,page.a*page.rgb,w));
  assert.ok(result.rgb>=0 && result.rgb<=1);
  if(under.a===page.a)close(result.rgb,mix(under.rgb,page.rgb,w));
  return result;
}

// Two real v1 returns over Singapore at (484,60) of 20/5677/1774.
// Parent 4/1135/354 is bilinear in linear RGB. The red channel exposes
// the prior double attenuation where the child sees almost pure water.
const base=vec4(.3006928007416936,1);
const wet=vec4(.017641954488384078,.0004206167474525291);
const weight=.5172960393411554;
const old=mix(base.rgb,wet.rgb,weight)*mix(base.a,wet.a,weight);
const expected=mix(base.rgb*base.a,wet.rgb*wet.a,weight);
assert.ok(expected-old>.07);
verify(base,wet,weight);
verify(wet,base,1-weight);

const alpha=[0,1/255,.1,.45,.5,.9,254/255,1];
for(const a of alpha)for(const b of alpha)for(let i=0;i<=64;i++) {
  const w=i/64;
  const result=verify(vec4(.81,a),vec4(.06,b),w);
  if(w===0)assert.deepEqual(result,vec4(.81,a));
  if(w===1)assert.deepEqual(result,vec4(.06,b));
  verify(result,vec4(.32,b),.45);
}
for(const colour of [0,.1,.8,1]) {
  close(verify(vec4(colour,0),base,.5).rgb,base.rgb);
  close(verify(base,vec4(colour,0),.5).rgb,base.rgb);
}
assert.match(photoSamples,/support=weight\*opacity;[\s\S]*blendSurvey\(under,c,support\)/);
console.log('PASS coastal albedo, unchanged mask, open water, opaque detail and nested photo blends');
