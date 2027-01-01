import { landmarkSites } from './game-landmark-sites.js';

// Display flares and smoke rest this far around the holy places, at any
// height. Whatever is fired or dropped later has to ask here as well.
export const HOLY_M=3000;
const sites=landmarkSites.filter(s=>s.sacred), rad=Math.PI/180;

/** (x,z) of the flight's grid: is a holy place near by? */
export function holyPlaces(utm) {
  return (x,z)=>{
    const {lat,lon}=utm.inv(x,-z);
    return sites.some(s=>{
      const east=((lon-s.lon+540)%360-180)*Math.cos(s.lat*rad);
      return Math.hypot(lat-s.lat,east)*111195<HOLY_M;
    });
  };
}
