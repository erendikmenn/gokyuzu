// Geographic ownership is independent of which airport was selected. The
// same frames serve an overflight, a parked aircraft and a far route end.
import { createUtm } from '../utm.js';
import { distanceM } from '../world-airports/geo.js';

const hubs={ LTFM:'ist', LTBA:'ist', LTFJ:'ist', KSFO:'sf', KOAK:'sf', KNGZ:'sf' };
export const primaryRegion=code=>Object.hasOwn(hubs,code)?hubs[code]:null;

export function regionalGrid(region) {
  const grid=createUtm(region.crs), [E,N]=region.originUTM;
  return {
    position({lon,lat}) {
      const [e,n]=grid.fwd(lon,lat);
      return {x:e-E,z:N-n};
    },
    point(x,z) { return grid.inv(E+x,N-z); },
    // A local Jacobian follows the route projection (including grid
    // convergence and its non-uniform scales). Never cast a distant
    // route coordinate to Float32 before subtracting the camera.
    transform(utm, x, z) {
      const center=this.position(utm.inv(x,-z));
      const east=this.position(utm.inv(x+32,-z));
      const south=this.position(utm.inv(x,-z-32));
      const a=(east.x-center.x)/32,b=(south.x-center.x)/32;
      const c=(east.z-center.z)/32,d=(south.z-center.z)/32;
      return {a,b,c,d,x,z,u:center.x,v:center.z};
    },
  };
}
const ident=s=>String(s).replace(/^0(?=\d)/,'');
export function alignThresholds(field, pack) {
  const code=field.icao||field.id;
  const apt=pack.runways.airports.find(a=>a.icao===code);
  if (!apt) return field;
  const strips=[];
  for (const r of apt.runways) {
    const key=s=>r.ends.find(e=>ident(e.ident)===ident(s));
    const old=field.runways.find(s=>key(s.aIdent)&&key(s.bIdent));
    const ends=old?[key(old.aIdent),key(old.bIdent)]:r.ends;
    const [a,b]=ends.map(e=>({...pack.grid.point(e.x,e.z),elevationM:e.elevation??r.elevation??apt.elevation}));
    // No unverified strips at a different airport with a matching code.
    if(distanceM(a,field)>10000||distanceM(b,field)>10000)continue;
    strips.push({...old,a,b,aIdent:ends[0].ident,bIdent:ends[1].ident,
      elevationM:r.elevation??apt.elevation,geometry:'precise',estimatedEnd:false,
      lengthM:distanceM(a,b),widthM:r.width,surface:r.surface||old?.surface||'asphalt'});
  }
  if(!strips.length)return field;
  // Keep catalog ordering for matched thresholds so existing links open
  // on the same runway. Local-only strips follow the matched ones.
  const order=s=>field.runways.findIndex(r=>ident(r.aIdent)===ident(s.aIdent));
  const rank=s=>order(s)<0?Infinity:order(s);
  strips.sort((a,b)=>rank(a)-rank(b));
  return {...field,runways:strips,elevationM:apt.elevation,regional:pack.id};
}

export function regionCatalog(loader) {
  const loaded=new Map();
  function read(id) {
    if(!loaded.has(id)){
      const data='data/'+id+'/';
      const req=Promise.all(['region','runways'].map(k=>loader.loadJSON(data+k+'.json'))).then(([region,runways])=>
        ({id,region,runways,grid:regionalGrid(region)}));
      loaded.set(id,req);
      req.catch(()=>loaded.delete(id));
    }
    return loaded.get(id);
  }
  async function align(field) {
    if(!field)return null;
    const code=field.icao||field.id;
    const id=primaryRegion(code)||(/^LT[A-Z]{2}$/.test(code)||code==='LCEN'||code==='LCGK'?'tr':null);
    return id ? alignThresholds(field,await read(id)) : field;
  }
  return {read,align};
}

// Metres outside the region. Never feed the back side of the globe to UTM.
export function edgeDistance(p,bounds) {
  const [w,s,e,n]=bounds;
  return Math.max(Math.max(w-p.lon,p.lon-e)*111195*Math.cos(p.lat*Math.PI/180),
    Math.max(s-p.lat,p.lat-n)*111195);
}
