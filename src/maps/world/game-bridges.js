// The global globe owns one indexed, opaque batch. Slot-local survey
// metres stay on the CPU so a free-flight chart change needs no tile reads.
import * as T from 'three';
import { bridgeMaterial } from './bridge-material.js';
import { cityProfile } from './city-profile.js';
import { surfaceFrame } from './surface-frame.js';
import { bridgeLimits, BORE, CABLE, FOOT, MOUTH, STATION, SPAN, STONE } from './bridge-format.js';
import { endpoints, joinSeams, modelEnds } from './bridge-seams.js';

function latitude(y) {
  return Math.atan(Math.sinh(Math.PI*(1-y/8192)))*180/Math.PI;
}

// Project the three slant ranges onto the horizontal plane once per
// camera pose. The hot span loop then needs neither hypot nor its arguments.
const horizontal=(limit,h)=>h<limit?Math.sqrt(limit*limit-h*h):0;
const distance2=(x,z)=>x*x+z*z;

function buffer(slots,limits,stats) {
  const g=new T.BufferGeometry(),n=slots*limits.vertices;
  const dynamic=(array,size,normalized=false)=>new T.BufferAttribute(array,size,normalized).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',dynamic(new Float32Array(n*3),3));
  // One RGBA8 attribute per vertex. Non-road surfaces carry ordinary
  // linear RGB with a zero tag. Road/cable vertices use the same bytes
  // for width and station, avoiding another full-size GPU attribute.
  g.setAttribute('color',dynamic(new Uint8Array(n*4),4,true));
  g.setIndex(dynamic(new Uint32Array(3*limits.triangles),1));
  stats.bridgeBufferBytes=g.index.array.byteLength+g.attributes.position.array.byteLength+
    g.attributes.color.array.byteLength;
  g.setDrawRange(0,0);
  // Per-span culling below. Do not let Three scan every unused slot to
  // find a sort centre on the first draw.
  g.boundingSphere=new T.Sphere(new T.Vector3(),24000);
  return g;
}

// Three clears the ranges on upload. A hidden batch may accumulate updates
// over many frames, so reuse and coalesce each slot's dirty interval.
function mark(attr,range,start,count) {
  if(attr.updateRanges.indexOf(range)<0) {
    range.start=start;range.count=count;
    attr.updateRanges.push(range);
  } else {
    const end=Math.max(range.start+range.count,start+count);
    range.start=Math.min(range.start,start);range.count=end-range.start;
  }
  attr.needsUpdate=true;
}

// Observe uploads and fades, not the camera-relative xy fields that
// change on every frame. A stable DEM needs no new inverse projections.
function terrainRevision(u) {
  const previous=new Float64Array(64);
  let n,changed,version=0;
  function track(v) {
    if(previous[n]!==v) { previous[n]=v;changed=true; }
    n++;
  }
  return ()=>{
    const tiles=u.uRelief?.value;
    if(!tiles)return ++version;
    changed=false;n=0;
    track(u.uGlobalFade?.value||0);
    const peak=u.uPeakArea?.value;
    if(peak) { track(peak.x);track(peak.y);track(peak.z);track(peak.w); }
    for(let i=0;i<tiles.length;i++) {
      const p=tiles[i];
      track(p.x);track(p.y);track(p.z);track(u.uRegional?.value[i]||0);
    }
    const field=u.uAirfield?.value;
    if(field) { track(field.z);track(field.w); }
    const count=u.uOtherCount?.value||0;
    track(count);
    for(let i=0;i<count;i++) {
      const p=u.uOtherFields.value[i];
      track(p.z);track(p.w);
    }
    if(changed)version++;
    return version;
  };
}

