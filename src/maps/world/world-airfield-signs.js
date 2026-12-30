import { buildSigns } from '../../world-sf/airports_signs.js';
import { uploadContext } from '../../core/canvas-upload.js';

// OpenMapTiles carries a taxiway ref but no charted hold bars, directional
// instructions or runway guard light positions. The small wall panels
// share this SF atlas, with no extra draw or per-stand texture.
export function taxiSigns(lanes,space,field,night,boards=[]) {
  const {x,z,gate,compact,icao} = field;
  const eligible = lanes.filter(line=>line.ref && line.at(-1).distance>=46);
  if (!eligible.length && !boards.length) return;
  // Keep the native SF atlas to one row on phones and two on desktop.
  // A headless canvas without font metrics should leave the legend absent.
  const canvas = globalThis.document?.createElement('canvas');
  const ctx = canvas && uploadContext(canvas);
  if (typeof ctx?.measureText!=='function') return;
  ctx.font='bold 69px "Helvetica Neue", "Arial Narrow", Arial, sans-serif';
  if (!(ctx.measureText('A')?.width>0)) return;
  const seen = new Set(), sizes = new Map(), signs=[];
  let column=16, rows=1;
  for (const b of boards) {
    const w=Math.ceil(ctx.measureText(b.t).width+96*.7)+6;
    if (column+w>(compact?708:1500)) continue;
    signs.push(b);
    column+=w;
  }
  function panel(line,a,b,t,side) {
    const u=b.x-a.x, v=b.z-a.z, d=Math.hypot(u,v);
    if (d<10) return false;
    const nx=-side*v/d, nz=side*u/d;
    const px=a.x+t*u+nx*19, pz=a.z+t*v+nz*19;
    if ((px+x-gate.x)**2+(pz+z-gate.z)**2 < 160**2 || field.inStrip(px+x,pz+z,47)) return false;
    if (signs.some(s=>(s.x-px)**2+(s.z-pz)**2 < (s.t===line.ref ? 770 : 115)**2)) return false;
    // Keep both corners off adjacent lanes, aprons and the service area.
    for (const r of [-2.8,0,2.8]) {
      if (!space.clear(px+nx*r,pz+nz*r,16,4)) return false;
    }
    if (!seen.has(line.ref)) {
      const w=sizes.get(line.ref);
      if (column+w>2048) {
        if (rows===(compact?1:2)) return false;
        rows++;
        column=16;
      }
      column+=w;
      seen.add(line.ref);
    }
    signs.push({s:'loc',t:line.ref,x:px,z:pz,h:Math.atan2(-u,v)*180/Math.PI});
    return true;
  }
  // Cover long named lanes before placing another panel for the same ref.
  eligible.sort((a,b)=>b.at(-1).distance-a.at(-1).distance);
  for (const repeat of [false,true]) for (const line of eligible) {
    if (signs.length>=(compact?16:48)) break;
    if (seen.has(line.ref)!==repeat) continue;
    if (!repeat && rows===(compact?1:2) && column+74>2048) break;
    if (!sizes.has(line.ref)) sizes.set(line.ref,Math.ceil(ctx.measureText(line.ref).width+96*.7)+6);
    if (!repeat && rows===(compact?1:2) && column+sizes.get(line.ref)>2048) continue;
    for (const fraction of [.25,.75,.5,.12,.88]) {
      const distance=line.at(-1).distance*fraction;
      const i=line.findIndex(p=>p.distance>=distance);
      if (i<1) continue;
      const a=line[i-1], b=line[i], t=(distance-a.distance)/(b.distance-a.distance);
      if (panel(line,a,b,t,1) || panel(line,a,b,t,-1)) break;
    }
  }
  if (!signs.length) return;
  // Outside the runway verge the flattened terrain is 35 cm below
  // the simulation plane. Seat both SF legs just inside that surface.
  const getHeight=(px,pz)=>boards.find(b=>b.x===px && b.z===pz)?.y ?? -.36;
  const mesh=buildSigns({icao,origin:[0,0],signs},{terrain:{getHeight},renderer:field.renderer});
  mesh.material.emissiveIntensity=night*.9;
  return mesh;
}
