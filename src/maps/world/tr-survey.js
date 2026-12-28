import { regionalGrid } from './region-grid.js';
import { survey, spans } from './tr-coverage.js';

const grid=regionalGrid(survey);
const {size,rootMinX,rootMinZ}=survey;
// Signed distance to the union. Measure internal rows against the nearest
// *gap*, so individual 4 km tile edges never cause a fetch or a transition.
export function surveyDistance(point) {
  if(point.lon<24 || point.lon>47 || point.lat<33 || point.lat>44)return Infinity;
  const {x,z}=grid.position(point);
  const u=(x-rootMinX)/size, v=(z-rootMinZ)/size;
  let outside=81, inside=81;
  for(let j=Math.floor(v)-8;j<=Math.floor(v)+8;j++){
    const row=spans[j] || [];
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
  // Keep the outer padding as a transition and preload margin.
  return (Math.sqrt(outside)-Math.sqrt(inside))*size+9000;
}