export function gameBridges(group,utm,getHeight,stats,u,ctx) {
  const side=u.uCoverSide?.value||5,slots=new Array(side*side).fill(null);
  const ranges=Array.from({length:slots.length},()=>({paint:{},heights:{}}));
  let limits=bridgeLimits(cityProfile(ctx.quality),side===3);
  const indexRange={},frustum=new T.Frustum(),view=new T.Matrix4();
  const one=new T.Vector3(1,1,1),sphere=new T.Sphere();
  const revision=terrainRevision(u);
  let epoch=revision(),check=.2,cursor=0;
  let mesh,sample,clock=0,dirty=false,closed=false,replaced=null;
  stats.bridgePlanBytes=stats.bridgeBufferBytes=0;
  stats.bridgeStrips=stats.bridgeSkipped=0;

  // The first plan can arrive after the loading screen has linked the
  // programs of the scene. Leave it a deck that is never drawn.
  if(!ctx.playable&&ctx.renderer?.isWebGLRenderer) {
    sample=new T.Mesh(new T.BufferGeometry(),bridgeMaterial(u));
    for(const [name,size] of [['position',3],['color',4]])
      sample.geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(size*3),size));
    sample.name='world-bridge-program';
    sample.visible=false;
    group.add(sample);
  }
  function unload() {
    if(!sample)return;
    sample.removeFromParent();
    sample.geometry.dispose();
    sample=null;
  }

  function forget(i) {
    const e=slots[i];
    if(!e)return;
    if(e===replaced)replaced=null;
    stats.bridgePlanBytes-=e.bytes;
    slots[i]=null;
    dirty=true;
  }

  function project(e) {
    const {x,y,plan,base}=e,lat=latitude(y+.5),lon=(x+.5)*360/16384-180;
    const [east,north]=utm.fwd(lon,lat);
    const [a,b,k,d]=e.axes=surfaceFrame(utm,lon,lat);
    e.x0=east;e.z0=-north;
    const {position,color}=mesh.geometry.attributes,p=position.array;
    const pos=plan.position,st=plan.stations;
    const docks=e.docks=modelEnds(plan.docks,utm);
    const span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
    if(plan.footprints.length) {
      // Match the same affine tile coordinates used by game-city.
      replaced=e;
      e.centers??=new Float64Array(plan.footprints.length);
      for(let i=0;i<plan.footprints.length;i+=2) {
        const u=plan.footprints[i],v=plan.footprints[i+1];
        e.centers[i]=east+a*u+k*v;e.centers[i+1]=-north+b*u+d*v;
      }
    }
    let start=0;
    for(let i=0;i<st.length;i+=STATION) {
      // Reproject at each section, including both sides of a date-line
      // seam. Only small offsets from this anchor are affine.
      const dock=docks?.[i];
      const [X,N]=dock?dock.anchor:utm.fwd(lon+st[i]/span*360/16384,latitude(y+.5+st[i+1]/span));
      e.anchors[i]=X;e.anchors[i+1]=-N;
      const dx=X-mesh.position.x,dz=-N-mesh.position.z,end=st[i+4]*3;
      for(let j=start;j<end;j+=3) {
        const x=pos[j]-st[i],z=pos[j+2]-st[i+1];
        if(dock) {
          p[base+j]=dx+dock.axes[0]*x+dock.axes[2]*z;
          p[base+j+2]=dz+dock.axes[1]*x+dock.axes[3]*z;
        } else {
          p[base+j]=dx+a*x+k*z;
          p[base+j+2]=dz+b*x+d*z;
        }
      }
      start=end;
    }
    // Only coordinates change on a chart move. Reuse the uploaded
    // colours and station bands until this slot or buffer is replaced.
    if(e.painted!==mesh.geometry) {
      e.painted=mesh.geometry;
      const rgb=plan.color,uv=plan.band,out=color.array,offset=base/3*4;
      let k=offset;
      for(let i=0,j=0;i<rgb.length;i+=3,j+=2) {
        const edge=uv[j];
        if(edge===0) {
          out[k++]=rgb[i];out[k++]=rgb[i+1];out[k++]=rgb[i+2];out[k++]=0;
        } else if(edge>=STONE && edge<CABLE) {
          out[k++]=rgb[i];out[k++]=edge-STONE;out[k++]=uv[j+1];out[k++]=4;
        } else {
          const s=uv[j+1]+32768,span=Math.abs(edge);
          const bore=span>=BORE&&span<STONE,mouth=span>=MOUTH&&span<STONE;
          const width=span-(bore?BORE:mouth?MOUTH:0);
          out[k++]=span>CABLE?span-CABLE:Math.min(255,Math.round(width*.25));
          out[k++]=s&255;out[k++]=s>>8;
          out[k++]=span>CABLE?3:(bore?6:mouth?4:0)+(edge<0?1:2);
        }
      }
      mark(color,e.paint,offset,k-offset);
    }
    e.ends=endpoints(e,span);
    e.ready=e.refresh=0;
    settle(e,96);
  }

  function row(e,j,start,top,ground,edge) {
    const {base,anchors,plan}=e,pos=plan.position,p=mesh.geometry.attributes.position.array;
    const last=plan.stations[j+4]*3;
    for(let k=start+1;k<last;k+=3)p[base+k]=pos[k]===FOOT?ground-4:top+pos[k];
    if(edge?.joint)p[base+start+7]=p[base+start+10]=top+edge.joint.depth;
    anchors[j+3]=top;anchors[j+4]=ground;
  }

  function fit(e,i,force) {
    const {plan,base,anchors}=e,{stations:st,spans}=plan;
    const a=e.ends?.[i/SPAN*2],b=e.ends?.[i/SPAN*2+1];
    const attr=mesh.geometry.attributes.position;
    const first=spans[i+8]*STATION,end=spans[i+9]*STATION;
    const firstVertex=first?st[first-1]*3:0;
    let start=firstVertex,changed=false;
    for(let j=first;j<end;j+=STATION) {
      const height=getHeight(anchors[j],anchors[j+1]);
      anchors[j+2]=Number.isFinite(height)?height:0;
    }
    let lo=spans[i+10],hi=spans[i+11];
    if(e.docks) {
      const from=e.docks[first],to=e.docks[end-STATION];
      if(from)lo+=getHeight(from.x,from.z)||0;
      if(to)hi+=getHeight(to.x,to.z)||0;
    }
    const h=anchors[first+2],delta=anchors[end-STATION+2]-h;
    const low=a?.joint?.cap??st[first+3];
    const high=b?.joint?.cap??st[end-STATION+3];
    const slope=a?.joint?a.grade:b?.joint?b.grade:0;
    const startHeight=lo<0?h+low:lo,endHeight=hi<0?h+delta+high:hi;
    for(let j=first;j<end;j+=STATION) {
      const ground=anchors[j+2],last=st[j+4]*3;
      // Span a valley instead of draping the deck over the river bed.
      const t=st[j+2];
      const lift=slope?Math.min(st[j+3],low+slope*t,high+slope*(1-t)):st[j+3];
      // An approach to a known deck has a fixed end elevation. Adding a
      // second generic ramp here would introduce a hump at the anchorage.
      const grade=lo>=0||hi>=0?startHeight+(endHeight-startHeight)*t:Math.max(ground,h+delta*t)+lift;
      const top=spans[i+3]===3?0:Math.max(ground+.16,grade);
      if(force||Math.abs(top-anchors[j+3])>.06||Math.abs(ground-anchors[j+4])>.1) {
        const edge=j===first?a:j===end-STATION?b:null;
        row(e,j,start,top,ground,edge);
        // A relief fade can consume several frames of the station budget.
        // Share this sample immediately, without visiting the opposite tile.
        const ports=edge?.joint?.ports;
        for(let k=0;k<ports?.length;k++) {
          const q=ports[k];
          if(q===edge||q.joint!==edge.joint||q.owner.ready<=q.i)continue;
          const f=q.owner;
          row(f,q.j,q.start,top,ground,q);
          mark(attr,f.heights,f.base+q.start,f.plan.stations[q.j+4]*3-q.start);
        }
        changed=true;
      }
      start=last;
    }
    if(changed)mark(attr,e.heights,base+firstVertex,start-firstVertex);
    return (end-first)/STATION;
  }

  function settle(e,budget) {
    if(!e.refresh)e.epoch=epoch;
    while(e.refresh<e.plan.spans.length && budget>0) {
      budget-=fit(e,e.refresh,e.refresh>=e.ready);
      e.refresh+=SPAN;
    }
    e.ready=Math.max(e.ready,e.refresh);
    if(e.refresh===e.plan.spans.length)e.refresh=0;
    return budget;
  }

  function quality() {
    const next=bridgeLimits(cityProfile(ctx.quality),side===3);
    if(next===limits)return;
    limits=next;
    if(!mesh)return;
    const old=mesh.geometry;
    mesh.geometry=buffer(slots.length,limits,stats);
    old.dispose();
    for(let i=0;i<slots.length;i++) {
      const e=slots[i];
      if(!e)continue;
      // coverLayer requests smaller replacement plans after a downgrade.
      if(e.plan.position.length>limits.vertices*3) {
        forget(i);
        continue;
      }
      e.base=i*limits.vertices*3;
      project(e);
    }
    joinSeams(slots,mesh,fit);
    dirty=true;
  }

  function install(t,plan) {
    if(closed||!Number.isInteger(t.slot)||t.slot<0||t.slot>=slots.length)return;
    quality();
    forget(t.slot);
    dirty=true;
    if(!plan?.spans?.length||plan.position.length>3*limits.vertices) {
      joinSeams(slots,mesh,fit);
      return;
    }
    if(!mesh) {
      // The program stays linked as long as its material is used.
      const material=sample?.material||bridgeMaterial(u);
      unload();
      mesh=new T.Mesh(buffer(slots.length,limits,stats),material);
      mesh.name='world-bridges';
      mesh.frustumCulled=false;
      mesh.visible=false;
      const [x,n]=utm.fwd((t.x+.5)*360/16384-180,latitude(t.y+.5));
      mesh.position.set(x,0,-n);
      mesh.updateMatrix();
      group.add(mesh);
      // Plans can arrive behind a native bay many seconds before the
      // 50% geography blend first exposes a viaduct. Link this actual
      // RGBA road shader now, without touching its geometry or textures.
      if(ctx.playable&&ctx.renderer?.isWebGLRenderer&&ctx.precompile){
        try {Promise.resolve(ctx.precompile(mesh,false)).catch(()=>{});}
        catch {} // A cancelled link falls back to an ordinary first draw.
      }
    }
    let bytes=0;
    for(const key in plan)bytes+=plan[key].byteLength;
    stats.bridgePlanBytes+=bytes;
    const e=slots[t.slot]={x:t.x,y:t.y,plan,bytes,base:t.slot*limits.vertices*3,
      anchors:new Float64Array(plan.stations.length),...ranges[t.slot],
      wanted:new Uint8Array(plan.spans.length/SPAN)};
    project(e);
    joinSeams(slots,mesh,fit);
  }

  function reproject(anchor) {
    if(!mesh)return;
    const first=slots.find(Boolean);
    if(!first)return;
    if(anchor)mesh.position.set(anchor.x,0,anchor.z);
    else {
      const [x,n]=utm.fwd((first.x+.5)*360/16384-180,latitude(first.y+.5));
      mesh.position.set(x,0,-n);
    }
    mesh.updateMatrix();
    for(const e of slots)if(e)project(e);
    joinSeams(slots,mesh,fit);
    dirty=true;
  }

  // Keep the whole width and all surveyed bends when dense cities fill
  // the index buffer. A regular cross section starts with both pavement
  // edges. The two triangles between consecutive pairs cover its full
  // surface. Nearby decks and modelled landmarks keep their side faces.
  function stripCost(spans,j,lod) {
    if(lod===3||spans[j+3]===3||spans[j+10]>=0||spans[j+11]>=0)return spans[j+5]-spans[j+4];
    return (spans[j+9]-spans[j+8]-1)*6;
  }
  function strip(out,n,e,j) {
    const {stations,spans}=e.plan,base=e.base/3;
    const first=spans[j+8],end=spans[j+9];
    let a=base+(first?stations[first*STATION-1]:0);
    for(let r=first+1;r<end;r++) {
      const b=base+stations[r*STATION-1];
      out[n++]=a;out[n++]=a+1;out[n++]=b+1;
      out[n++]=a;out[n++]=b+1;out[n++]=b;
      a=b;
    }
    return n;
  }

  function draw(reserve,minimum) {
    const g=mesh.geometry;
    let n=0,tiles=0,count=0,near=0,strips=0,skipped=0;
    // Fixed bins avoid a sort and an allocation for every pose. Prefer a
    // complete nearby water crossing to a distant pedestrian overpass.
    for(let rank=9;rank>=2;rank--)for(let i=0;i<slots.length;i++) {
      const e=slots[i];
      if(!e)continue;
      if(rank===9)e.drawn=false;
      const {index,spans}=e.plan;
      for(let j=0,k=0;j<spans.length;j+=SPAN,k++) {
        let lod=e.wanted[k];
        if(!lod)continue;
        const priority=spans[j+3]===3?9:spans[j+10]>=0||spans[j+11]>=0?8:lod*2+spans[j+3];
        if(priority!==rank)continue;
        const first=spans[j+4],full=spans[j+5]-first;
        const floor=stripCost(spans,j,lod);
        reserve-=full;
        minimum-=floor;
        if(lod<3 && priority<8 && n+full+minimum>g.index.count && n+floor<=g.index.count) {
          n=strip(g.index.array,n,e,j);
          strips++;
        } else {
          // Upgrade only after reserving the other visible crossings.
          // Never remove a near deck or a tower to pay for a distant kerb.
          if(lod===3 && spans[j+3]!==3 && spans[j+10]<0 && spans[j+11]<0) {
            while(lod>1 && n+spans[j+4+lod]-first+minimum>g.index.count)lod--;
          } else if(lod===2 && priority<8 && n+spans[j+6]-first+reserve>g.index.count)lod=1;
          while(lod && n+spans[j+4+lod]-first>g.index.count)lod--;
          if(!lod){skipped++;continue;}
          if(lod===3)near++;
          const end=spans[j+4+lod],base=e.base/3;
          for(let f=first;f<end;f++)g.index.array[n++]=index[f]+base;
        }
        if(!e.drawn) { tiles++;e.drawn=true; }
        count++;
      }
    }
    if(n)mark(g.index,indexRange,0,n);
    g.setDrawRange(0,n);
    mesh.visible=!!n;dirty=false;
    stats.bridgeTiles=tiles;stats.bridgeTriangles=n/3;stats.bridgeDrawCalls=+mesh.visible;
    stats.bridgeSpans=count;stats.bridgeNear=near;
    stats.bridgeStrips=strips;stats.bridgeSkipped=skipped;
  }

  function update(point,dt,camera,supplement) {
    clock+=dt;
    if(!mesh)return;
    quality();
    const agl=Math.max(0,point.altitudeM-(stats.meanHeight||0));
    const active=group.visible && agl<4750 && agl<limits.range && Math.abs(point.lat??0)<84.95 &&
      (!!supplement||((u.uLandscape?.value??1)>.5 && (u.uSurfaceFade?.value??0)<.5));
    const anchor=u.uCoverAnchor?.value,lead=u.uCoverLead?.value,radius=(side-1)*.5;
    const cx=anchor?anchor.x+Math.floor(anchor.z+(lead?.x||0)):0;
    const cy=anchor?Math.max(radius,Math.min(16383-radius,anchor.y+Math.floor(anchor.w+(lead?.y||0)))):0;
    if(active && distance2(mesh.position.x-point.x,mesh.position.z-point.z)>12000**2)reproject(point);
    const near=horizontal(limits.near,agl),mid=horizontal(limits.mid,agl),far=horizontal(limits.range,agl);
    const tileRange=(limits.range+2000)**2;
    const cull=active&&camera?.isPerspectiveCamera;
    if(cull) {
      // Terrain is updated before the renderer has written the inverse
      // view matrix. Use this frame's pose without mutating the camera.
      view.compose(camera.position,camera.quaternion,one).invert().premultiply(camera.projectionMatrix);
      frustum.setFromProjectionMatrix(view);
    }
    if(active && clock>=check) { epoch=supplement?clock:revision();check=clock+(supplement ? .65 : .18); }
    let reserve=0,minimum=0,budget=144,evicted=false;
    for(let step=0;step<slots.length;step++) {
      const i=(cursor+step)%slots.length;
      const e=slots[i];
      if(!e)continue;
      const cell=u.uCoverSlots?.value[i];
      if(cell && (cell.x!==e.x || cell.y!==e.y)) {
        forget(i);
        evicted=true;
        continue;
      }
      // A previous cell can remain resident until its replacement arrives.
      // At high latitude several old rows still pass a metric range test.
      const dx=Math.abs(e.x-cx);
      const inside=!anchor||Math.min(dx,16384-dx)<=radius&&Math.abs(e.y-cy)<=radius;
      const shown=active && inside && distance2(point.x-e.x0,point.z-e.z0)<tileRange;
      if(shown && budget>0 && (e.refresh||e.epoch!==epoch))budget=settle(e,budget);
      const spans=e.plan.spans,axes=e.axes;
      for(let j=0,k=0;j<spans.length;j+=SPAN,k++) {
        let lod=0;
        if(shown && j<e.ready) {
          const x=e.x0+axes[0]*spans[j]+axes[2]*spans[j+1];
          const z=e.z0+axes[1]*spans[j]+axes[3]*spans[j+1];
          const r=spans[j+2];
          const d=distance2(x-point.x,z-point.z);
          if(d<(far+r)**2 && !supplement?.bridge(x,z)) {
            sphere.center.set(x,e.anchors[spans[j+8]*STATION+3],z);
            sphere.radius=r+55;
            if(!cull||frustum.intersectsSphere(sphere)) {
              lod=near&&d<(near+r)**2?3:mid&&d<(mid+r)**2?2:1;
            }
          }
        }
        if(lod) {
          reserve+=spans[j+5]-spans[j+4];
          minimum+=stripCost(spans,j,lod);
        }
        if(lod!==e.wanted[k]) { e.wanted[k]=lod;dirty=true; }
      }
    }
    if(evicted)joinSeams(slots,mesh,fit);
    cursor=(cursor+1)%slots.length;
    if(dirty)draw(reserve,minimum);
  }

  // Only confirmed tower and anchorage centres replace city extrusions.
  // Avoid scanning the entire tile window for every building in the world.
  function excludes(x,z) {
    if(!replaced)return false;
    const p=replaced.centers;
    for(let i=0;i<p.length;i+=2)if((x-p[i])**2+(z-p[i+1])**2<2.25)return true;
    return false;
  }

  function dispose() {
    closed=true;
    replaced=null;
    slots.fill(null);
    stats.bridgePlanBytes=stats.bridgeBufferBytes=0;
    sample?.material.dispose();
    unload();
    if(!mesh)return;
    mesh.removeFromParent();
    mesh.geometry.dispose();mesh.material.dispose();
    mesh=null;
    stats.bridgeTiles=stats.bridgeTriangles=stats.bridgeDrawCalls=stats.bridgeSpans=stats.bridgeNear=0;
    stats.bridgeStrips=stats.bridgeSkipped=0;
  }
  return {install,update,reproject,excludes,dispose};
}
