// Same lamp channels as tools/geo/night_lights.py, plus local light spill
// in blue and a land mask in alpha. Decode them in the existing sRGB cover
// texture. The 3D bridge renderer owns the lamps above the water.
import { classifyRings } from '@mapbox/vector-tile';
import { coverTile } from './survey-cover.js';
import { streetWidth } from './street-field.js';

const intensity=new Map(Object.entries({
  motorway:1,trunk:.95,primary:.85,secondary:.8,tertiary:.65,minor:.45,service:.14,
  busway:.5,pier:.37,bridge:.72,
}));
const channels=new Map();
function colour(warm,led,spill) {
  const srgb=v=>Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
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
  const batches=new Map();
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i),p=f.properties;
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
}

function neighbourhoods(ctx,layers,size,ppm,counts) {
  const uses=layers.landuse;
  let urban=false;
  for(let i=0;i<uses?.length;i++) {
    const f=uses.feature(i);
    if(f.type!==3||!['residential','commercial','retail','industrial'].includes(f.properties.class))continue;
    urban=true;
    ctx.fillStyle=colour(0,0,f.properties.class==='residential'?.13:.18);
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
  const step=size/64;
  for(let level=1;level<=3;level++) {
    ctx.beginPath();
    for(let i=0;i<field.length;i++) {
      if(field[i]<(level===1?1:level===2?4:10))continue;
      const k=Math.min(4,ppm*4);
      ctx.rect((i%64)*step-k,Math.floor(i/64)*step-k,step+2*k,step+2*k);
    }
    ctx.fillStyle=colour(.035*level,0,.13+.095*level);
    ctx.fill();
  }
  return urban || counts.buildings>0;
}

function water(ctx,layers,size,ppm,counts) {
  ctx.globalCompositeOperation='destination-out';
  ctx.strokeStyle=ctx.fillStyle='#000';
  for(const layer of [layers.water,layers.waterway])for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i),p=f.properties;
    if(f.type<2||p.brunnel==='tunnel'||+p.intermittent===1)continue;
    ctx.beginPath();trace(ctx,f.loadGeometry(),size/f.extent,f.type===3);
    if(f.type===3) {
      ctx.fill('evenodd');
      if(p.class==='ocean')counts.shore=1;
    }
    else {
      ctx.lineWidth=(p.class==='river'?11:p.class==='canal'?6:2)*ppm;
      ctx.stroke();
    }
  }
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
    streets(ctx,layers.transportation,urban,ppm,size,counts);
    water(ctx,layers,size,ppm,counts);
    return counts;
  } finally {ctx.restore();}
}
