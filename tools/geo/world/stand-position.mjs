// The same WGS84 nose stop and final straight are used for verification
// and shipping. Headings are true, clockwise from north. The second point
// gives direction only. It is not an extra edge in the taxi network.
import {freeGrid} from '../../../src/maps/world/free-grid.js';

const rad=Math.PI/180;

export function standPosition([ref,lat,lon,h],contact=true) {
  if(!String(ref??'') || ![lat,lon,h].every(Number.isFinite) || Math.abs(lat)>=85 || Math.abs(lon)>180 || h<0 || h>360)
    throw Error('Expected a stand, WGS84 latitude, longitude, true heading in degrees');
  const b=freeGrid({lat,lon}).inv(-80*Math.sin(h*rad),-80*Math.cos(h*rad));
  return [String(ref),contact,lon,lat,b.lon,b.lat];
}
