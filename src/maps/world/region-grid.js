// Geographic ownership is independent of which airport was selected. The
// same frames serve an overflight, a parked aircraft and a far route end.
import { createUtm } from '../utm.js';
import { distanceM } from '../world-airports/geo.js';

const hubs={ LTFM:'ist', LTBA:'ist', LTFJ:'ist', KSFO:'sf', KOAK:'sf', KNGZ:'sf' };
export const primaryRegion=code=>Object.prototype.hasOwnProperty.call(hubs,code)?hubs[code]:null;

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
// OurAirports owners of the two regional OSM surveys in airfields_table.py.
const osmSurvey={ LTBK:'4534', LTBX:'4546' };

// LTAC/LTBJ were modelled on a separate survey (up to 14.25 m difference).
// Snap the published set to the paint, preserving order, dimensions and use.
function alignPublished(field, pack, apt) {
  const runways=[],matched=new Set();
  for(const r of field.runways) {
    const native=apt.runways.find(s=>s.ends.some(e=>e.ident===r.aIdent)&&s.ends.some(e=>e.ident===r.bIdent));
    if(!native)return field;
    matched.add(native);
    const snap=(p,id)=>{
      const e=native.ends.find(e=>e.ident===id);
      return {...p,...pack.grid.point(e.x,e.z),headingDeg:e.headingGeo,elevationM:e.endElevation??e.elevation};
    };
    const a=snap(r.a,r.aIdent), b=snap(r.b,r.bIdent);
    if(!(distanceM(a,r.a)<20&&distanceM(b,r.b)<20&&distanceM(a,field)<10000&&distanceM(b,field)<10000))return field;
    runways.push({...r,a,b,elevationM:native.elevation});
  }
  const aligned={...field,runways,regional:pack.id};
  // A non-operational parallel surface or an old crossing can still shape
  // the regional height raster. Retain only its grade. It must never reach
  // runway selection, markings, lighting, approach guidance or the chart.
  if(matched.size<apt.runways.length && apt.runways.length<=6){
    aligned.groundProfiles=apt.runways.filter(s=>!matched.has(s)).map(s=>({
      width:s.width,
      ends:s.ends.map(e=>({...pack.grid.point(e.x,e.z),elevation:e.endElevation??e.elevation??s.elevation})),
    })).filter(s=>s.width>0 && s.ends.length===2 &&
      s.ends.every(e=>Number.isFinite(e.elevation)&&distanceM(e,field)<10000));
  }
  return aligned;
}

export function alignThresholds(field, pack) {
  const code=field.icao||field.id;
  const apt=pack.runways.airports.find(a=>a.icao===code);
  if (!apt) return field;
  if(pack.id==='tr' && code.startsWith('LT') && (field.provenance||field.country)) {
    // An indexed owner must have passed the directory join. Only the two
    // OSM surveys use the legacy alignment without an AD 2 position set.
    if(field.country!=='TR'||!['small_airport','medium_airport','large_airport'].includes(field.type))return field;
    const owner=field.provenance?.aipOwner;
    if(owner) {
      if(owner.id!==field.id||owner.sourceId!==field.sourceId||owner.icao!==code)return field;
      return alignPublished(field,pack,apt);
    }
    if(field.id!==code||!osmSurvey[code]||osmSurvey[code]!==field.sourceId)return field;
  }
  const strips=[];
  for (const r of apt.runways) {
    const key=s=>r.ends.find(e=>ident(e.ident)===ident(s));
    const old=field.runways.find(s=>key(s.aIdent)&&key(s.bIdent));
    const ends=old?[key(old.aIdent),key(old.bIdent)]:r.ends;
    const [a,b]=ends.map(e=>({...pack.grid.point(e.x,e.z),elevationM:e.elevation??r.elevation??apt.elevation}));
    // No unverified strips at a different airport with a matching code.
    if(distanceM(a,field)>10000||distanceM(b,field)>10000)continue;
    // The local AD 2 importer calls paved mixed runways 'composite'.
    // Use the same code as tools/geo/world/airfield-aip.mjs for these
    // surveyed surfaces only. Do not reinterpret free-text catalog data.
    const surface=pack.id==='tr' && r.surface==='composite' ? 'PEM' : r.surface || old?.surface || 'asphalt';
    strips.push({...old,a,b,aIdent:ends[0].ident,bIdent:ends[1].ident,
      elevationM:r.elevation??apt.elevation,geometry:'precise',estimatedEnd:false,
      lengthM:distanceM(a,b),widthM:r.width,surface});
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
