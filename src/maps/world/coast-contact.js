// Project the shader's high-confidence beach repair onto the worker's
// full-resolution water mask. Store a bit per fully dry texel and the
// original channels only for antialiased edges or roads on mapped sand.
import {coastCells,coastRim,coastSide} from './coast-field.js';

// Shared with the material. Reject road centres but keep class 5 paths.
export const sandStart=.45,sandFull=.67,landStart=.97,pavementStart=.44,pavementFull=.67;
// Bits 0–8 hold the land lookup, 9–16 the red channel, 17–18 path and deck.
const pathBit=1<<17,deckBit=1<<18;
// WebGL decodes sRGB before linear filtering. Alpha is already linear.
const land=new Float64Array(512);
for(let i=0;i<256;i++){
  const blue=i/255;
  land[i]=1-(blue<=.04045 ? blue/12.92 : ((blue+.055)/1.055)**2.4);
  land[256+i]=i/255;
}

export function beachContacts(coast,rgba,size,night) {
  if(!coast)return;
  let first=1;
  while(first<coast.length && coast[first]<255)first+=2;
  if(first>=coast.length)return;
  const bytes=new Uint8Array(rgba),step=coastCells/(size-2);
  let mask,edges,previous=-1,start,end;
  for(let y=0;y<size;y++){
    const row=Math.floor(coastRim+(y-.5)*step-.5);
    // Coast polygons usually span only a small part of the page. Bound
    // the high resolution work by the two rows used for interpolation.
    if(row!==previous){
      previous=row;
      let lo=coastSide,hi=-1;
      for(let k=0;k<coastSide;k++){
        const a=(row*coastSide+k)*2+1;
        if(coast[a]===255 || coast[a+coastSide*2]===255){
          lo=Math.min(lo,k);hi=k;
        }
      }
      start=Math.max(0,Math.floor((lo-coastRim-.5)/step));
      end=Math.min(size,Math.ceil((hi-coastRim+1.5)/step)+1);
    }
    for(let x=start;x<end;x++){
      const i=y*size+x,p=i*4;
      if(night ? !bytes[p+3] : bytes[p+2]===255 && !bytes[p])continue;
      const col=Math.floor(coastRim+(x-.5)*step-.5);
      const a=(row*coastSide+col)*2+1,b=a+coastSide*2;
      // Keep the full filter footprint. The small coast grid and the
      // full-size land texture are sampled independently by the shader.
      if(!(coast[a] || coast[a+2] || coast[b] || coast[b+2]))continue;
      mask??=new Uint32Array(Math.ceil(size*size/32));
      const value=night ? 256+bytes[p+3] : bytes[p+2];
      const type=Math.round(bytes[p+3]/32);
      const road=night ? 0 : (bytes[p]<<9)|(type===5?pathBit:type===6?deckBit:0);
      if(land[value]===1 && !road)mask[i>>5]|=1<<(i&31);
      else (edges??=[]).push(i,value|road);
    }
  }
  if(!edges)return mask;
  // Row-major traversal leaves the edge records sorted by texel. Use
  // one transferable buffer and keep the opaque-only case unchanged.
  const result=new Uint32Array(mask.length+edges.length);
  result.set(mask);
  result.set(edges,mask.length);
  return result;
}

function sample(mask,words,i) {
  if(mask[i>>5]&(1<<(i&31)))return 0; // unpaved land
  let lo=0,hi=(mask.length-words)>>>1;
  while(lo<hi){
    const mid=(lo+hi)>>>1,entry=words+2*mid,texel=mask[entry];
    if(texel===i)return mask[entry+1];
    if(texel<i)lo=mid+1;
    else hi=mid;
  }
  return 255; // water
}
const red=value=>1-land[(value>>>9)&255];
const path=value=>(value&pathBit)?1:0;
const deck=value=>(value&deckBit)?1:0;
function smooth(lo,hi,value) {
  const t=Math.min(1,Math.max(0,(value-lo)/(hi-lo)));
  return t*t*(3-2*t);
}

function sandAt(coast,u,v) {
  const x=coastRim+u*coastCells-.5,y=coastRim+v*coastCells-.5;
  const col=Math.floor(x),row=Math.floor(y),fx=x-col,fy=y-row;
  const a=(row*coastSide+col)*2+1,b=a+coastSide*2;
  return ((coast[a]*(1-fx)+coast[a+2]*fx)*(1-fy)+
    (coast[b]*(1-fx)+coast[b+2]*fx)*fy)/255;
}

