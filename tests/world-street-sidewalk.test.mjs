// Parallel and detached pedestrian ways in the same z14 cover sample.
import { streetField,streetWidth } from '../src/maps/world/street-field.js';
import assert from 'node:assert/strict';
const field=64;
const texels=Array.from({length:256},(_,i)=>i/255<=.04045?i/255/12.92:((i/255+.055)/1.055)**2.4);
function sample(data,x,y) {
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
 const pick=(dx,dy)=>texels[data[4*((i+dx)+field*(j+dy))]];
 return 6-14*((1-v)*((1-u)*pick(0,0)+u*pick(1,0))+v*((1-u)*pick(0,1)+u*pick(1,1)));
}
for(const m of [1.6,2.4,3.18,3.65,4.8]) {
 let n=0,worst=-Infinity,peak=0,rms=0;
 for(const angle of [0,3,7,12,18,26,30,36,42,45])for(const offset of [0,.07,.17,.25,.32,.4,.5])
 for(const cls of ['minor','secondary','motorway']) {
  const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const x=field*.5+offset,y=field*.5-offset;
  function line(p,d) {
    const u=x-s*d/m,v=y+c*d/m;
    return [{extent:field,properties:p,loadGeometry:()=>[[{x:u-80*c,y:v-80*s},{x:u+80*c,y:v+80*s}]]},streetWidth(p)];
  }
  const path={class:'path',subclass:'footway'};
  const road=line({class:cls},0),half=road[1]*.5;
  const inner=line(path,half+1.55),outer=line(path,-half-8);
  function draw(lines) {
    const data=new Uint8ClampedArray(field*field*4);
    streetField(data,field,1/m,lines);
    return data;
  }
  const bare=draw([road]),near=draw([inner,road]),far=draw([road,outer]);
  assert.ok(Buffer.from(near.buffer).equals(Buffer.from(draw([road,inner]).buffer)));
  for(let t=-12;t<12;t+=.25) {
    const u=x+t*c-.5,v=y+t*s-.5;
    const at=(r,d)=>sample(r,u-s*d/m,v+c*d/m);
    const err=at(bare,half-.66)-at(near,half-.66);
    const edge=at(bare,half)-at(near,half);
    const center=at(far,-half-8);
    worst=Math.max(worst,center);
    peak=Math.max(peak,Math.abs(edge));
    rms+=err*err;
    n++;
  }
 }
 // Measure the displacement of the actual curb and the paint line
 // 66 cm inside it, in fractions of a texel. A detached footway must
 // retain its 1.2 m half-width up to bilinear and sRGB quantization.
 assert.ok(peak<m*.1);
 assert.ok(Math.sqrt(rms/n)<m*.01);
 assert.ok(worst<m*.5-1.2+.07);

}
console.log('PASS road width and lane paint survive 100,800 oblique sidewalk samples in either MVT order');

// A filled pedestrian plaza carries opaque alpha and a non-zero red
// mask. Neither it nor a second, farther street should cut a notch into
// the surveyed edge, including at an oblique junction.
for(const m of [1.6,2.4,4.8])for(const degrees of [0,17,39,62,83]) {
  const angle=degrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  function line(kind,offset) {
    const properties={class:kind};
    const x=field/2-offset*s/m,y=field/2+offset*c/m;
    return [{extent:field,properties,loadGeometry:()=>[[{x:x-80*c,y:y-80*s},{x:x+80*c,y:y+80*s}]]},
      streetWidth(properties)];
  }
  const lanes=[line('motorway',0),line('secondary',7)];
  const blank=new Uint8Array(field*field*4),plaza=blank.slice(),reversed=blank.slice();
  for(let i=0;i<blank.length;i+=4) {
    blank[i+3]=plaza[i+3]=reversed[i+3]=255;
    plaza[i]=reversed[i]=235;
  }
  streetField(blank,field,1/m,lanes);
  streetField(plaza,field,1/m,lanes);
  streetField(reversed,field,1/m,lanes.reverse());
  for(let j=0;j<blank.length;j+=4) {
    const d=6-14*texels[blank[j]];
    if(d<=2.5) {
      assert.equal(plaza[j],blank[j]);
      assert.equal(plaza[j+3],blank[j+3]);
      assert.equal(reversed[j],blank[j]);
    } else if(d>2.7) {
      assert.equal(plaza[j],235);
      assert.equal(plaza[j+3],255);
    }
  }
}
console.log('PASS an opaque plaza preserves overlapping road and kerb samples in either order');
