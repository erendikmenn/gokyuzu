// Project the shader's high-confidence beach repair onto the worker's
// full-resolution water mask. Store a bit per fully dry texel and the
// original coverage only for antialiased edges on mapped sand.
import {coastCells,coastRim,coastSide} from './coast-field.js';

// Shared with the material. Reject road centres but keep class 5 paths.
export const sandFull=.67,landStart=.97,pavementStart=.44;
const dryWeight=(1+landStart)/2;
const toSRGB=x=>255*(1.055*x**(1/2.4)-.055);
const streetLimit=Math.floor(toSRGB(pavementStart)),pathClass=5*32;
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
  for(let y=1;y<size-1;y++){
    const v=coastRim+(y-.5)*step-.5,row=Math.floor(v),fy=v-row;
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
      start=Math.max(1,Math.floor((lo-coastRim-.5)/step));
      end=Math.min(size-1,Math.ceil((hi-coastRim+1.5)/step)+1);
    }
    for(let x=start;x<end;x++){
      const i=y*size+x,p=i*4;
      // Never turn a wet pixel or paved road centre into a dry repair.
      if(night ? !bytes[p+3] : bytes[p+2]===255 ||
          (bytes[p]>streetLimit && bytes[p+3]!==pathClass))continue;
      const u=coastRim+(x-.5)*step-.5,col=Math.floor(u),fx=u-col;
      const a=(row*coastSide+col)*2+1,b=a+coastSide*2;
      const sand=(coast[a]*(1-fx)+coast[a+2]*fx)*(1-fy)+
        (coast[b]*(1-fx)+coast[b+2]*fx)*fy;
      if(sand<sandFull*255)continue;
      mask??=new Uint32Array(Math.ceil(size*size/32));
      const value=night ? 256+bytes[p+3] : bytes[p+2];
      if(land[value]===1)mask[i>>5]|=1<<(i&31);
      else (edges??=[]).push((i<<9)|value);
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
  if(mask[i>>5]&(1<<(i&31)))return 1;
  let lo=words,hi=mask.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1,entry=mask[mid],texel=entry>>>9;
    if(texel===i)return land[entry&511];
    if(texel<i)lo=mid+1;
    else hi=mid;
  }
  return 0;
}
export function beachAt(mask,size,u,v) {
  if(!mask)return false;
  // Resolve the same four cover texels as textureLod. Near a wet edge a
  // nearest-neighbour bit can be dry while the visible water is unbroken.
  const x=.5+u*(size-2),y=.5+v*(size-2);
  const col=Math.floor(x),row=Math.floor(y),fx=x-col,fy=y-row;
  const a=row*size+col,b=a+size,words=Math.ceil(size*size/32);
  const dry=(sample(mask,words,a)*(1-fx)+sample(mask,words,a+1)*fx)*(1-fy)+
    (sample(mask,words,b)*(1-fx)+sample(mask,words,b+1)*fx)*fy;
  return dry>=dryWeight;
}