export function beachAt(mask,size,u,v,coast,coverage=1,age=1,includeRoad=false) {
  if(!mask || !coast)return false;
  const sand=smooth(sandStart,sandFull,sandAt(coast,u,v)*age);
  if(sand*coverage<.5)return false;
  // Resolve the same four cover texels as textureLod. Near a wet edge a
  // nearest-neighbour bit can be dry while the visible water is unbroken.
  const x=.5+u*(size-2),y=.5+v*(size-2);
  const col=Math.floor(x),row=Math.floor(y),fx=x-col,fy=y-row;
  const a=row*size+col,b=a+size,words=Math.ceil(size*size/32);
  const p=sample(mask,words,a),q=sample(mask,words,a+1);
  const r=sample(mask,words,b),s=sample(mask,words,b+1);
  const w=(1-fx)*(1-fy),h=fx*(1-fy),j=(1-fx)*fy,k=fx*fy;
  const dry=land[p&511]*w+land[q&511]*h+land[r&511]*j+land[s&511]*k;
  let confidence=sand*coverage*smooth(landStart,1,dry);
  if((p|q|r|s)>>>9){
    const pavement=red(p)*w+red(q)*h+red(r)*j+red(s)*k;
    const footway=path(p)*w+path(q)*h+path(r)*j+path(s)*k;
    confidence*=1-smooth(pavementStart,pavementFull,pavement)*(1-footway);
    // surveyStreets draws at-grade roads over the repaired beach.
    // A bridge has independent geometry and leaves the water underneath.
    if(includeRoad){
      const raised=deck(p)*w+deck(q)*h+deck(r)*j+deck(s)*k;
      const roadway=(1-smooth(-.2,.2,6-14*pavement))*(1-raised)*coverage;
      confidence*=1-(1-dry)*coverage;
      confidence+=(1-confidence)*roadway;
    }
  }
  return confidence>=.5;
}

// Use the worker's final mask, including at-grade pavement, not the
// coarser distance field. The latter has no sign and no open-sea tiles.
// Uniform pages need no buffer. Partial pages keep one bit per texel.
export function wetContacts(rgba,night) {
  const pixels=new Uint8Array(rgba);
  const words=pixels.length/128;
  let mask,first;
  for(let k=0,p=0;k<words;k++) {
    let word=0;
    for(let bit=0;bit<32;bit++,p+=4) {
      if(night ? pixels[p+3]===0 : pixels[p+2]===255 && !pixels[p] && !pixels[p+1])
        word|=1<<bit;
    }
    if(!k)first=word;
    if(!mask && (word!==first || (word!==0 && word!==-1))) {
      mask=new Uint32Array(words);
      mask.fill(first,0,k);
    }
    if(mask)mask[k]=word;
  }
  return mask || first===-1;
}

// Require a complete wet bilinear footprint. A dry sample or an
// antialiased shoreline must never turn a narrow pier into water.
export function wetAt(mask,size,u,v) {
  if(mask===true)return true;
  if(!mask)return false;
  const i=Math.floor(.5+u*(size-2))+Math.floor(.5+v*(size-2))*size;
  const wet=j=>(mask[j>>>5]>>>(j&31))&1;
  return !!(wet(i)&&wet(i+1)&&wet(i+size)&&wet(i+size+1));
}

// Only flagged transportation polygons get a support mask. A flat,
// unclassified shore is not evidence of an above-water pier.
export const pierDay='#ec0000',pierNight='#101000';
const dayCode=parseInt(pierDay.slice(1,3),16);
const nightCode=parseInt(pierNight.slice(1,3),16);
export const pierLampCode=1-land[nightCode];
export function pierContacts(rgba,night) {
  const pixels=new Uint8Array(rgba);
  let mask;
  const red=night?nightCode:dayCode,green=night?nightCode:0;
  for(let i=0;i<pixels.length;i+=4) {
    if(pixels[i]!==red || pixels[i+1]!==green || pixels[i+2]!==0 || pixels[i+3]!==255)continue;
    mask??=new Uint32Array(pixels.length/128);
    const j=i>>>2;
    mask[j>>>5]|=1<<(j&31);
  }
  return mask;
}

export function pierAt(mask,size,u,v) {
  const x=.5+u*(size-2),y=.5+v*(size-2);
  const a=Math.floor(x),b=Math.floor(y),i=a+b*size,r=x-a,s=y-b;
  const covered=j=>(mask[j>>>5]>>>(j&31))&1;
  return (covered(i)*(1-r)+covered(i+1)*r)*(1-s)
    +(covered(i+size)*(1-r)+covered(i+size+1)*r)*s;
}
