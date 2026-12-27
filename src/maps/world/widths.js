// Retain the reported end geometry and surface. A truncated whole-foot width
// may differ from the local metre source by up to one foot. Match identifiers,
// both geodetic ends and length before accepting the more precise value.
import { distanceM, validPoint } from '../world-airports/geo.js';
export function regionalWidths(airfields) {
  const byId=new Map(airfields.map(f=>[f.icao,f]));
  return field=>{
    const local = byId.get(field?.id);
    if (!local || field.country!=='TR' || !local.source?.startsWith('AIP Türkiye AD 2 ')) return field;
    const runways=field.runways.map(r=>{
      if (!validPoint(r.a) || !validPoint(r.b)) return r;
      const match=local.runways.find(p=>{
        if (!(Math.abs(p.width-r.widthM)<=.305 && Math.abs(p.length-r.lengthM)<=10)) return false;
        const a=p.ends.find(e=>e.ident===r.aIdent), b=p.ends.find(e=>e.ident===r.bIdent);
        return a && b && distanceM(a,r.a)<250 && distanceM(b,r.b)<250;
      });
      return match ? {...r,widthM:match.width,widthSource:local.source} : r;
    });
    return {...field,runways};
  };
}
