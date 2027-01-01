// Derive a two-channel shore mask from the same polygons as the city cover.
import { polygons } from './city-zones.js';

// Coast distance for daylight at sea level, independent of land alpha.
// The day cover already contains the union of all wet polygons. Finding
// transitions in that union avoids false foam along clipped polygon edges.
// The halo lets a neighbouring tile see a beach just across the boundary.
export const coastCells=128,coastRim=12;
export const coastSide=coastCells+coastRim*2;
export const coastStep=22;
// Smaller ponds are not worth a page: about 2 ha at 45 degrees.
const lakeCells=128;
const step=coastStep,diagonal=Math.round(step*Math.SQRT2);
function strand(p) {
  // A mapped beach is stronger evidence than sand in a stockyard.
  if(p.class==='sand')return p.subclass==='beach' ? 255 : 114;
  if(p.class==='rock'||p.subclass==='scrub')return 154;
  return 0;
}
function coastCover(layer,rgba,size,coords,night) {
  let mask;
  const s=coastSide,n=coastCells,r=coastRim;
  // Native green at full strength already identifies woodland. Reuse
  // it instead of decoding thousands of forest rings a second time.
  if(!night)for(let y=1;y<=n;y++) {
    const row=4*size*coords[y];
    for(let x=1;x<=n;x++) {
      const i=row+4*coords[x];
      if(rgba[i+1]<242||rgba[i]>0)continue;
      mask??=new Uint8Array(s*s);
      mask[(y+r-1)*s+x+r-1]=191;
    }
  }
  polygons(layer,strand,(a,b,value)=>{
    mask??=new Uint8Array(s*s);
    const k=(Math.floor(a/n)+r)*s+r+a%n;
    for(let j=k;j<k+b-a;j++)mask[j]=Math.max(value,mask[j]);
  },null,coastCells);
  if(mask)spread(mask);
  return mask;
}
function marineCover(layer) {
  if(!layer)return;
  // The drawing surface also includes rivers, canals and low-lying lakes.
  // Limit newly detected banks to an ocean polygon (one sample tolerance
  // against the differently supersampled, antialiased wet mask).
  const sea=new Uint8Array(coastSide*coastSide),n=coastCells;
  polygons(layer,p=>p.class==='ocean',(a,b)=>{
    const k=(Math.floor(a/n)+coastRim)*coastSide+coastRim+a%n;
    sea.fill(1,k,k+b-a);
  },null,n);
  return sea;
}
export function coastField(bytes,size,layer,water,night=false) {
  // The night field encodes lamps rather than land cover. Only beach
  // repairs apply then, so avoid building a shelf for other night tiles.
  if(night) {
    let sand=false;
    for(let i=0;i<layer?.length;i++) {
      if(strand(layer.feature(i).properties)===255){sand=true;break;}
    }
    if(!sand)return;
  }
  const rgba=new Uint8Array(bytes);
  const n=coastCells,r=coastRim,s=coastSide;
  if(rgba.length!==size*size*4 || size<n+2)return;
  const coords=new Uint16Array(n+2);
  for(let i=1;i<=n;i++)coords[i]=1+Math.floor((i-.5)*(size-2)/n);
  coords[n+1]=size-1;
  const row=new Uint8Array(n+2);
  let field,cover,sea;
  for(let y=0;y<=n+1;y++) {
    const start=4*size*coords[y]+2;
    let left;
    for(let x=0;x<=n+1;x++) {
      const sample=start+4*coords[x];
      const wet=(night ? rgba[sample+1]<128 : rgba[sample]>=128)?1:0;
      const edgeX=x>0 && left!==wet;
      const edgeY=y>0 && row[x]!==wet;
      const k=(r+y-1)*s+r+x-1;
      if((edgeX||edgeY) && water && !sea)sea=marineCover(water);
      if((edgeX||edgeY) && (!sea || sea[k] || sea[k-1] || sea[k+1] || sea[k-s] || sea[k+s])) {
        if(!field){
          cover=coastCover(layer,rgba,size,coords,night);
          field=new Uint8Array(s*s);
        }
        // Preserve a narrow bank at paved quays and bridge piers.
        // A natural cover follows the shore with a longer falloff.
        const paved=!night && (rgba[sample-2]>96 || (edgeX && rgba[start+4*coords[x-1]-2]>96)
          || (edgeY && rgba[4*(size*coords[y-1]+coords[x])]>96));
        const weight=cover ? Math.min(1,cover[k]/219) : 0;
        const crest=paved ? 164 : 181+Math.round(63*weight);
        field[k]=Math.max(field[k],crest);
        if(edgeX)field[k-1]=Math.max(field[k-1],crest);
        if(edgeY)field[k-s]=Math.max(field[k-s],crest);
      }
      left=row[x]=wet;
    }
  }
  if(!field)return;
  spread(field);
  // A high confidence beach sample is a polygon interior. No propagated
  // value can reach 255. Never extrapolate ground from sand alone, an
  // inland shore, rock or a clipped field in the neighbouring slot.
  const payload=new Uint8Array(field.length*2);
  let beach=false;
  for(let i=0;i<field.length;i++){
    // A thin spit can separate the ocean from a lagoon by less than the
    // radius of the distance transform. Clip the result as well as its
    // seeds. Reserve a sub-threshold green value to veto adjacent halos.
    if(sea && !sea[i] && !night){
      const x=i%s-r,y=Math.floor(i/s)-r;
      if(x>=0 && x<n && y>=0 && y<n && rgba[4*(size*coords[y+1]+coords[x+1])+2]>=128){
        payload[2*i+1]=64;
        continue;
      }
    }
    if(!night)payload[2*i]=field[i];
    if(sea && cover?.[i]===255 && field[i]>=63) {
      payload[2*i+1]=255;
      beach=true;
    }
  }
  if(!night||beach)return payload;
}

