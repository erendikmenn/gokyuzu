// Sparse emission in the same Web Mercator grid as the daytime surfaces.
// Lamp intervals and colours are illustrative, never a survey of individual lamps.
import {VectorTile} from '@mapbox/vector-tile';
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
export function paintLamps(ctx,bytes,{size,z,lat}){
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
      const q=sample(f.id??i),k=size/f.extent;
      if(q<.18)continue;
      const [a,b,c,d]=f.bbox().map(v=>v*k);
      if(c-a<1.1||d-b<1.1)continue;
      const dots=Math.min(16,Math.max(1,Math.round((c-a)*(d-b)*.029)));
      counts.buildings++;
      for(let j=0;j<dots;j++){
        const r=sample((f.id??i)+j*371+17),v=sample((f.id??i)+j*317+51);
        const x=a+(.08+.84*r)*(c-a),y=b+(.08+.84*v)*(d-b);
        const w=.95+q*1.6;
        ctx.fillStyle=inks[Math.floor(sample((f.id??i)+j+9)*inks.length)];
        ctx.globalAlpha=.038*q;ctx.fillRect(x-3.6,y-3.6,7.2,7.2);
        ctx.globalAlpha=.24+.60*r;ctx.fillRect(x-w/2,y-w/2,w,w);
        counts.lamps++;
      }
    }
    return counts;
  }finally{ctx.restore();}
}
