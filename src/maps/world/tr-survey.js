import { regionalGrid } from './region-grid.js';
import { survey, spans, middleSpans } from './tr-coverage.js';

const grid=regionalGrid(survey);
const {size,rootMinX,rootMinZ}=survey;
// Signed distance to the union. Measure internal rows against the nearest
// *gap*, so individual 4 km tile edges never cause a fetch or a transition.
function distance(rows,u,v,cell) {
  let outside=81, inside=81;
  for(let j=Math.floor(v)-8;j<=Math.floor(v)+8;j++){
    const row=rows[j] || [];
    const dz=Math.max(0,j-v,v-j-1);
    let land=Infinity, gap=0;
    for(let k=0;k<row.length;k+=2){
      const dx=Math.max(row[k]-u,u-row[k+1]);
      if(dx<=0){gap=-dx;land=0;break;}
      land=Math.min(land,dx);
    }
    outside=Math.min(outside,land*land+dz*dz);
    inside=Math.min(inside,gap*gap+dz*dz);
  }
  return (Math.sqrt(outside)-Math.sqrt(inside))*cell;
}

// Round small inlets in the cruise envelope. A 5-tap binomial filter in
// each direction suppresses one-cell notches without shifting a straight
// boundary. Cache the metre distances at grid corners, never the aircraft.
const weights=[1,4,6,4,1],corners=new Map();
function corner(x,z) {
  const key=x+1024*z;
  if(corners.has(key))return corners.get(key);
  let sum=0;
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    sum+=weights[i+2]*weights[j+2]*distance(middleSpans,x+i,z+j,size*2);
  }
  const metres=sum/256;
  corners.set(key,metres);
  return metres;
}
function envelope(u,v) {
  const x=Math.floor(u),z=Math.floor(v),a=u-x,b=v-z;
  const top=(1-a)*corner(x,z)+a*corner(x+1,z);
  const bottom=(1-a)*corner(x,z+1)+a*corner(x+1,z+1);
  return (1-b)*top+b*bottom;
}

export function surveyDistance(point,cruise=0) {
  if(point.lon<24 || point.lon>47 || point.lat<33 || point.lat>44)return Infinity;
  const {x,z}=grid.position(point);
  const u=(x-rootMinX)/size,v=(z-rootMinZ)/size;
  const near=distance(spans,u,v,size)+9000;
  if(!cruise)return near;
  // Coastal gaps in one level can close again after several kilometres
  // above water. Carry the flight across the actual next coarser tiles,
  // leaving room for the entire fade before their outer edge.
  const mid=distance(middleSpans,u/2,v/2,size*2);
  const high=Math.min(near,Math.max(mid+3000,envelope(u/2,v/2)+13500));
  return near+cruise*(high-near);
}
