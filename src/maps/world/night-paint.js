// Same lamp channels as tools/geo/night_lights.py, plus local light spill
// in blue and a land mask in alpha. Decode them in the existing sRGB cover
// texture. The 3D bridge renderer owns the lamps above the water.
import { classifyRings } from '@mapbox/vector-tile';
import { coverTile, paintWater } from './survey-cover.js';
import { pierNight } from './coast-contact.js';
import { streetWidth } from './street-field.js';

const intensity=new Map(Object.entries({
  motorway:1,trunk:.95,primary:.85,secondary:.8,tertiary:.65,minor:.45,service:.14,
  busway:.5,pier:.37,bridge:.72,
}));
const srgb=v=>Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
const channels=new Map();
function colour(warm,led,spill) {
  const rgb=(srgb(warm)<<16)|(srgb(led)<<8)|srgb(spill);
  if(!channels.has(rgb))channels.set(rgb,'#'+rgb.toString(16).padStart(6,'0'));
  return channels.get(rgb);
}

function trace(ctx,rings,scale,closed=false) {
  for(const ring of rings) {
    if(ring.length<2)continue;
    ctx.moveTo(ring[0].x*scale,ring[0].y*scale);
    for(let i=1;i<ring.length;i++)ctx.lineTo(ring[i].x*scale,ring[i].y*scale);
    if(closed)ctx.closePath();
  }
}

// Never illuminate the water underneath a modelled deck. A crossing
// without a supported ground lamp still contributes to the bridge count.
export function lampClass(p) {
  if(!streetWidth(p)||p.covered==='yes'||+p.covered===1)return;
  if(p.brunnel==='bridge'||p.class==='bridge')return 'deck';
  if(!intensity.has(p.class))return;
  return p.class==='motorway'||p.class==='trunk'||p.class==='primary'?'led':'warm';
}

function streets(ctx,layer,urban,ppm,size,counts) {
  const batches=new Map(),pavement=[];
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i),p=f.properties;
    // As in surveyCover, at-grade transportation polygons support the
    // surface. A raised deck must keep the channel beneath it.
    if(f.type===3 && p.brunnel!=='bridge' && p.class!=='bridge' && streetWidth(p))pavement.push(f);
    if(f.type!==2)continue;
    const channel=lampClass(p);
    if(!channel)continue;
    if(channel==='deck'){counts.bridges++;continue;}
    const rank=intensity.get(p.class);
    if(!urban&&rank<.7)continue;
    const width=streetWidth(p),level=+p.ramp===1?rank*.73:rank;
    const key=channel+'-'+width+'-'+level;
    if(!batches.has(key))batches.set(key,{led:channel==='led',width,level,lines:[]});
    batches.get(key).lines.push(f);
    counts.roads++;
  }
  // Limit the compositing operations independently of the number of
  // individual roads. Lighten keeps neighbourhood intersections from
  // saturating to white or looking brighter than the airport approach.
  for(const {led,width,level,lines} of batches.values()) {
    ctx.beginPath();
    for(const f of lines)trace(ctx,f.loadGeometry(),size/f.extent);
    const stroke=(width,energy,spill)=>{
      ctx.strokeStyle=colour(led?0:energy,led?energy:0,spill);
      ctx.lineWidth=Math.max(.7,width*ppm);
      ctx.stroke();
    };
    // The SF land shader suppresses values below .12. A lit minor
    // street needs to clear that threshold even at partial coverage,
    // while the unlit shoulders should have only indirect light.
    const power=level**.68;
    stroke(width+32,.045*power,.24*power);
    stroke(width+10,.16*power,.42*power);
    stroke(width,(led?.39:.46)*power,.58*power);
    // Local pools of light are smaller than the road surface. Vary their
    // spacing by class and keep the uninterrupted lamp band underneath.
    if(level>.2) {
      const gap=(led?38:level>.6?33:45)*ppm;
      ctx.setLineDash([Math.max(.45,.9*ppm),gap]);
      stroke(Math.min(4.4,width*.64),.84*power,.77*power);
      ctx.setLineDash([]);
    }
  }
  return pavement;
}

