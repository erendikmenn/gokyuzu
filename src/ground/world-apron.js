import { ShapeUtils, Vector2 } from 'three';
import { pavement as pavementProbe } from './guidance.js';
import { chartExit, spurExit } from './chart-exit.js';
import { taxiStrips } from './runways.js';
import { atStand } from './stands.js';
import { streamedLead } from './stand-lead.js';
import { sideApronLink } from './apron-join.js';
import { serviceLayout } from './ramp-traffic.js';

// Adapt the world field's centre stop and surveyed ground to the existing
// nose-wheel allocator. Share mapped triangles with the taxi diagram.
function quad(name,a,b,width) {
  const dx=b.x-a.x,dz=b.z-a.z,scale=width*.5/(Math.hypot(dx,dz)||1), u=dz*scale,v=-dx*scale;
  const array=[a.x-u,0,a.z-v,a.x+u,0,a.z+v,b.x+u,0,b.z+v,b.x-u,0,b.z-v];
  return {name,geometry:{attributes:{position:{array}},index:{array:[0,1,2,0,2,3]}}};
}

// The chart keeps the original outer rings and holes. Use the renderer's
// triangulation in the chart projection, independent of tile residency.
function surveyMesh(polygons, local) {
  const vertices=[], index=[];
  for (const poly of polygons) {
    const rings=poly.map(ring=>ring.map(p=>{
      const pt=local(p);
      return new Vector2(pt.x,pt.z);
    }));
    const faces=ShapeUtils.triangulateShape(rings[0],rings.slice(1));
    const offset=vertices.length/3;
    for (const ring of rings) for (const p of ring) vertices.push(p.x,0,p.y);
    for (const f of faces) index.push(offset+f[0],offset+f[1],offset+f[2]);
  }
  return {name:'apt-apron',geometry:{attributes:{position:{array:vertices}},index:{array:index}}};
}

// A resident terminal has a physical lead-in, sometimes wider or shorter
// than the taxi chart. Its last triangles may be paint past the concrete.
function standSurface(geometry) {
  const detail=geometry?.attributes?.detail;
  if(!geometry?.index || !detail)return;
  const source=geometry.index.array, array=[];
  for(let i=0;i<source.length;i+=3){
    if(detail.getZ(source[i])<3.5)array.push(source[i],source[i+1],source[i+2]);
  }
  if(array.length)return {name:'apt-apron',leadIn:true,geometry:{attributes:geometry.attributes,index:{array}}};
}

// Only the immediate neighbourhood of the lead-in matters to the tug. Clip
// long segments too: both ends can be outside while the centre crosses it.
function nearbyPavement(paths,gate,local,radius=240) {
  const result=[];
  for (const path of paths) for (let i=1;i<path.length;i++) {
    if (path.apronExit) continue;
    const a=path[i-1], b=path[i], dx=b.x-a.x, dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    if (!(length>0)) continue;
    const u=dx/length,v=dz/length,x=gate.x-a.x,z=gate.z-a.z;
    const offset=x*u+z*v, half=Math.sqrt(radius**2-(x*v-z*u)**2);
    const lo=Math.max(0,offset-half), hi=Math.min(length,offset+half);
    if (!(hi>lo)) continue;
    const at=d=>local({x:a.x+u*d,z:a.z+v*d});
    result.push(quad('apt-taxiway',at(lo),at(hi),26));
  }
  return result;
}

function crossesApron(gate,paths) {
  const c=Math.cos(gate.heading),s=Math.sin(gate.heading);
  const loc=p=>[(p.x-gate.x)*c+(p.z-gate.z)*s,(p.z-gate.z)*c-(p.x-gate.x)*s];
  for (const path of paths) for(let i=1;i<path.length;i++) {
    const [x,z]=loc(path[i-1]), [u,v]=loc(path[i]);
    if (x*u>0 || Math.abs(x-u)<1) continue;
    const depth=z+x*(v-z)/(x-u);
    if(depth>32 && depth<170) return true;
  }
  return false;
}

