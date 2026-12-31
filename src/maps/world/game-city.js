import * as T from 'three';
import { surfaceFrame, placeSurface } from './surface-frame.js';
import { cityPrefix,radialCoverage,heldPrefix } from './city-density.js';
import { cityPart,partBytes,partEnd,moved,growthBytes,indexBytes,drawn } from './city-parts.js';
import { gradeBounds } from './grade-bounds.js';
import { fitToGrade, settledSurface } from './building-grade.js';
import { gameRoofs } from './game-roof.js';
import { gameCanopy } from './game-canopy.js';
import { gameSkyline } from './game-skyline.js';
import { skylineStart } from './skyline.js';
import { cityMaterials } from './city-materials.js';
import { prepareCityGeometry } from '../../world-sf/city_material.js';
import { detectDevice, hardwareD3D11 } from '../../core/gpu-device.js';

// Measured relative to local geographic east. Keep all geometry in the same
// frame as the surface even at the opposite end of a long great-circle leg.
export function gridRotation(utm, lon, lat) {
  if (!utm.fwd) return 0;
  const [x,n]=utm.fwd(lon-.00001,lat), [X,N]=utm.fwd(lon+.00001,lat);
  return Math.atan2(N-n,X-x);
}

// Vertices `from` to `to` of the plan, with an index that starts at zero.
function geometry(city,device,from,to,index) {
  const g=new T.BufferGeometry();
  const attr=(array,size,normalized=false)=>new T.BufferAttribute(array.subarray(from*size,to*size),size,normalized);
  g.setAttribute('position',attr(city.pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('normal',attr(city.normal,3,true));
  const facade=attr(city.uv,2);
  facade.isFloat16BufferAttribute=true;
  g.setAttribute('uv',facade);
  // The same half-float workaround as native city tiles on ANGLE/D3D11.
  const layer=city.layer.subarray(from*2,to*2);
  g.setAttribute('uv2',new T.BufferAttribute(hardwareD3D11(device)?new Uint16Array(layer):layer,2));
  g.setAttribute('color',attr(city.tint,4,true));
  prepareCityGeometry(g,device);
  g.setIndex(new T.BufferAttribute(index,1).setUsage(city.ranks?T.StaticDrawUsage:T.DynamicDrawUsage));
  g.setDrawRange(0,0);
  g.userData.attributeBytes=Object.values(g.attributes).reduce((n,attr)=>n+attr.array.byteLength,index.byteLength);
  return g;
}

function project(entry,utm) {
  const {mesh,lon,lat}=entry,[east,north]=utm.fwd(lon,lat);
  entry.axes=surfaceFrame(utm,lon,lat);
  mesh.position.set(east,0,-north);
  placeSurface(mesh,entry.axes);
}
function rangeTo(point,entry) {
  const {mesh,half,axes:[a,b,k,d]}=entry;
  const x=point.x-mesh.position.x,z=point.z-mesh.position.z,det=a*d-b*k;
  // Use the closest point of the projected tile, not the centre. A
  // building across an edge is as detailed as one under the aircraft.
  entry.cameraX=(d*x-k*z)/det;
  entry.cameraZ=(a*z-b*x)/det;
  return Math.hypot(Math.max(0,Math.abs(entry.cameraX)-half),Math.max(0,Math.abs(entry.cameraZ)-half));
}
function bounds(entry) {
  const {sphere}=entry;
  if(!Number.isFinite(entry.lo)) {
    sphere.center.y=0;sphere.radius=2*entry.half;
    return;
  }
  sphere.center.y=(entry.lo+entry.hi)/2;
  sphere.radius=Math.hypot(1.65*entry.half,(entry.hi-entry.lo)/2)+100;
}

export function gameCity(group,utm,getHeight,excluded,night,stats,uniforms,ctx={}) {
  const tiles=new Map(),materials=cityMaterials(ctx,night,stats,group);
  const device=detectDevice(),canopy=gameCanopy(group,utm,getHeight,(x,z)=>excluded(x,z,true),stats,ctx);
  const skyline=gameSkyline(install,remove,stats),covered=new Map();
  const roofs=gameRoofs(device),grade={height:0,extend:0};
  let closed=false,clock=0,surface=0,survey,last=null,rush=0,pace=1/60;
  function remove(slot) {
    const entry=tiles.get(slot);
    if(!entry)return;
    roofs.remove(entry);
    entry.mesh.removeFromParent();
    for(const part of entry.parts)part.mesh.geometry.dispose();
    tiles.delete(slot);
  }

  // Keep a partially uploaded cell useful during a fast approach. Settle
  // whole buildings in skyline order, reserving a bounded amount of CPU
  // time per frame. Never expose the unsampled vertices at sea level.
  function settle(entry,from,to) {
    const {mesh,anchors,levels,hidden,axes:[a,b,k,d]}=entry;
    const {x,z}=mesh.position;
    const pos=entry.source.pos;
    const first=from?anchors[3*from-1]:0;
    // Remember the contiguous prefix checked against this survey. No
    // per-house cache. On a slope the adjusted roof level differs from
    // the anchor, so recheck that small subset in every refresh cycle.
    if(entry.surface!==surface)entry.bounds=surface&&!entry.distant&&entry.ends.length>=64
      ?gradeBounds(entry,utm,uniforms,survey):null;
    const checked=surface&&surface===entry.surface?entry.fitted:0;
    entry.surface=surface;
    entry.fitted=from<=checked?Math.max(checked,to):checked;
    let start=first,changed=false;
    for(let j=from;j<to;j++) {
      const i=j*3,u=anchors[i],v=anchors[i+1],end=anchors[i+2];
      const X=x+a*u+k*v,Z=z+b*u+d*v;
      let skip=excluded(X,Z);
      let h=skip?-12000:getHeight(X,Z),extend=0;
      const previous=levels[j];
      if(!skip&&!entry.distant&&(j>=checked||Math.abs(h-previous)>.12)) {
        // Inferred houses are optional. Omit steep lots and keep the
        // original terrain-fitting behaviour for measured buildings.
        const extra=j>=(entry.source.inferred?.[0]??Infinity);
        const rise=fitToGrade(grade,entry,start,end,previous,h,getHeight,extra);
        if(extra && rise>3.5) {skip=true;h=-12000;}
        else {h=grade.height;extend=grade.extend;}
      }
      if(!!skip!==hidden.has(j)) {
        if(skip)hidden.add(j);else hidden.delete(j);
        entry.exclusionRevision++;
      }
      const dh=h-previous;
      if(Number.isFinite(h)&&(Math.abs(dh)>.12||extend>.05)) {
        for(let i=start*3+1;i<end*3;i+=3)pos[i]+=dh-(extend&&pos[i]<previous-.1?extend:0);
        levels[j]=h;changed=true;
      }
      if(!skip&&Number.isFinite(h)) {
        // The first vertex of every building belongs to its roof.
        entry.lo=Math.min(entry.lo,h-18);entry.hi=Math.max(entry.hi,pos[3*start+1]+6);
      }
      start=end;
    }
    if(changed) {
      entry.groundVersion++;
      moved(entry.parts,first,start);
    }
    bounds(entry);
  }

  // The full, reusable plan stays on the CPU. Only upload the parts that
  // can actually be drawn, with some headroom for an approach. Parts that
  // are already on the GPU stay there. Shrinkage is delayed to avoid churn
  // when flying a circuit around a distance boundary.
  function grow(entry,to) {
    const {source,mesh,loaded}=entry;
    entry.mask.fill(0,loaded,to);
    const part=cityPart(source,loaded,to,device,geometry,mesh?mesh.material:materials.select(false));
    part.mask=entry.mask.subarray(loaded,to);
    part.mesh.geometry.boundingSphere=entry.sphere;
    if(mesh) {
      part.mesh.name='world-city-part';
      part.mesh.castShadow=mesh.castShadow;
      mesh.add(part.mesh);
    }
    entry.parts.push(part);entry.loaded=to;entry.shrinkAfter=clock+8;
    return part;
  }
  function shrink(entry) {
    if(clock<entry.shrinkAfter)return;
    while(entry.parts.length>1&&entry.parts.at(-1).from>=entry.target*1.3) {
      const part=entry.parts.pop();
      part.mesh.removeFromParent();part.mesh.geometry.dispose();
      entry.loaded=part.from;
      entry.ready=Math.min(entry.ready,part.from);
    }
  }

  function install(t,city,distant=false) {
    if(closed)return;
    remove(t.slot);
    if(!distant)canopy.install(t,city?.trees);
    if(!city?.ends?.length)return;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(t.y+.5)/16384)))*180/Math.PI;
    const lon=(t.x+.5)*360/16384-180;
    const {anchors,ends}=city;
    const planBytes=Object.values(city).reduce((sum,array)=>sum+array.byteLength,0);
    const entry={mesh:null,parts:[],loaded:0,mask:new Uint8Array(ends.length),sphere:new T.Sphere(),source:city,key:t.key,paid:false,held:0,groundVersion:0,surface:0,fitted:0,bounds:null,distant,planBytes,shrinkAfter:clock+8,anchors,ends,lon,lat,half:20015114.44*Math.cos(lat*Math.PI/180)/16384,
      levels:new Float32Array(ends.length),hidden:new Set(),exclusionRevision:0,lo:Infinity,hi:-Infinity,
      ready:distant?0:Math.min(64,ends.length),refresh:0,next:clock+.4};
    const {mesh}=grow(entry,partEnd(city,0));
    entry.mesh=mesh;
    mesh.name=(distant?'world-skyline-':'world-city-')+t.key;
    entry.ready=Math.min(entry.ready,entry.loaded);
    project(entry,utm);
    // A terminal must be raycastable when the gate bridge next updates.
    if(!distant) {
      settle(entry,0,entry.ready);
      mesh.geometry.setDrawRange(0,ends[entry.ready-1]);
    }
    tiles.set(t.slot,entry);group.add(mesh);
    if(group.visible)materials.load();
    else materials.hidden(mesh);
    return entry;
  }

  // A teleport or a camera cut, not flight at 16x speed on a slow device.
  // Local coordinates can be replaced at any time, so compare the globe.
  function jumped({lat,lon,altitudeM},dt) {
    const old=last;
    last={lat,lon,altitudeM};
    if(!old)return false;
    const east=(lon-old.lon+540)%360-180;
    return Math.hypot(111195*(lat-old.lat),111195*east*Math.cos(lat*Math.PI/180),altitudeM-old.altitudeM)>120+9600*dt;
  }
  function update(point,dt,uploads) {
    survey=uploads;
    surface=settledSurface(uniforms,uploads?.revision);
    clock+=dt;
    if(group.visible)materials.visit(point.lat,point.lon);
    const agl=Math.max(0,point.altitudeM-(stats.meanHeight||0));
    // Behind the loading screen and after a jump, fill the view as fast as
    // the CPU budget allows. Upload limits only apply to continuous flight.
    if(jumped(point,dt))rush=3;
    const free=!ctx.playable||rush>0;
    rush-=dt;
    // The limits are rates. A slow device gets the same bytes per second, but
    // a single long frame must not make the next upload larger as well.
    pace+=(Math.min(dt,.05)-pace)*.05;
    const share=Math.max(1,pace*60),growth=growthBytes*share;
    const scale=Math.max(.4,ctx.quality?.cityLodScale??1);
    canopy.update(agl,dt);
    const visible=[],unpaid=[];
    let sent=0,queue=0;
    covered.clear();
    for(const entry of tiles.values()) {
      if(entry.distant)continue;
      const distance=rangeTo(point,entry);
      entry.mesh.visible=group.visible&&distance<8000&&agl<4750;
      if(!entry.mesh.visible)continue;
      const range=Math.hypot(distance,agl)/scale;
      entry.distance=distance;
      entry.near=range<1300;
      entry.target=cityPrefix(entry.ends.length,range);
      shrink(entry);
      if(!entry.paid){unpaid.push(entry);continue;}
      covered.set(entry.key,Math.min(entry.ready,entry.target,entry.held));
      visible.push(entry);
    }
    // Many tiles can become visible together, for instance at the edge of a
    // native region. Their first parts count too. Closest first, and one
    // always fits. The others stay a silhouette until their turn.
    unpaid.sort((a,b)=>a.distance-b.distance);
    for(const entry of unpaid) {
      const {bytes}=entry.parts[0];
      if(!free&&sent&&sent+bytes>growth){entry.mesh.visible=false;queue++;continue;}
      sent+=bytes;entry.paid=true;visible.push(entry);
    }
    skyline.update(point,agl,scale,dt,group.visible,covered,visible);
    if(visible.length)materials.load();
    visible.sort((a,b)=>a.distant-b.distant||a.distance-b.distance);
    // Closest tiles first. One part always fits, however large it is.
    for(const e of visible) {
      if(e.distant)continue;
      // Ask early: a part should be there before its first building is due.
      const want=Math.min(e.ends.length,Math.ceil(e.target*1.12));
      while(e.loaded<want) {
        const to=partEnd(e.source,e.loaded);
        if(!free&&sent&&sent+partBytes(e.source,e.loaded,to)>growth){queue++;break;}
        sent+=grow(e,to).bytes;
      }
    }
    const start=performance.now(),deadline=start+1.45;
    // Relief can arrive after a whole downtown mesh. Give already visible
    // blocks close to the camera part of the existing budget even while
    // distant tiles are growing. Only revisit the prefix placed so far.
    function refresh(e,limit,batch) {
      const count=Math.min(e.ready,e.target);
      while(e.refresh<count&&performance.now()<limit) {
        const end=Math.min(e.refresh+batch,count);
        settle(e,e.refresh,end);e.refresh=end;
      }
      if(e.refresh>=count) {e.refresh=0;e.next=clock+(e.near ? .48 : 1.65);}
    }
    for(const e of visible) {
      if(e.distant||e.distance>1800||performance.now()>=start+.48)break;
      if(e.ready&&clock>=e.next)refresh(e,start+.48,32);
    }
    for(const e of visible) {
      const target=Math.min(e.target,e.loaded);
      while(e.ready<target&&performance.now()<deadline) {
        const end=Math.min(e.ready+96,target);
        settle(e,e.ready,end);
        e.ready=end;
      }
    }
    for(const e of visible) {
      if(clock<e.next||performance.now()>=deadline)continue;
      refresh(e,deadline,96);
    }
    // Refresh the lists that have waited longest first. No tile starves.
    const budget={left:free?Infinity:indexBytes*share,waiting:0,clock},lists=[];
    for(const e of visible)if(!e.distant)for(const part of e.parts)lists.push({e,part});
    const age=({part})=>part.mesh.geometry.userData.visibility?.at??-1;
    lists.sort((a,b)=>age(a)-age(b));
    for(const {e,part} of lists)radialCoverage(e,Math.min(e.ready,e.target),agl,scale,part,budget);
    let buildings=0,triangles=0,near=0,distant=0,cells=0,farTriangles=0,culled=0,units=0,draws=0;
    for(const e of visible) {
      let n=Math.min(e.ready,e.target);
      if(!e.distant)covered.set(e.key,n=e.held=heldPrefix(e.parts,n));
      const first=e.distant?skylineStart(e.source.ranks,covered.get(e.key)||0):0;
      if(n<=first){e.mesh.visible=false;continue;}
      const start=first?e.ends[first-1]:0;
      if(e.distant)e.mesh.geometry.setDrawRange(start,e.ends[n-1]-start);
      const material=materials.select(e.near),castShadow=e.near&&!night&&!!ctx.quality?.cityShadows;
      let count=0,shown=0;
      for(const part of e.parts) {
        const size=part.mesh.geometry.drawRange.count;
        part.mesh.material=material;part.mesh.castShadow=castShadow;
        // An empty part is still submitted once, to send its buffers.
        if(part.mesh!==e.mesh)part.mesh.visible=size>0||!part.sent;
        count+=size;shown+=part.shown;
        if(part.mesh.visible)drawn(part);
        if(size)draws++;
      }
      const skip=e.distant?0:n-shown;
      units+=roofs.update(e,n,e.distant?null:e.mask,agl,scale,clock);
      culled+=Math.max(0,skip);
      if(e.distant) {
        shown=n-first;
        for(const j of e.hidden)if(j>=first&&j<n)shown--;
      }
      if(!shown){e.mesh.visible=false;continue;}
      if(e.distant){distant+=shown;farTriangles+=count/3;}
      else {buildings+=shown;cells++;triangles+=count/3;}
      if(e.near)near++;
    }
    // The view is complete: back to the limits of continuous flight. After a
    // long jump the tiles come later, so wait for the survey as well.
    if(free&&!stats.coverRequests&&visible.every(e=>e.distant||e.ready>=e.target))rush=Math.min(rush,0);
    stats.cityDraws=draws;stats.cityUploadQueue=queue+budget.waiting;
    stats.roofUnits=units;stats.cityCulled=culled;stats.skylineBlocks=distant;stats.skylineTriangles=farTriangles;
    stats.buildings=buildings;stats.buildingTiles=cells;
    stats.cityTriangles=triangles;stats.cityNearTiles=near;
    let bytes=0,planBytes=0,gradeBytes=0;
    for(const e of tiles.values()) {
      for(const part of e.parts)bytes+=part.bytes;
      planBytes+=e.planBytes;
      gradeBytes+=e.bounds?.field.byteLength||0;
    }
    stats.cityGradeKiB=Math.ceil(gradeBytes/1024);
    stats.cityPlanMiB=+((planBytes+gradeBytes)/1048576).toFixed(1);
    stats.cityAttributeMiB=+(bytes/1048576).toFixed(1);
  }
  function reproject(resample=false) {
    canopy.reproject();
    for(const entry of tiles.values()) {
      project(entry,utm);
      entry.surface=0;entry.bounds=null;
      entry.refresh=0;entry.next=0;
      // Ground ownership changed. Do not draw a stale, unsampled prefix
      // until the normal per-frame budget has placed it on that surface.
      if(!resample)continue;
      entry.ready=0;entry.mesh.visible=false;
      for(const part of entry.parts) {
        const list=part.mesh.geometry.userData.visibility;
        if(list)list.n=part.from;
      }
    }
  }
  function dispose() {
    closed=true;
    for(const slot of tiles.keys())remove(slot);
    roofs.dispose();skyline.dispose();materials.dispose();canopy.dispose();
  }
  return {install,update,reproject,prepare:materials.load,dispose};
}
