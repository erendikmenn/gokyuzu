// North-up EPSG:4326 exports, from tools/geo/world/orthophoto.py. Each site is
// wholly contained in one degree. Keep the shader's UVs small even on the GPU.
import { siteAt } from '../../world-sf/lagoon.js';
import { createUtm } from '../utm.js';
import { metres } from './precision.js';

// Four-kilometre north-up RGBA overlays. z is a stable lookup index,
// separate from UTM coordinates used by the two coastal surveys.
export const cities = [
  { id:'city-ist', lat:41.016, lon:28.972 },
  { id:'city-ank', lat:39.925, lon:32.849 },
  { id:'city-izm', lat:38.430, lon:27.143 },
  { id:'city-antalya', lat:36.88657, lon:30.70302 },
  { id:'city-bogaz', lat:41.045, lon:29.035 },
  { id:'city-kadikoy', lat:40.992, lon:29.029 },
  { id:'city-bursa', lat:40.18257, lon:29.0675 },
  { id:'city-bodrum', lat:37.0344, lon:27.43065 },
  { id:'city-eskisehir', lat:39.77439, lon:30.51912 },
  { id:'city-konya', lat:37.87273, lon:32.49244 },
  { id:'city-gaziantep', lat:37.06283, lon:37.37926 },
  { id:'city-trabzon', lat:41.00546, lon:39.73015 },
].map((site,z)=>({...site,x:-4,z}));
export function cityBasis(index, origin, result) {
  const site = cities[index];
  const scale = 111319.49/4000;
  result.set(site.lon+180-Math.floor(origin.lon+180),90-site.lat-Math.floor(90-origin.lat),
    Math.cos(site.lat*Math.PI/180)*scale,scale);
}
export const paris={id:'paris',lat:48.858,lon:2.305,span:10000,x:-5,z:0};
const photos = [
  paris,
  ...cities,
  { id:'aletsch', lat:46.538, lon:8.126, x:-3, z:0 },
  { id:'ksfo', lat:37.619, lon:-122.375, x:-1, z:0 },
  { id:'lszh', lat:47.458, lon:8.549, x:-2, z:0 },
];
const turkey = createUtm('EPSG:32635');
export function surveyAt(p, active) {
  if (Math.abs(p.lon-29.12)<.2 && Math.abs(p.lat-36.59)<.2) {
    const [e,n] = turkey.fwd(p.lon,p.lat);
    return siteAt({x:e-665970.929, z:4543471.274-n, y:p.altitudeM}, active?.x>0 ? active : null);
  }
  let nearest = null, best = Infinity;
  for (const site of photos) {
    if (Math.abs(p.lat-site.lat)>.08 || Math.abs(p.lon-site.lon)>.15) continue;
    const east = (p.lon-site.lon)*metres*Math.cos(site.lat*Math.PI/180);
    const south = (site.lat-p.lat)*metres;
    const range = Math.hypot(east,south,p.altitudeM);
    const score = range - (active===site ? 280 : 0);
    if (range < (site===paris?(active===site?12600:10400):(active===site ? 7900 : 6200)) && score<best) {
      nearest = site;
      best = score;
    }
  }
  return nearest;
}
