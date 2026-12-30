import assert from 'node:assert/strict';
import { streetField,streetWidth } from '../src/maps/world/street-field.js';
import { surveyStreets } from '../src/maps/world/surface-samples.js';

// Evaluate filtered coverage along oblique 2.4 m footways. Include the
// worst case where the entire centre line falls between two texels.
const field=64,props={class:'path',subclass:'footway'};
const texels=Array.from({length:256},(_,i)=>i/255<=.04045?i/255/12.92:((i/255+.055)/1.055)**2.4);
function opacity(rd,px) {
  const t=Math.min(1,Math.max(0,.5+rd/(px+.2)));
  return 1-t*t*(3-2*t);
}
const [,factor]=surveyStreets.match(/pathPixel=narrow\*([.\d]+)\*metresPerTexel/);
const [,start,slope,limit]=surveyStreets.match(/narrow\*clamp\(\(metresPerTexel-([.\d]+)\)\*([.\d]+),0\.,([.\d]+)\)/);
for(const m of [1.6,2.4,3.18,3.65,4.8]) {
  const footprint=m*factor,correction=Math.max(0,Math.min(+limit,(m-start)*slope));
  let worst=1,oldWorst=1;
  for(const angle of [0,3,7,12,18,26,30,36,42,45])for(const offset of [0,.07,.17,.25,.32,.4,.5]) {
    const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const x=field*.5+offset,y=field*.5-offset;
    const feature={extent:field,properties:props,loadGeometry:()=>[[{x:x-80*c,y:y-80*s},{x:x+80*c,y:y+80*s}]]};
    const data=new Uint8ClampedArray(field*field*4);
    streetField(data,field,1/m,[[feature,streetWidth(props)]]);
    const at=(i,j)=>texels[data[4*(i+j*field)]];
    for(let t=-12;t<12;t+=.125) {
      const u=x+t*c-.5,v=y+t*s-.5,i=Math.floor(u),j=Math.floor(v),p=u-i,q=v-j;
      const left=at(i,j)*(1-p)+at(i+1,j)*p;
      const right=at(i,j+1)*(1-p)+at(i+1,j+1)*p;
      const rd=6-14*(left*(1-q)+right*q);
      worst=Math.min(worst,opacity(rd-correction,footprint));
      oldWorst=Math.min(oldWorst,opacity(rd,.2));
    }
  }
  if(m>=3)assert.equal(oldWorst,0);
  assert.ok(worst>.4);
  assert.equal(opacity(4-correction,footprint),0);
}
console.log('PASS no missing centres across 67,200 sub-texel footway samples at five survey resolutions');
