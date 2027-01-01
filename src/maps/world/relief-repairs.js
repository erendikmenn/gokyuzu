// The 90 metre survey of the ground sees roofs and building sites too. Where
// that lifts a landmark onto a hill, or sinks it into a pit, which is not
// there, the height of the streets around goes into the page before its
// upload. The picture, the flight model, houses and landmarks then
// read the same ground. Only the route planner keeps the raw survey.
import { DataUtils } from 'three';

// [latitude, longitude, metres of level ground, metres of slope, height]
export const repairs=[
  [39.991416,116.390439,250,150,46],   // roof of the National Stadium, 91 m
  [39.9158959,116.3908148,125,130,48], // Hall of Supreme Harmony, 53 m
  [39.9113,116.4603,230,130,39],       // the pit for CITIC Tower, 20 m
  [-33.87177,151.206685,115,400,26],   // towers round the Queen Victoria Building, 50 m
  [-37.81782,144.96639,80,100,10.5],  // towers over the middle of Flinders Street Station, 15 m
  [-37.82,144.9834,160,110,10],        // stands of the Cricket Ground, 24 m
];

/** Level a page of 1200 by 1200 half floats, one degree wide. x counts from
 * the date line, y from the north pole. Sample 0 lies on the edge itself. */
export function repairRelief(heights,x,y) {
  for(const [lat,lon,flat,slope,level] of repairs) {
    const u=(lon+180-x)*1200,v=(90-lat-y)*1200,south=92.66,east=south*Math.cos(lat*Math.PI/180),reach=flat+slope;
    const i0=Math.max(0,Math.ceil(u-reach/east)),i1=Math.min(1199,Math.floor(u+reach/east));
    const j0=Math.max(0,Math.ceil(v-reach/south)),j1=Math.min(1199,Math.floor(v+reach/south));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++) {
      const t=Math.min(1,Math.max(0,(Math.hypot((i-u)*east,(j-v)*south)-flat)/slope)),own=t*t*(3-2*t);
      if(own<1)heights[j*1200+i]=DataUtils.toHalfFloat(level+(DataUtils.fromHalfFloat(heights[j*1200+i])-level)*own);
    }
  }
  return heights;
}