export function worldApron(field,airport,group,spec) {
  const gate=field?.gate, nose=-spec.contacts?.find(c=>c.kind==='nose')?.position.z;
  if (!gate || !Number.isFinite(nose) || nose<=0) return null;
  const { x,z }=field, h=gate.headingDeg;
  const local=p=>({x:p.x-x,z:p.z-z});
  const centre={...local(gate),h}, stop=atStand(centre,nose);
  const stands=[{...stop,h,ref:gate.id,cls:'wide',occ:false}];
  const icao=gate.icao || airport?.icao;
  const children=(airport?.runways || []).filter(r=>r.ends?.length===2)
    .map(r=>quad('apt-runway',local(r.ends[0]),local(r.ends[1]),r.width));
  const mapped=group?.getObjectByName('airfield-'+icao);
  // The fallback station is visible only while its own apron has no
  // resident survey. Its short paths are scenery, not taxi clearances.
  const bay=field.needsTiles && group?.getObjectByName('world-gate-'+icao);
  const station=bay?.parent?.getObjectByName('regional-station');
  for (const [id,name] of [['aprons','apt-apron'],['taxiways','apt-taxiway'],['terminals','apt-building']]) {
    const mesh=mapped?.getObjectByName(id);
    if(mesh?.geometry?.index) children.push({name,geometry:mesh.geometry});
  }
  const lead=standSurface(mapped?.getObjectByName('gate-apron')?.geometry);
  if(lead)children.push(lead);
  // Only the provisional station uses an inferred lead-in. Neither a
  // resident apron nor a later chart may inherit the rectangular pad.
  const pad=quad('apt-pad',atStand(centre,nose+6),atStand(centre,-94),26);
  const mounted=children.some(mesh=>mesh.name==='apt-apron');
  const [forward,right]=serviceLayout(spec.id).door;
  const door=atStand({...gate,h},nose+forward,right);
  // A gate number alone is never a physical bridge. Both the mounted GLB
  // and the streamed terminal can arrive or be evicted after this call.
  const currentCab=()=>field.regional ? gate.regionalCab : field.cab;
  let native, checked;
  function contact() {
    // contact() is reached only for the bay near the player. Constructing
    // adapters for the other resident fields must not fetch their charts.
    gate.prepareTaxi?.();
    const cab=currentCab();
    if (!cab || cab.active?.()===false) return null;
    // The ramp watches identity to switch between stairs and the terminal.
    if (cab===native) return checked;
    const dx=cab.x-door.x, dz=cab.z-door.z;
    const side=dx*Math.cos(gate.heading)+dz*Math.sin(gate.heading);
    if (!(side < -1 && Math.hypot(dx,dz)<=32)) return null;
    if (!field.regional) return cab;
    native=cab;
    checked={...cab, floor:cab.floor??3.8, active:()=>currentCab()===cab && cab.active?.()!==false};
    return checked;
  }
  const empty=[];
  let chart, pavement, openTaxi, connections, footprint;
  const taxiPaths=()=>{
    gate.prepareTaxi?.();
    const paths=gate.regionalTaxi?.() ?? gate.chartPaths?.();
    if (!paths) {
      chart=footprint=null;
      return field.taxiPaths?.() ?? empty;
    }
    if (field.needsTiles && gate.mapped && paths.aprons?.length) {
      if (chart!==paths || !footprint || openTaxi!==gate.openTaxi) {
        openTaxi=gate.openTaxi;
        chart=paths;
        footprint=[surveyMesh(paths.aprons,local),...nearbyPavement(paths,gate,local,520)];
        const probe=pavementProbe({ground:{children:footprint},meta:{origin:[x,z]}},gate,520);
        const strips=taxiStrips(airport);
        const open=openTaxi && (line=>openTaxi([line],spec.span).length);
        // As on a resident apron, the survey can end at an oblique stub
        // directly behind the stand. Probe only the original pavement.
        const link=chartExit(gate,paths,probe,strips,open) ||
          spurExit(gate,paths,probe,strips,open);
        const survey=link?[...paths,link]:paths;
        connections=openTaxi ? openTaxi(survey,spec.span) : survey;
        // Only a measured transverse lane generates a concrete lead-in.
        // Keep it out of the probe used to discover new centre lines.
        const slab=streamedLead(gate,paths,strips,bay?.getObjectByName('gate-underlay')?.geometry);
        if(slab && connections.includes(slab.lane)){
          const {start,end,half}=slab;
          const p={...gate,h};
          if([-half,0,half].every(side=>probe(atStand(p,-start,side)))){
            footprint.push({...quad('apt-apron',atStand(centre,-start),atStand(centre,-end),2*half),leadIn:true});
          }
        }
      }
      return connections;
    }
    footprint=null;
    if (!field.regional || !gate.paved) return paths;
    if (chart!==paths || pavement!==gate.paved || openTaxi!==gate.openTaxi) {
      openTaxi=gate.openTaxi;
      chart=paths;
      pavement=gate.paved;
      let link=!gate.regionalTaxi && sideApronLink(gate,paths,airport.runways);
      if (!link && !gate.regionalTaxi) {
        const open=openTaxi && (line=>openTaxi([line],spec.span).length);
        link=spurExit(gate,paths,pavement,taxiStrips(airport),open);
      }
      if (!link && field.regional==='tr' && !gate.regionalTaxi && !crossesApron(gate,paths)) {
        const open=openTaxi && (line=>openTaxi([line],spec.span).length);
        link=chartExit(gate,paths,pavement,taxiStrips(airport),open);
      }
      const survey=link ? [...paths,link] : paths;
      connections=openTaxi ? openTaxi(survey,spec.span,airport) : survey;
    }
    return connections;
  };
  // Native airports can finish loading after this adapter was cached. A
  // streamed slot replacement also invalidates the old pavement snapshot.
  let source, tiles, snapshot;
  const ground={ get children() {
    const current=taxiPaths();
    // The route can stay stable while a streamed apron gains new pavement.
    const visible=gate.chartPaths?.() ? field.taxiPaths?.() : null;
    if (current!==source || tiles!==visible) {
      tiles=visible;
      if(footprint)snapshot=children.concat(footprint);
      else {
        const aprons=mapped ? empty : field.apronMeshes?.() || empty;
        snapshot=children.slice();
        if(!mounted && !aprons.length)snapshot.push(pad);
        if(!mapped)snapshot.push(...nearbyPavement(current,gate,local));
        for(const geometry of aprons)snapshot.push({name:'apt-apron',geometry});
      }
      source=current;
    }
    return snapshot;
  }};
  return {gate,taxiPaths,ground,airport,
    // An invented stand on a field with its own ground mesh has no pad. It is
    // usable only where that mesh is paved from the stop to the entry. The
    // mesh's pavement probe can be missing: then the stand counts as bare.
    get bare(){
      return !!field.regional && !gate.mapped &&
        ![gate.stop,gate,gate.entry].every(p=>gate.paved?.(p));
    },
    // Keep the original lines separate from filtered and synthetic
    // exits. Only the active survey can supply an aligned entry.
    surveyedLanes(paths) {
      if(field.regional || taxiPaths()!==paths)return null;
      if(footprint)return chart;
      return mounted && gate.chartPaths?.()===paths ? paths : null;
    },
    get provisional(){
      // Keep a verified centreline through streaming. A null pavement
      // probe, in contrast, explicitly retires the regional ground.
      return gate.mapped===false || gate.paved===null ||
        (!gate.chartPaths?.()?.length && field.needsTiles && station?.visible!==false);
    },
    get cab(){ return contact(); },
    meta:{icao,origin:[x,z],radius:Math.max(field.radius+1400,Math.hypot(centre.x,centre.z)+350),stands}};
}
