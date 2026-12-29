// Project the shader's high-confidence beach repair onto the worker's
// full-resolution water mask. Only coastal pages with dry repairs pay
// for the one-bit-per-texel copy retained by the flight surface.
import {coastCells,coastRim,coastSide} from './coast-field.js';

// Shared with the material. Reject road centres but keep class 5 paths.
export const sandFull=.67,landStart=.97,pavementStart=.44;
const dryWeight=(1+landStart)/2;
const toSRGB=x=>255*(1.055*x**(1/2.4)-.055);
const nightFloor=Math.ceil(255*dryWeight),waterLimit=Math.floor(toSRGB(1-dryWeight));
const streetLimit=Math.floor(toSRGB(pavementStart)),pathClass=5*32;

export function beachContacts(coast,rgba,size,night) {
  if(!coast)return;
  let first=1;
  while(first<coast.length && coast[first]<255)first+=2;
  if(first>=coast.length)return;
  const bytes=new Uint8Array(rgba),step=coastCells/(size-2);
  let mask,previous=-1,start,end;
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
      // Require the dry half of smoothstep(.97,1.,land). Day water
      // is sRGB blue, night land is linear alpha. Class 5 is a path.
      if(night ? bytes[p+3]<nightFloor : bytes[p+2]>waterLimit ||
          (bytes[p]>streetLimit && bytes[p+3]!==pathClass))continue;
      const u=coastRim+(x-.5)*step-.5,col=Math.floor(u),fx=u-col;
      const a=(row*coastSide+col)*2+1,b=a+coastSide*2;
      const sand=(coast[a]*(1-fx)+coast[a+2]*fx)*(1-fy)+
        (coast[b]*(1-fx)+coast[b+2]*fx)*fy;
      if(sand<sandFull*255)continue;
      mask??=new Uint8Array(Math.ceil(size*size/8));
      mask[i>>3]|=1<<(i&7);
    }
  }
  return mask;
}

const bit=(mask,i)=>(mask[i>>3]>>(i&7))&1;
export function beachAt(mask,size,u,v) {
  if(!mask)return false;
  // Resolve the same four cover texels as textureLod. Near a wet edge a
  // nearest-neighbour bit can be dry while the visible water is unbroken.
  const x=.5+u*(size-2),y=.5+v*(size-2);
  const col=Math.floor(x),row=Math.floor(y),fx=x-col,fy=y-row;
  const a=row*size+col,b=a+size;
  const dry=(bit(mask,a)*(1-fx)+bit(mask,a+1)*fx)*(1-fy)+
    (bit(mask,b)*(1-fx)+bit(mask,b+1)*fx)*fy;
  return dry>=dryWeight;
}
