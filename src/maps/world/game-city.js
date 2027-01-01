import * as T from 'three';
import { surfaceFrame, placeSurface } from './surface-frame.js';
import { archived,cityPrefix,radialCoverage,tileScale,weakCard } from './city-density.js';
import { gradeBounds } from './grade-bounds.js';
import { extendWalls, fitToGrade, followGrade, markWalls, settledSurface } from './building-grade.js';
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

function geometry(city,device,count) {
  const end=city.ends[count-1],n=city.anchors[count*3-1];
  const g=new T.BufferGeometry();
  const attr=(array,size,normalized=false)=>new T.BufferAttribute(array.subarray(0,n*size),size,normalized);
  g.setAttribute('position',attr(city.pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('normal',attr(city.normal,3,true));
  const facade=attr(city.uv,2);
  facade.isFloat16BufferAttribute=true;
  g.setAttribute('uv',facade);
  // The same half-float workaround as native city tiles on ANGLE/D3D11.
  const layer=city.layer.subarray(0,n*2);
  g.setAttribute('uv2',attr(hardwareD3D11(device)?new Uint16Array(layer):layer,2));
  g.setAttribute('color',attr(city.tint,4,true));
  prepareCityGeometry(g,device);
  const indices=city.faces.subarray(0,end);
  const Index=n<=65535?Uint16Array:Uint32Array;
  const index=city.ranks?indices:new Index(indices);
  g.setIndex(new T.BufferAttribute(index,1).setUsage(city.ranks?T.StaticDrawUsage:T.DynamicDrawUsage));
  g.setDrawRange(0,0);
  g.boundingSphere=new T.Sphere();
  const arrays=new Set(Object.values(g.attributes).map(attr=>attr.array));
  g.userData.attributeBytes=[...arrays].reduce((n,array)=>n+array.byteLength,g.index.array.byteLength);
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
  const sphere=entry.mesh.geometry.boundingSphere;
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
  let closed=false,clock=0,surface=0,survey;
  function remove(slot) {
    const entry=tiles.get(slot);
    if(!entry)return;
    roofs.remove(entry);
    entry.mesh.removeFromParent();
    entry.mesh.geometry.dispose();
    tiles.delete(slot);
  }

  // Keep a partially uploaded cell useful during a fast approach. Settle
  // whole buildings in skyline order, reserving a bounded amount of CPU
  // time per frame. Never expose the unsampled vertices at sea level.
  function settle(entry,from,to) {
    const {mesh,anchors,levels,hidden,axes:[a,b,k,d]}=entry;
    const {x,z}=mesh.position;
    const {position:attr,aFacade:facade,aTint:paint}=mesh.geometry.attributes, pos=attr.array;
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
    const touched=new Set([attr]);
    for(let j=from;j<to;j++) {
      const i=j*3,u=anchors[i],v=anchors[i+1],end=anchors[i+2];
      const X=x+a*u+k*v,Z=z+b*u+d*v;
      let skip=excluded(X,Z);
      let h=skip?-12000:getHeight(X,Z),extend=0,steep=entry.steep.has(j);
      const previous=levels[j],rampart=entry.ramparts?.get(j);
      if(rampart&&!skip&&Number.isFinite(h)) {
        if(hidden.delete(j))entry.exclusionRevision++;
        if(j>=checked||Math.abs(h-previous)>.12) {
          if(followGrade(entry,start,end,rampart,getHeight))changed=true;
          levels[j]=h;
        }
        for(let i=start*3+1;i<end*3;i+=3) {
          entry.lo=Math.min(entry.lo,pos[i]);entry.hi=Math.max(entry.hi,pos[i]);
        }
        start=end;
        continue;
      }
      if(!skip&&!entry.distant&&(j>=checked||Math.abs(h-previous)>.12)) {
        // Inferred houses are optional. Omit steep lots and keep the
        // original terrain-fitting behaviour for measured buildings.
        const extra=j>=(entry.source.inferred?.[0]??Infinity);
        const rise=fitToGrade(grade,entry,start,end,previous,h,getHeight,extra);
        if(extra && rise>3.5) {skip=true;h=-12000;}
        else {h=grade.height;extend=grade.extend;steep=grade.steep;}
      }
      if(!!skip!==hidden.has(j)) {
        if(skip)hidden.add(j);else hidden.delete(j);
        entry.exclusionRevision++;
      }
      if(Number.isFinite(h)&&steep!==entry.steep.has(j)) {
        markWalls(pos,paint.array,start,end,previous,steep);
        if(steep)entry.steep.add(j);else entry.steep.delete(j);
        touched.add(paint);changed=true;
      }
      const dh=h-previous;
      if(Number.isFinite(h)&&(Math.abs(dh)>.12||extend>.05)) {
        if(extend>.05) {
          if(extendWalls(pos,facade.array,paint.array,start,end,previous,extend))touched.add(paint);
          touched.add(facade);
        }
        for(let i=start*3+1;i<end*3;i+=3)pos[i]+=dh-(extend&&pos[i]<previous-.1?extend:0);
        // A hidden wall moves as one piece and settles again when it returns.
        if(rampart)for(let i=0;i<rampart.length;i++)rampart[i]+=dh;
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
      // Three clears these on upload. Coalesce in case a cell spends
      // several updates outside the camera frustum before its first draw.
      for(const a of touched) {
        const old=a.updateRanges[0],size=a.itemSize;
        const lo=Math.min(first*size,old?.start??Infinity),hi=Math.max(start*size,old?old.start+old.count:0);
        a.clearUpdateRanges();a.addUpdateRange(lo,hi-lo);a.needsUpdate=true;
      }
    }
    bounds(entry);
  }

  // The full, reusable plan stays on the CPU. Only upload the prefix
  // that can actually be drawn, with enough headroom for an approach.
  // Growth is geometric and shrinkage delayed to avoid churning buffers
  // when flying a circuit around a distance boundary.
  function resize(entry) {
    const {target,capacity,mesh,source}=entry;
    if(target<=capacity&&(target*2.4>=capacity||clock<entry.shrinkAfter))return;
    // A few extra buildings on a dense approach must not double every
    // vertex buffer. Keep geometric growth and align small allocations.
    const next=Math.min(source.ends.length,Math.max(256,Math.ceil(target*1.47/128)*128));
    if(next===capacity)return;
    const old=mesh.geometry;
    mesh.geometry=geometry(source,device,next);
    entry.capacity=next;entry.shrinkAfter=clock+8;
    bounds(entry);old.dispose();
  }

  function install(t,city,distant=false) {
    if(closed)return;
    remove(t.slot);
    if(!distant)canopy.install(t,city?.trees);
    if(!city?.ends?.length)return;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(t.y+.5)/16384)))*180/Math.PI;
    const lon=(t.x+.5)*360/16384-180;
    const capacity=Math.min(256,city.ends.length);
    const mesh=new T.Mesh(geometry(city,device,capacity),materials.select(false));
    mesh.name=(distant?'world-skyline-':'world-city-')+t.key;
    mesh.receiveShadow=true;
    const {anchors,ends}=city;
    const planBytes=Object.values(city).reduce((sum,array)=>sum+array.byteLength,0);
    const entry={mesh,source:city,key:t.key,groundVersion:0,surface:0,fitted:0,bounds:null,distant,capacity,planBytes,shrinkAfter:clock+8,anchors,ends,lon,lat,half:20015114.44*Math.cos(lat*Math.PI/180)/16384,
      levels:new Float32Array(ends.length),hidden:new Set(),steep:new Set(),exclusionRevision:0,lo:Infinity,hi:-Infinity,
      ready:distant?0:Math.min(64,ends.length),refresh:0,next:clock+.4};
    if(city.ramparts)entry.ramparts=new Map(Array.from(city.ramparts,j=>
      [j,new Float32Array(anchors[3*j+2]-(j?anchors[3*j-1]:0))]));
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

  function update(point,dt,uploads) {
    survey=uploads;
    surface=settledSurface(uniforms,uploads?.revision);
    clock+=dt;
    if(group.visible){materials.visit(point.lat,point.lon);materials.warm();}
    const agl=Math.max(0,point.altitudeM-(stats.meanHeight||0));
    const scale=Math.max(.4,ctx.quality?.cityLodScale??1);
    canopy.update(agl,dt);
    const visible=[];
    covered.clear();
    for(const entry of tiles.values()) {
      if(entry.distant)continue;
      const distance=rangeTo(point,entry);
      entry.mesh.visible=group.visible&&distance<8000&&agl<4750;
      if(!entry.mesh.visible)continue;
      const range=Math.hypot(distance,agl)/scale;
      entry.distance=distance;
      entry.near=range<1300;
      entry.scale=tileScale(scale,entry.source,ctx.quality?.deviceClass);
      entry.target=cityPrefix(entry.ends.length,range*scale/entry.scale);
      resize(entry);
      covered.set(entry.key,archived(entry.source,Math.min(entry.ready,entry.target)));
      visible.push(entry);
    }
    skyline.update(point,agl,scale,dt,group.visible,covered,visible);
    if(visible.length)materials.load();
    visible.sort((a,b)=>a.distant-b.distant||a.distance-b.distance);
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
      while(e.ready<e.target&&performance.now()<deadline) {
        const end=Math.min(e.ready+96,e.target);
        settle(e,e.ready,end);
        e.ready=end;
      }
    }
    for(const e of visible) {
      if(clock<e.next||performance.now()>=deadline)continue;
      refresh(e,deadline,96);
    }
    // No building leaves the list nearer than 1450 m times the scale, so on a
    // weak card the list may be 3 % late. A few tiles in each frame, the
    // nearest first, or all of them would be sent to the card in the same one.
    const slow=weakCard(ctx.quality?.deviceClass);
    let turns=3;
    const turn=slow?()=>turns-->0:null;
    let buildings=0,triangles=0,near=0,distant=0,drawn=0,farTriangles=0,culled=0,units=0;
    for(const e of visible) {
      const n=Math.min(e.ready,e.target);
      if(!e.distant)covered.set(e.key,archived(e.source,n));
      const first=e.distant?skylineStart(e.source.ranks,covered.get(e.key)||0):0;
      if(n<=first){e.mesh.visible=false;continue;}
      const start=first?e.ends[first-1]:0;
      if(e.distant)e.mesh.geometry.setDrawRange(start,e.ends[n-1]-start);
      e.mesh.material=materials.select(e.near);
      e.mesh.castShadow=e.near&&!night&&!!ctx.quality?.cityShadows;
      const skip=e.distant?0:radialCoverage(e,n,agl,e.scale,slow?48*Math.min(1,e.scale):12,turn);
      const count=e.mesh.geometry.drawRange.count;
      const mask=skip?e.mesh.geometry.userData.visibility.mask:null;
      units+=roofs.update(e,n,mask,agl,scale,clock);
      culled+=skip;
      let shown=n-first-skip;
      if(e.distant)for(const j of e.hidden)if(j>=first&&j<n)shown--;
      if(!shown){e.mesh.visible=false;continue;}
      if(e.distant){distant+=shown;farTriangles+=count/3;}
      else {buildings+=shown;drawn++;triangles+=count/3;}
      if(e.near)near++;
    }
    stats.roofUnits=units;stats.cityCulled=culled;stats.skylineBlocks=distant;stats.skylineTriangles=farTriangles;
    stats.buildings=buildings;stats.buildingTiles=drawn;
    stats.cityTriangles=triangles;stats.cityNearTiles=near;
    let bytes=0,planBytes=0,gradeBytes=0;
    for(const e of tiles.values()) {
      bytes+=e.mesh.geometry.userData.attributeBytes;planBytes+=e.planBytes;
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
      if(resample){entry.ready=0;entry.mesh.visible=false;}
    }
  }
  function dispose() {
    closed=true;
    for(const slot of tiles.keys())remove(slot);
    roofs.dispose();skyline.dispose();materials.dispose();canopy.dispose();
  }
  return {install,update,reproject,prepare:materials.load,dispose};
}
