import { Group } from 'three';
import { stripFrame, worldRunway } from './world-airfield-runway.js';
import { runwayLights } from './world-airfield-lights.js';
import { ownStrips } from './world-airfield-ownership.js';
import { runwayAids, arrivalLamps } from './arrival-lamps.js';
import { regionalGrade } from './regional-grade.js';

// A cold arrival can reach final before the local airport's meshes join
// the scene. Draw only the strips aligned by region-grid. Do not start
// another airport download or add a second apron, terminal or gate.
export function regionalApproach(object,field,runways,site,grainMap,night) {
  const {icao,elevation}=site;
  const frames=runways.map(stripFrame);
  // Reproject the remaining ground profiles in the same frame as the
  // active thresholds. Only the latter own meshes and operational lights.
  const ground=field.groundProfiles?.map(p=>stripFrame({width:p.width,ends:p.ends.map(e=>{
    const [x,n]=site.utm.fwd(e.lon,e.lat);
    return {x,z:-n,elevation:e.elevation};
  })}));
  const grade=regionalGrade(ground ? frames.concat(ground) : frames,elevation);
  let root,grain,lights,disposed=false;
  function close(){
    if(!root)return;
    lights?.dispose();
    root.removeFromParent();
    root.traverse(o=>{
      o.geometry?.dispose();
      o.material?.dispose();
    });
    grain.dispose();
    root=lights=grain=null;
  }
  const release=ownStrips(object,field,runways,hidden=>{
    close();
    frames.forEach((f,i)=>{f.hidden=hidden[i];});
  });
  function show(distance){
    if(disposed)return;
    if(!root){
      const live=frames.filter(f=>!f.hidden);
      if(!live.length)return;
      root=new Group();
      root.name='arrival-strips-'+icao;
      grain=grainMap();
      for(const [i,frame] of frames.entries()){
        if(frame.hidden)continue;
        const axis=grade?.axes[i];
        frame.elevation=axis?.start??elevation;
        frame.aids=runwayAids(icao,frame);
        if(grade?.bend)frame.offset=s=>grade.height(axis.x+s*axis.dx,axis.z+s*axis.dz)-axis.start-s*axis.slope;
        const dominant=frames.filter((other,j)=>!other.hidden&&(other.soft===frame.soft?j<i:!other.soft));
        const strip=worldRunway(frame,dominant,grain,night,site.renderer);
        const [a,b]=frame.ends;
        strip.name=icao+' '+a.ident+'/'+b.ident;
        // A shear, not a pitch rotation: the surveyed horizontal length
        // and width are unchanged. Pavement, paint and verge share it.
        if(axis?.slope){
          strip.matrixAutoUpdate=false;
          strip.updateMatrix();
          strip.matrix.elements[9]=-axis.slope;
        }
        root.add(strip);
      }
      // One chart-aligned light array spans every strip. Sample its own
      // axis at each lamp instead of inheriting the first strip's grade.
      const anchor=new Group(), first=live[0];
      anchor.rotation.y=-first.heading;
      anchor.position.set(first.ends[0].x,elevation,first.ends[0].z);
      const lightSite={...site,grade,compact:true};
      const plan=live.every(f=>f.aids)?arrivalLamps(live,lightSite):null;
      lights=runwayLights(anchor,live,lightSite,night,null,plan);
      if(lights)root.add(anchor);
      object.add(root);
    }
    lights?.(distance);
  }
  return {icao,grade,approach:{show,close},dispose(){
    disposed=true;
    close();
    release();
  }};
}

// airportGround fires before shaders finish and before the field joins
// the native scene. Check the actual attachment path at presentation.
export function drawnGround(pack,icao){
  if(!pack?.root.visible)return false;
  for(let o=pack.grounds.get(icao);o?.visible;o=o.parent){
    if(o===pack.root)return true;
  }
  return false;
}

// Only the field under this approach owns an interim draw. An unrelated
// airport on a long leg must not allocate pavement, lights or a texture.
export function approachHandoff(){
  let shown,contact;
  function close(){
    shown?.approach.close();
    shown=contact=null;
  }
  function update(fields,position,id,includesIstanbul,pack,active,blend){
    let field,d2=Infinity;
    for(const candidate of fields||[]){
      const d=(candidate.x-position.x)**2+(candidate.z-position.z)**2;
      if(d<d2){d2=d;field=candidate;}
    }
    if(!field?.approach || !id || (field.regional!==id&&!(includesIstanbul&&field.regional==='ist')) ||
       d2>(field.radius+14000)**2 || position.y>field.elevation+3200){
      close();
      return null;
    }
    const next=drawnGround(pack,field.icao)?null:field;
    if(shown!==next)shown?.approach.close();
    shown=next;
    shown?.approach.show(Math.sqrt(d2));
    // A different DEM can arrive while tyres are on the published grade.
    // Match its height over the same time span as the visual hand-off.
    if(!active)contact=field;
    else if(contact!==field || blend>=1)contact=null;
    return shown?.icao??null;
  }
  function height(x,z,from,to,blend){
    if(!contact || (x-contact.x)**2+(z-contact.z)**2>(contact.radius+1800)**2)return to;
    const y=from(x,z);
    return y+(to-y)*blend;
  }
  return {update,height,close};
}
