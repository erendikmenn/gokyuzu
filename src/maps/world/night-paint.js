// Sparse emission in the same Web Mercator grid as the daytime surfaces.
// Lamp intervals and colours are illustrative, never a survey of individual lamps.
import {VectorTile,classifyRings} from '@mapbox/vector-tile';
import {PbfReader} from 'pbf';

const roads=new Map([
  ['motorway',3],['trunk',3],['primary',2],['secondary',2],
  ['tertiary',1],['minor',1],['service',0],['pier',1],['bridge',2],
]);
function sample(id){
  let h=Math.imul((id|0)^(id>>>16),0x45d9f3b);
  h=Math.imul(h^(h>>>15),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967296;
}
export function paintLamps(ctx,bytes,{x,y,size,z,lat}){
  const {layers}=new VectorTile(new PbfReader(new Uint8Array(bytes)));
  const scale=size*2**z/(40075016.686*Math.cos(lat*Math.PI/180));
  const counts={buildings:0,roads:0,bridges:0,lamps:0};
  ctx.save();
  try{
    ctx.fillStyle='#000'; ctx.fillRect(0,0,size,size);
    ctx.lineCap=ctx.lineJoin='round';
    ctx.globalCompositeOperation='lighter';
    const streets=layers.transportation;
    for(let i=0;i<streets?.length;i++){
      const f=streets.feature(i),p=f.properties,rank=roads.get(p.class);
      if (rank===undefined||f.type!==2||p.brunnel==='tunnel'||p.indoor===1)continue;
      const b=p.brunnel==='bridge'||p.class==='bridge';
      const factor=size/f.extent;
      const lit=b||rank>1||!!layers.building?.length;
      if(!lit)continue;
      const gap=scale*(b?20:rank>1?33:43);
      const path=new Path2D();
      for(const line of f.loadGeometry()){
        if(line.length<2)continue;
        path.moveTo(line[0].x*factor,line[0].y*factor);
        for(let j=1;j<line.length;j++)path.lineTo(line[j].x*factor,line[j].y*factor);
      }
      const white=rank===3||b||sample(f.id??i)<.16;
      const power=rank===0 ? .36 : rank===1 ? .65 : 1;
      ctx.strokeStyle=white?'#ffe5b4':'#ff983c';
      ctx.globalAlpha=power*.078;
      ctx.lineWidth=Math.min(13,(18+4*rank)*scale);ctx.stroke(path);
      ctx.globalAlpha=power*.19;
      ctx.lineWidth=Math.max(1.1,(3.8+1.85*rank)*scale);ctx.stroke(path);
      ctx.globalAlpha=.92*power;
      ctx.strokeStyle=white?'#cee8ff':'#ffca76';
      ctx.lineWidth=Math.max(1.25,scale*(3.6+rank));
      ctx.setLineDash([.75,gap]);ctx.stroke(path);ctx.setLineDash([]);
      counts.roads++;if(b)counts.bridges++;
    }
    const homes=layers.building;
    const inks=['#ffbe6e','#ffd88e','#ffc575','#fef1ce','#bddfff','#ff9947'];
    for(let i=0;i<homes?.length;i++){
      const f=homes.feature(i);
      if(f.type!==3)continue;
      // Equal-height buildings share a feature. A single bounding box here
      // would put thousands of lights over water and in the gaps between blocks.
      const k=size/f.extent;
      for(const [ring] of classifyRings(f.loadGeometry())){
        if(!ring?.length)continue;
        const id=Math.imul(x*f.extent+ring[0].x,73856093)^Math.imul(y*f.extent+ring[0].y,19349663);
        const q=sample(id);
        counts.buildings++;
        if(q<.28)continue;
        const dots=Math.min(9,1+Math.floor(ring.length*.14));
        for(let j=0;j<dots;j++){
          const r=sample(id+j*371+17),v=sample(id+j*317+51);
          const index=Math.floor(v*(ring.length-1)),a=ring[index],b=ring[index+1]||a;
          const u=(a.x+(b.x-a.x)*r)*k,w=(a.y+(b.y-a.y)*r)*k;
          const width=.83+q*1.26;
          ctx.fillStyle=inks[Math.floor(sample(id+j+9)*inks.length)];
          ctx.globalAlpha=.037*q;ctx.fillRect(u-3.2,w-3.2,6.4,6.4);
          ctx.globalAlpha=.12+.71*r*r;ctx.fillRect(u-width/2,w-width/2,width,width);
          counts.lamps++;
        }
      }
    }
    return counts;
  }finally{ctx.restore();}
}
