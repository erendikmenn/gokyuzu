import * as T from 'three';
import { surfaceFrame, placeSurface } from './surface-frame.js';
import { gameCanopy } from './game-canopy.js';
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

function geometry(city,device) {
  const g=new T.BufferGeometry();
  const attr=(array,n,normalized=false)=>new T.BufferAttribute(array,n,normalized);
  g.setAttribute('position',attr(city.pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('normal',attr(city.normal,3,true));
  g.setAttribute('uv',attr(city.uv,2));
  // The same half-float workaround as native city tiles on ANGLE/D3D11.
  g.setAttribute('uv2',attr(hardwareD3D11(device)?new Uint16Array(city.layer):city.layer,2));
  const tint=attr(city.tint,4,true);
  g.setAttribute('color',tint);
  prepareCityGeometry(g,device);
  g.setAttribute('color',tint); // shared by the offline material
  g.setIndex(attr(city.faces,1));
  g.setDrawRange(0,0);
  g.boundingSphere=new T.Sphere();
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
  return Math.hypot(Math.max(0,Math.abs((d*x-k*z)/det)-half),
                    Math.max(0,Math.abs((a*z-b*x)/det)-half));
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
  const tiles=new Map(),materials=cityMaterials(ctx,night,stats);
  const device=detectDevice(),canopy=gameCanopy(group,utm,getHeight,excluded,stats,ctx);
  let closed=false,clock=0;
  function remove(slot) {
    const entry=tiles.get(slot);
    if(!entry)return;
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
    const attr=mesh.geometry.attributes.position, pos=attr.array;
    const first=from?anchors[3*from-1]:0;
    let start=first,changed=false;
    for(let j=from;j<to;j++) {
      const i=j*3,u=anchors[i],v=anchors[i+1],end=anchors[i+2];
      const X=x+a*u+k*v,Z=z+b*u+d*v;
      const skip=excluded(X,Z);
      if(skip)hidden.add(j);else hidden.delete(j);
      const h=skip?-12000:getHeight(X,Z),dh=h-levels[j];
      if(Number.isFinite(h)&&Math.abs(dh)>.12) {
        for(let i=start*3+1;i<end*3;i+=3)pos[i]+=dh;
        levels[j]=h;changed=true;
      }
      if(!skip&&Number.isFinite(h)) {
        // The first vertex of every building belongs to its roof.
        entry.lo=Math.min(entry.lo,h-18);entry.hi=Math.max(entry.hi,pos[3*start+1]+6);
      }
      start=end;
    }
    if(changed) {
      // Three clears these on upload. Coalesce in case a cell spends
      // several updates outside the camera frustum before its first draw.
      const old=attr.updateRanges[0];
      const lo=Math.min(first*3,old?.start??Infinity),hi=Math.max(start*3,old?old.start+old.count:0);
      attr.clearUpdateRanges();attr.addUpdateRange(lo,hi-lo);attr.needsUpdate=true;
    }
    bounds(entry);
  }

  function install(t,city) {
    if(closed)return;
    remove(t.slot);
    canopy.install(t,city?.trees);
    if(!city?.ends?.length)return;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(t.y+.5)/16384)))*180/Math.PI;
    const lon=(t.x+.5)*360/16384-180;
    const mesh=new T.Mesh(geometry(city,device),materials.select(false));
    mesh.name='world-city-'+t.key;
    mesh.receiveShadow=true;
    const {anchors,ends}=city;
    const entry={mesh,anchors,ends,lon,lat,half:20015114.44*Math.cos(lat*Math.PI/180)/16384,
      levels:new Float32Array(ends.length),hidden:new Set(),lo:Infinity,hi:-Infinity,
      ready:Math.min(64,ends.length),refresh:0,next:clock+.4};
    project(entry,utm);
    // A terminal must be raycastable when the gate bridge next updates.
    settle(entry,0,entry.ready);
    mesh.geometry.setDrawRange(0,ends[entry.ready-1]);
    tiles.set(t.slot,entry);group.add(mesh);
    if(group.visible)materials.load();
  }

  function update(point,dt) {
    clock+=dt;
    const agl=Math.max(0,point.altitudeM-(stats.meanHeight||0));
    const scale=Math.max(.4,ctx.quality?.cityLodScale??1);
    canopy.update(agl,dt);
    const visible=[];
    for(const entry of tiles.values()) {
      const distance=rangeTo(point,entry);
      entry.mesh.visible=group.visible&&distance<8000&&agl<4750;
      if(!entry.mesh.visible)continue;
      const range=Math.hypot(distance,agl)/scale;
      entry.distance=distance;
      entry.near=range<1300;
      // Keep the full nearby plan, then progressively retain larger
      // silhouettes. One drawRange ends at a whole-building boundary.
      // A z14 cell is up to 2.44 km across. Its nearest edge sets
      // shading quality, but using that edge to budget every roof in
      // the cell overdraws even far streets at full density. Preserve
      // the immediate neighbourhood across both sides of a tile seam.
      const inset=Math.min(.65*entry.half,distance);
      const densityRange=Math.hypot(distance+inset,agl)/scale;
      const share=Math.min(1,Math.pow(1300/Math.max(1,densityRange),2.5));
      entry.target=Math.min(entry.ends.length,Math.max(160,Math.ceil(entry.ends.length*share)));
      visible.push(entry);
    }
    if(visible.length)materials.load();
    visible.sort((a,b)=>a.distance-b.distance);
    const deadline=performance.now()+1.45;
    for(const e of visible) {
      while(e.ready<e.target&&performance.now()<deadline) {
        const end=Math.min(e.ready+96,e.target);
        settle(e,e.ready,end);
        e.ready=end;
      }
    }
    for(const e of visible) {
      if(clock<e.next||performance.now()>=deadline)continue;
      while(e.refresh<e.target&&performance.now()<deadline) {
        const end=Math.min(e.refresh+96,e.target);
        settle(e,e.refresh,end);e.refresh=end;
      }
      if(e.refresh>=e.target) {e.refresh=0;e.next=clock+(e.near ? .48 : 1.65);}
    }
    let buildings=0,triangles=0,near=0;
    for(const e of visible) {
      const n=Math.min(e.ready,e.target);
      e.mesh.geometry.setDrawRange(0,e.ends[n-1]);
      e.mesh.material=materials.select(e.near);
      e.mesh.castShadow=e.near&&!night&&!!ctx.quality?.cityShadows;
      buildings+=n;
      for(const j of e.hidden)if(j<n)buildings--;
      triangles+=e.ends[n-1]/3;
      if(e.near)near++;
    }
    stats.buildings=buildings;stats.buildingTiles=visible.length;
    stats.cityTriangles=triangles;stats.cityNearTiles=near;
  }
  function reproject() {
    canopy.reproject();
    for(const entry of tiles.values()) {
      project(entry,utm);
      entry.refresh=0;entry.next=0;
    }
  }
  function dispose() {
    closed=true;
    for(const slot of tiles.keys())remove(slot);
    materials.dispose();canopy.dispose();
  }
  return {install,update,reproject,dispose};
}
