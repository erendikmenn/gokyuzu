import { regionalGrid } from './region-grid.js';

// A route can leave the printed chart on downwind and turn back on final.
// Use the middle imagery ring in assets/sf/terrain/index.json. The outer
// coarse ring remains visible beyond this envelope to fill the horizon.
export const bayFrame={crs:'EPSG:32610',originUTM:[555166.105,4163724.242]};
export const mid={x0:-30720,x1:34816,z0:-43008,z1:22528};
const grid=regionalGrid(bayFrame);
export function bayDistance(point){
  if(point.lon < -123.3 || point.lon > -121.5 || point.lat<36.8 || point.lat>38.5)return Infinity;
  const {x,z}=grid.position(point);
  return Math.max(mid.x0-x,x-mid.x1,mid.z0-z,z-mid.z1);
}

// Where a nearby field only has global pavement, withdraw the regional
// surface on descent. An overflight above its pad must not lose the city.
export function fieldMargin(position,fields){
  let margin=-Infinity;
  for(const f of fields||[]){
    if(f.regional)continue;
    const d=Math.hypot(position.x-f.x,position.z-f.z);
    if(!(d<5000+f.radius))continue;
    const h=Math.max(0,(position.y??f.elevation??0)-(f.elevation??0));
    // The survey mixer spans -2.5 .. +10 km. Confine an unsurveyed
    // strip's transition to the last 4.8 km outside its pavement and
    // below 583 m AGL. A wider disk covers neighbouring native finals.
    const beyond=Math.max(0,d-f.radius);
    margin=Math.max(margin,Math.min(12000-3*beyond,15000-30*h));
  }
  return margin;
}
