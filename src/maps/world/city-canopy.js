// Use the SF tree pack's species order and 12-byte record (x,z,s,h/0.25,
// rotation,tint). The worker keeps x,z local to the source tile so changing
// the flight's projection never requires a new network request.
import { featureSeed } from './city-styles.js';
export const species=['broadleaf','small','eucalyptus','cypress','pine','conifer','palm_date','palm_fan','shrub'];

function choose(lat,lon,wood,rank) {
  if(!wood&&rank<24)return 1;
  if(!wood&&rank<35)return 8;
  if(Math.abs(lat)<29&&!wood&&rank<49)return rank%2?6:7;
  if(wood&&Math.abs(lat)<29&&rank<5)return 7;
  if(wood&&lat<-16&&lon<-34&&lon>-62&&rank<19)return 2;
  if(lat<0&&lon>110&&lon<158&&rank<60)return 2;
  if(Math.abs(lat)>54&&rank<74)return rank%2?4:5;
  if(Math.abs(lat)>35&&rank<36)return 4;
  if(lat>28&&lat<46&&lon>-12&&lon<43&&rank<54)return 3;
  return rank<78?0:1;
}
const low=[7,4,13,9,11,12,6,10,1],spread=[11,6,13,7,12,12,7,8,2];

// More and less open stands share a continuous 16-cell lattice. Use
// global tile coordinates so adjacent and independently loaded trees
// agree at every border, even at the antimeridian.
function stand(x,z) {
  const i=x>>4,j=z>>4,k=(i+1)&262143;
  const u=(x&15)/16,v=(z&15)/16;
  const a=u*u*(3-2*u),b=v*v*(3-2*v);
  const h0=(1-a)*featureSeed(i,j)+a*featureSeed(k,j);
  const h1=(1-a)*featureSeed(i,j+1)+a*featureSeed(k,j+1);
  return ((1-b)*h0+b*h1)/4294967296;
}

export function canopy(zones,job,gardens) {
  const {width:N,step,vegetation}=zones;
  const {lat,x=0,y=0,size}=job;
  const lon=(x+.5)*360/16384-180;
  const paris=Math.abs(lon-2.2945)<.04&&Math.abs(lat-48.85837)<.04;
  const east=(lon-2.2945)*111319.49*Math.cos(48.858*Math.PI/180);
  const south=(48.85837-lat)*111319.49;
  // Thin a whole forest proportionally across the cell. Never fill a
  // quota from the upper-left corner and leave the remaining land bare.
  // A woodland crossing a tile boundary must have the same density on
  // both sides. Do not base its spacing on the rest of either tile.
  const max=size>512?23600:6500;
  const cover=Math.min(max*.96/(N*N),step*step/210);
  const garden=Math.min(cover*.52,step*step/510);
  let expected=0;
  for(let i=0;i<vegetation.length;i++)expected+=vegetation[i]===2?cover:vegetation[i]?garden:0;
  const extra=gardens?.length||0;
  if(!expected&&!extra)return;
  const limit=expected?Math.min(max,Math.ceil(expected*1.3)+16):0;
  const capacity=Math.min(max,limit+extra);
  const data=new Uint8Array(16+12*capacity),view=new DataView(data.buffer);
  data.set([84,82,69,49]); // TRE1 in tools/geo/city_trees.py
  let n=0;
  for(let i=0;i<N*N&&n<limit;i++) {
    // Odd stride permutes every slot in the power-of-two grid.
    const p=(i*23471)%(N*N),type=vegetation[p];
    if(!type)continue;
    const u=p%N,v=Math.floor(p/N),wood=type===2;
    if(paris) {
      // Existing Ville de Paris survey around Champ-de-Mars/Trocadéro.
      const a=east+(u+.5-N/2)*step,b=south+(v+.5-N/2)*step;
      if(a>-620&&a<786&&b>-644&&b<1023)continue;
    }
    const gx=x*N+u,gz=y*N+v,key=featureSeed(gx,gz);
    const scrub=type===3;
    const probability=wood?cover*(.25+1.5*stand(gx,gz)):garden;
    if((key&65535)/65536>=probability)continue;
    const a=Math.fround((u-N/2+.19+.62*((key>>>16)&255)/255)*step);
    const b=Math.fround((v-N/2+.19+.62*(key>>>24)/255)*step);
    if(zones.submerged?.(a/step+N/2,b/step+N/2))continue;
    const rank=featureSeed(key,91271),s=scrub?8:choose(lat,lon,wood,rank%100);
    const j=16+n*12;
    view.setFloat32(j,a,true);
    view.setFloat32(j+4,b,true);
    data[j+8]=s;data[j+9]=Math.round(4*(low[s]+spread[s]*((rank>>>8)&255)/255));
    data[j+10]=(rank>>>16)&255;data[j+11]=rank>>>24;
    n++;
  }
  // The original park and forest records stay byte-for-byte first.
  // Reject a garden if there is already nearby canopy or a water edge.
  for(let i=0;i<extra && n<max;i++) {
    const {x:a,z:b,seed,dry}=gardens[i];
    const u=a/step+N/2,v=b/step+N/2;
    if(zones.submerged?.(u,v) || zones.landUse(a,b)!=='residential')continue;
    if(paris && a+east>-620 && a+east<786 && b+south>-644 && b+south<1023)continue;
    let occupied=false;
    for(let y=Math.max(0,Math.floor(v)-1);y<=Math.min(N-1,Math.floor(v)+1);y++)
      for(let x=Math.max(0,Math.floor(u)-1);x<=Math.min(N-1,Math.floor(u)+1);x++)
        if(vegetation[y*N+x])occupied=true;
    if(occupied)continue;
    const s=dry ? [6,7,8,1][seed&3] : choose(lat,lon,false,seed%100);
    const j=16+n*12;
    view.setFloat32(j,a,true);
    view.setFloat32(j+4,b,true);
    data[j+8]=s;
    data[j+9]=Math.round(4*(s===8?1.1:4.2)*(1+((seed>>>8)&255)/255));
    data[j+10]=(seed>>>16)&255;data[j+11]=seed>>>24;
    n++;
  }
  if(!n)return;
  view.setUint32(12,n,true);
  return data.slice(0,16+n*12);
}