// Where a lake lies in a tile without sea. Rivers stay out: their beds
// slope, and heights along them are too rough to tell a bank from the water.
// Same layout as the shore field, so that it takes its place in the atlas.
export function lakeField(water) {
  if(!water)return;
  const s=coastSide,n=coastCells,r=coastRim;
  let field,cells=0;
  polygons(water,p=>p.class==='lake'&&+p.intermittent!==1,(a,b)=>{
    field??=new Uint8Array(s*s*2);
    const k=2*((Math.floor(a/n)+r)*s+r+a%n);
    for(let j=k;j<k+2*(b-a);j+=2)field[j]=255;
    cells+=b-a;
  },null,n);
  if(cells<lakeCells)return;
  // The water in the colour page has finer cells. Reach two past its edge.
  const wide=field.slice();
  for(let y=2;y<s-2;y++)for(let x=2;x<s-2;x++) {
    const k=2*(y*s+x);
    if(field[k])continue;
    for(let d=-2;d<=2&&!wide[k];d++)
      if(field[k+2*d]||field[k+2*d*s])wide[k]=255;
  }
  return wide;
}
// The level of the lakes in a tile: the height that most of their surface
// shares. Null while the heights are not in or nothing there is level.
export function lakeLevel(field,height) {
  const s=coastSide,n=coastCells,r=coastRim,heights=[];
  for(let y=4;y<n;y+=8)for(let x=4;x<n;x+=8) {
    if(!field[2*((y+r)*s+x+r)])continue;
    const h=height((x+.5)/n,(y+.5)/n);
    if(Number.isFinite(h))heights.push(h);
  }
  if(!heights.length)return null;
  heights.sort((a,b)=>a-b);
  let best=0,level=null;
  for(let i=0,j=0;i<heights.length;i++) {
    while(heights[i]-heights[j]>1)j++;
    if(i-j+1>best){best=i-j+1;level=heights[(i+j)>>1];}
  }
  return best>=heights.length*.3 ? level : null;
}

function spread(field) {
  const s=coastSide;
  // The two-pass 8-neighbour transform costs the same in an intricate
  // harbour as along a straight beach. Keep an empty outer rim.
  for(let y=1;y<s-1;y++)for(let j=y*s+1;j<(y+1)*s-1;j++) {
    field[j]=Math.max(field[j],field[j-1]-step,field[j-s]-step,
      field[j-s-1]-diagonal,field[j-s+1]-diagonal);
  }
  for(let y=s-2;y>0;y--)for(let j=(y+1)*s-2;j>y*s;j--) {
    field[j]=Math.max(field[j],field[j+1]-step,field[j+s]-step,
      field[j+s-1]-diagonal,field[j+s+1]-diagonal);
  }
}