// Downsampled indirect neighbourhood lighting only. Street lines, windows
// and the final water cut-out keep their own higher resolution.
let patch;
const side=64, span=side+2;
const weights=Float32Array.from({length:10},(_,i)=>Math.sqrt(i));
const rows=new Float32Array(span*side);
export function neighbourhoodPixels(field,rgba) {
  // Separable 1:2:1 filter. Only duplicate boundary samples and cap the
  // contribution of dense blocks so they cannot outshine primary roads.
  for(let y=0;y<side;y++) {
    const k=y*side,row=y*span;
    let prev=weights[Math.min(9,field[k])],v=prev;
    for(let x=0;x<side;x++) {
      const next=weights[Math.min(9,field[k+Math.min(side-1,x+1)])];
      rows[row+x+1]=prev+2*v+next;
      prev=v;v=next;
    }
    rows[row]=4*weights[Math.min(9,field[k])];
    rows[row+span-1]=4*v;
  }
  for(let y=0;y<span;y++) {
    const top=Math.max(0,y-2)*span, bot=Math.min(side-1,y)*span;
    const mid=Math.min(side-1,Math.max(0,y-1));
    for(let x=0;x<span;x++) {
      const halo=rows[top+x]+2*rows[mid*span+x]+rows[bot+x];
      const present=field[mid*side+Math.min(side-1,Math.max(0,x-1))]>0;
      const energy=(present?.43:0)+halo*.045;
      const t=4*(y*span+x);
      rgba[t]=srgb(.038*energy);
      rgba[t+1]=0;
      rgba[t+2]=srgb(Math.min(.25,energy*.25));
      rgba[t+3]=255;
    }
  }
}

function paintNeighbourhood(ctx,field,size) {
  if(!patch) {
    const canvas=new OffscreenCanvas(span,span);
    const brush=canvas.getContext('2d',{willReadFrequently:true});
    patch={canvas,brush,pixels:brush.createImageData(span,span)};
  }
  neighbourhoodPixels(field,patch.pixels.data);
  patch.brush.putImageData(patch.pixels,0,0);
  const step=size/side;
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(patch.canvas,-step,-step,size+2*step,size+2*step);
}

function neighbourhoods(ctx,layers,size,ppm,counts) {
  const uses=layers.landuse;
  let urban=false;
  for(let i=0;i<uses?.length;i++) {
    const f=uses.feature(i);
    if(f.type!==3||!['residential','commercial','retail','industrial'].includes(f.properties.class))continue;
    urban=true;
    // A residential boundary is not a collection of lit buildings.
    // Keep its street treatment, but let the actual footprint field
    // below and lamp strokes supply the spill inside a housing area.
    if(f.properties.class==='residential')continue;
    ctx.fillStyle=colour(0,0,.10);
    ctx.beginPath();trace(ctx,f.loadGeometry(),size/f.extent,true);ctx.fill('evenodd');
  }
  const homes=layers.building;
  if(!homes)return urban;
  // One soft neighbourhood patch per footprint. Do not duplicate facade
  // windows in the terrain, and never span disjoint buildings in one way.
  const field=new Uint16Array(64*64);
  for(let i=0;i<homes.length;i++) {
    const f=homes.feature(i);
    if(f.type!==3||+f.properties.hide_3d===1||+f.properties.render_min_height>0)continue;
    for(const [ring] of classifyRings(f.loadGeometry())) {
      if(ring.length<4)continue;
      let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
      for(const p of ring) {
        l=Math.min(l,p.x);r=Math.max(r,p.x);t=Math.min(t,p.y);b=Math.max(b,p.y);
      }
      const x=Math.floor((l+r)*32/f.extent),y=Math.floor((t+b)*32/f.extent);
      if(x<0||x>=64||y<0||y>=64)continue;
      field[y*64+x]++;
      counts.buildings++;
    }
  }
  if(counts.buildings)paintNeighbourhood(ctx,field,size);
  return urban || counts.buildings>0;
}

export function paintLamps(ctx,bytes,{size,z,lat}) {
  const {layers}=coverTile(bytes);
  const ppm=size*2**z/(40030228.88*Math.cos(lat*Math.PI/180));
  const counts={buildings:0,roads:0,bridges:0};
  ctx.save();
  try {
    ctx.lineCap=ctx.lineJoin='round';
    ctx.globalCompositeOperation='lighten';
    const urban=neighbourhoods(ctx,layers,size,ppm,counts);
    const pavement=streets(ctx,layers.transportation,urban,ppm,size,counts);
    ctx.globalCompositeOperation='destination-out';
    paintWater(ctx,layers,size,ppm,counts,true);
    // Restore land alpha over water, without adding lamps or covering
    // the adjacent road and neighbourhood illumination.
    for(const f of pavement) {
      // Warm and LED lights always have a blue spill component. Two
      // faint equal channels without spill identify an unlit pier.
      const pier=f.properties.class==='pier';
      if(pier)counts.pier=true;
      ctx.globalCompositeOperation=pier?'source-over':'destination-over';
      ctx.fillStyle=pier?pierNight:'#000';
      ctx.beginPath();
      trace(ctx,f.loadGeometry(),size/f.extent,true);
      ctx.fill('evenodd');
    }
    return counts;
  } finally {ctx.restore();}
}
