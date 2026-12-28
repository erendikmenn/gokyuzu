import { atStand } from './stands.js';
import { sideApronLink } from './apron-join.js';
import { serviceLayout } from './ramp-traffic.js';

// Adapt the world field's centre stop and surveyed ground to the existing
// nose-wheel allocator. Share mapped triangles with the taxi diagram.
function quad(name,a,b,width) {
  const dx=b.x-a.x,dz=b.z-a.z,scale=width*.5/(Math.hypot(dx,dz)||1), u=dz*scale,v=-dx*scale;
  const array=[a.x-u,0,a.z-v,a.x+u,0,a.z+v,b.x+u,0,b.z+v,b.x-u,0,b.z-v];
  return {name,geometry:{attributes:{position:{array}},index:{array:[0,1,2,0,2,3]}}};
}

// Only the 240 m neighbourhood of the lead-in matters to the tug. Clip
// long segments too: both ends can be outside while the centre crosses it.
function nearbyPavement(paths,gate,local) {
  const result=[];
  for (const path of paths) for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], dx=b.x-a.x, dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    if (!(length>0)) continue;
    const u=dx/length,v=dz/length,x=gate.x-a.x,z=gate.z-a.z;
    const offset=x*u+z*v, half=Math.sqrt(240**2-(x*v-z*u)**2);
    const lo=Math.max(0,offset-half), hi=Math.min(length,offset+half);
    if (!(hi>lo)) continue;
    const at=d=>local({x:a.x+u*d,z:a.z+v*d});
    result.push(quad('apt-taxiway',at(lo),at(hi),26));
  }
  return result;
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
  const station=field.needsTiles && group?.getObjectByName('world-gate-'+icao)?.parent?.getObjectByName('regional-station');
  for (const [id,name] of [['aprons','apt-apron'],['taxiways','apt-taxiway'],['terminals','apt-building']]) {
    const mesh=mapped?.getObjectByName(id);
    if(mesh?.geometry?.index) children.push({name,geometry:mesh.geometry});
  }
  // Mark the assigned lead-in and pushback lane, including unclassified ramp
  // pavement. The live wheel, water and swept-body checks still apply.
  children.push(quad('apt-pad',atStand(centre,nose+6),atStand(centre,-94),26));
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
  let chart, pavement, openTaxi, connections;
  const taxiPaths=()=>{
    gate.prepareTaxi?.();
    const paths=gate.regionalTaxi?.() ?? gate.chartPaths?.();
    if (!paths) return field.taxiPaths?.() ?? empty;
    if (!field.regional || !gate.paved) return paths;
    if (chart!==paths || pavement!==gate.paved || openTaxi!==gate.openTaxi) {
      openTaxi=gate.openTaxi;
      chart=paths;
      pavement=gate.paved;
      const link=!gate.regionalTaxi && sideApronLink(gate,paths,airport.runways);
      const survey=link ? [...paths,link] : paths;
      connections=openTaxi ? openTaxi(survey,spec.span) : survey;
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
      snapshot=mapped ? children : children.concat(nearbyPavement(current,gate,local),
        (field.apronMeshes?.() || []).map(geometry=>({name:'apt-apron',geometry})));
      source=current;
    }
    return snapshot;
  }};
  return {gate,taxiPaths,ground,airport,
    get provisional(){
      // Keep a verified centreline through streaming. A null pavement
      // probe, in contrast, explicitly retires the regional ground.
      return gate.mapped===false || gate.paved===null ||
        (!gate.chartPaths?.()?.length && field.needsTiles && station?.visible!==false);
    },
    get cab(){ return contact(); },
    meta:{icao,origin:[x,z],radius:Math.max(field.radius+1400,Math.hypot(centre.x,centre.z)+350),stands}};
}
