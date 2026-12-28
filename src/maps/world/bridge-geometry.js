// Compile the visual bridge layer in the existing cover worker. Each section
// is a contiguous run of vertices with a common DEM anchor. Only index ranges
// change with distance. No shapes, materials or PBF objects leave the worker.
import { bridgePaths } from './bridge-paths.js';
import { bridgeLimits, CLEARANCE, FOOT, layerLift, MOUTH, RAMP, SPAN, STATION, STONE } from './bridge-format.js';
import { drawMouth } from './bridge-mouths.js';
import { suspension } from './bridge-suspension.js';
import { seinePier } from './bridge-seine.js';

const linear=Array.from({length:256},(_,v)=>Math.round(255*(v<11?v/3294.6:((v/255+.055)/1.055)**2.4)));
const asphalt=0x444342, concrete=0xb9b4a6, steel=0x566470, shade=0x414447;
const stripe=0xdad3bf, amber=0xffca76;

function batch(night) {
  const position=[],color=[],band=[],index=[],stations=[],spans=[],tiers=[[],[],[]],footprints=[],seams=[],docks=[],forks=[];
  let tower=null,stationScale=4;
  function vertex(p,side,y,c,along=0,edge=0,s=0) {
    const k=(c===amber?1:night?.115:1);
    position.push(p.x+p.nx*side+p.nz*along,y,p.z+p.nz*side-p.nx*along);
    // The worker already knows which face is asphalt. Keep the lane
    // coordinate independent of relief, vertex colour and world position.
    if(tower?.stone) {
      // The tower sides are aligned with the deck. Adding their local
      // offsets lets adjacent faces share matching courses at each corner.
      band.push(STONE+Math.round((side+along+32)*4),Math.round((y+12)*2));
    } else band.push(Math.round(edge*32),Math.round(stationScale*s));
    if(night && tower && c!==amber) {
      // Illuminate the portals above the traffic without flooding the
      // foundations. The two structures have different stone and steel.
      const h=Math.max(0,Math.min(1,(y-tower.deck+9)/20));
      const gain=.075+h*(tower.stone?.85:.69);
      const r=tower.stone?1:.50,g=tower.stone?.96:.88,b=tower.stone?.89:1.16;
      color.push(Math.round(linear[c>>16]*gain*r),Math.round(linear[(c>>8)&255]*gain*g),
        Math.round(linear[c&255]*gain*b));
    } else color.push(Math.round(linear[c>>16]*k),Math.round(linear[(c>>8)&255]*k),Math.round(linear[c&255]*k));
    return position.length/3-1;
  }
  function triangle(t,a,b,c) {
    tiers[t].push(a,b,c);
  }
  function quad(t,a,b,c,d) {
    tiers[t].push(a,b,c,a,c,d);
  }
  function box(t,p,l,r,bottom,top,depth,c,side) {
    const j=vertex(p,l,bottom,side,-depth);
    vertex(p,r,bottom,side,-depth);vertex(p,r,bottom,side,depth);vertex(p,l,bottom,side,depth);
    vertex(p,l,top,c,-depth);vertex(p,r,top,c,-depth);vertex(p,r,top,c,depth);vertex(p,l,top,c,depth);
    for(let i=0;i<4;i++) {
      const a=j+i,b=j+(i+1)%4;
      quad(t,a,b,b+4,a+4);
    }
    quad(t,j+4,j+5,j+6,j+7);
  }
  function station(p,t,rise) {
    stations.push(p.x,p.z,t,rise,position.length/3);
  }
  function add(r,limit,detail) {
    const base=position.length,first=stations.length/STATION;
    // Even a winding span longer than 8 km must not wrap a station.
    stationScale=Math.min(4,32000/(r.length+120));
    for(const part of tiers)part.length=0;
    if(r.suspension)suspension(r,api,detail);
    else deck(r,api,detail);
    if(position.length>limit*3) {
      position.length=color.length=base;
      band.length=2*(base/3);
      stations.length=first*STATION;
      return false;
    }
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for(let i=base;i<position.length;i+=3) {
      x0=Math.min(x0,position[i]);x1=Math.max(x1,position[i]);
      z0=Math.min(z0,position[i+2]);z1=Math.max(z1,position[i+2]);
    }
    const radius=Math.hypot(x1-x0,z1-z0)*.5;
    if(r.suspension) {
      const {a,b,blocks}=r.suspension;
      for(const p of [a,b,...blocks])footprints.push(p.x,p.z);
    }
    spans.push((x0+x1)*.5,(z0+z1)*.5,radius,r.suspension?3:r.wet?2:r.width>=5?1:0,index.length);
    for(const part of tiers) {
      for(const j of part)index.push(j);
      spans.push(index.length);
    }
    spans.push(first,stations.length/STATION,r.start.height??-1,r.end.height??-1);
    const tag=r.level*3+(r.kind==='walk'?0:r.kind==='road'?1:2);
    seams.push(r.start.seam&&!r.suspension?tag:0,r.end.seam&&!r.suspension?tag:0);
    if(!r.suspension) {
      if(r.start.fork)forks.push(seams.length-2,...r.start.fork);
      if(r.end.fork)forks.push(seams.length-1,...r.end.fork);
    }
    if(r.start.dock)attach(first,r.start.dock);
    if(r.end.dock)attach(stations.length/STATION-1,r.end.dock);
    return true;
  }
  function attach(j,p) {
    docks.push(j,p.lon,p.lat,p.east,p.south);
  }
  function finish() {
    if(!index.length)return null;
    return {position:new Float32Array(position),color:new Uint8Array(color),band:new Int16Array(band),index:new Uint16Array(index),
      spans:new Float32Array(spans),stations:new Float32Array(stations),footprints:new Float32Array(footprints),
      seams:new Uint8Array(seams),...(docks.length?{docks:new Float64Array(docks)}:{}),
      ...(forks.length?{forks:new Float32Array(forks)}:{})};
  }
  const api={vertex,triangle,quad,box,station,night,tower(v){tower=v;}};
  return {add,finish,get used(){return position.length/3;}};
}

// Preserve the survey line through bends. Bounded mitres keep a hairpin
// from sending a vertex across the street.
function bends(points,path,stops,tolerance) {
  // Short look-ahead keeps the work linear even for an oversampled way.
  // Compare at cumulative distances to protect reversals and small bends.
  for(let i=0;i<points.length-2;) {
    const a=points[i];
    let j=i+2;
    test:for(;j<points.length&&j-i<=16;j++) {
      const b=points[j],d=path[j]-path[i];
      for(let k=i+1;k<j;k++) {
        const t=(path[k]-path[i])/d;
        const x=points[k].x-a.x-t*(b.x-a.x),z=points[k].z-a.z-t*(b.z-a.z);
        if(x*x+z*z>tolerance*tolerance)break test;
      }
    }
    i=j-1;
    if(i<points.length-1)stops.push(path[i]);
  }
}

function sections(r,detail) {
  const {points,length}=r,stops=[0,length];
  const from=r.start.approach,to=r.end.approach;
  const lead=from?Math.hypot(points[0].x-from.x,points[0].z-from.z):0;
  const tail=to?Math.hypot(points.at(-1).x-to.x,points.at(-1).z-to.z):0;
  const total=length+lead+tail;
  const h=CLEARANCE*r.level;
  const lift=edge=>edge.seam?h:edge.mouth?.lift??CLEARANCE*(edge.joint||0);
  const lo=lift(r.start),hi=lift(r.end);
  // Layer is an ordering, not a surveyed height. Preserve a storey of
  // separation through short stacked crossings without creating spikes
  // on tiny stair fragments. Keep the actual grade at connected ends.
  const extra=layerLift(r.level,total);
  let piers=r.seine?.piers||r.piers;
  if(!detail && r.sparse && !r.wet && !r.seine && piers?.length>2) {
    // Under pressure, use fewer supports on land viaducts.
    // Retain the surveyed axis and never enlarge an already long gap.
    let last=0;
    piers=piers.filter((s,i)=>{
      if(i && (piers[i+1]??length)-last<=112)return false;
      last=s;
      return true;
    });
  }
  const arch=r.seine?[0,...r.seine.piers,length]:null;
  if(arch) {
    for(let i=1;i<arch.length;i++) {
      const a=arch[i-1],b=arch[i];
      const n=r.seine.steel?(detail===2?24:12):Math.min(10,Math.max(2,Math.round((b-a)/4)));
      for(let j=1;j<n;j++)stops.push(a+(b-a)*j/n);
      if(b<length)stops.push(b);
    }
  } else {
    const approach=Math.min(length*.31,46);
    // Reuse the existing approach sections to shade a tunnel lip.
    if(detail && !r.start.seam&&!r.start.joint)stops.push(r.start.mouth?Math.min(8,approach):approach);
    if(detail && !r.end.seam&&!r.end.joint)stops.push(length-(r.end.mouth?Math.min(8,approach):approach));
    if(piers)for(const s of piers)stops.push(s);
    if(!piers?.length && (!detail||total>16))stops.push(length/2);
  }
  const path=[0];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i];
    const s=path[i-1]+Math.hypot(b.x-a.x,b.z-a.z);
    path.push(s);
    if(detail && i<points.length-1) {
      const c=points[i+1],dx=b.x-a.x,dz=b.z-a.z,u=c.x-b.x,v=c.z-b.z;
      // PBFs sometimes sample a ruler-straight path every few metres.
      // Keep distance for support placement but no redundant cross sections.
      if(dx*u+dz*v<=0||Math.abs(dx*v-dz*u)>1e-6)stops.push(s);
    }
  }
  if(!detail)bends(points,path,stops,Math.min(.36,.065*r.width));
  stops.sort((a,b)=>a-b);
  const slices=[];
  if(lead)slices.push({...from,s:-lead,tip:true});
  let j=1;
  for(const s of stops) {
    const pier=piers?.includes(s);
    if(s>0 && s<length && (s===slices.at(-1).s||!pier&&(s-slices.at(-1).s<.8||length-s<.8)))continue;
    // A bend and a pier can land centimetres apart. Keep the support's
    // checked position rather than almost coincident sections.
    if(pier&&slices.at(-1).s>0&&s-slices.at(-1).s<.4&&!slices.at(-1).pier)slices.pop();
    while(j<path.length-1 && s>path[j])j++;
    const a=points[j-1],b=points[j],t=(s-path[j-1])/(path[j]-path[j-1]);
    const p={s,x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,pier};
    if(arch&&!r.seine.steel) {
      const i=arch.findIndex(d=>d>s);
      const u=i<0?1:(s-arch[i-1])/(arch[i]-arch[i-1]);
      p.depth=.88+3.3*(2*u-1)**2;
    }
    slices.push(p);
  }
  if(tail)slices.push({...to,s:length+tail,tip:true});
  for(let i=0;i<slices.length;i++) {
    const p=slices[i],a=slices[i-1]||p,b=slices[i+1]||p;
    const d=Math.hypot(p.x-a.x,p.z-a.z)||1,e=Math.hypot(b.x-p.x,b.z-p.z)||1;
    const dx=(p.x-a.x)/d,dz=(p.z-a.z)/d,ex=(b.x-p.x)/e,ez=(b.z-p.z)/e;
    const k=Math.max(.72,1+dx*ex+dz*ez);
    p.nx=-(dz+ez)/k;p.nz=(dx+ex)/k;
    const dock=!i?r.start.dock:i===slices.length-1?r.end.dock:null;
    if(dock) {
      p.nx=dock.nx;p.nz=dock.nz;p.half=dock.w;p.depth=5;
    }
    p.half??=r.width*(p.tip?.4:.5);
    if(i) {
      // Keep each cross section on the forward side of the previous
      // one, and vice versa. Their supporting lines intersect at signed
      // distances given by these two cross products. Only constrain the
      // inside of a tight bend, never displace its surveyed centre.
      const det=Math.abs(a.nx*p.nz-a.nz*p.nx);
      if(det>1e-6) {
        const x=p.x-a.x,z=p.z-a.z;
        a.half=Math.min(a.half,.97*(x*p.nz-z*p.nx)/det);
        p.half=Math.min(p.half,.97*(x*a.nz-z*a.nx)/det);
      }
    }
    const s=lead+p.s;
    p.t=s/total;
    const grade=lo+(hi-lo)*p.t;
    if(r.wet && !lo && !hi && total<180) {
      const crown=r.seine?.steel?Math.min(2.25,total*.022):Math.min(CLEARANCE,total*.044);
      p.rise=.24+(crown+extra)*4*p.t*(1-p.t);
    } else {
      const left=lo+s*RAMP+(r.start.mouth?0:Math.max(0,extra-lo))*Math.min(1,3*p.t);
      const right=hi+(total-s)*RAMP+(r.end.mouth?0:Math.max(0,extra-hi))*Math.min(1,3*(1-p.t));
      p.rise=.24+Math.max(grade,Math.min(h,left,right));
    }
  }
  return slices;
}

function deck(r,g,detail) {
  const {vertex,quad,box,station}=g;
  const stone=r.seine&&!r.seine.steel,metal=r.seine?.steel;
  const rail=r.kind==='rail',road=r.kind==='road';
  const bed=rail?0x6a6158:road?asphalt:0x99948a;
  const edge=metal?0x42566c:r.wet?0xb8b4a7:0x9d9d98;
  let prev=-1,bank=-1,nextLight=0;
  const rows=sections(r,detail);
  // A sparse span need not have a nearby station. Do not stretch
  // the shadow across the whole crossing or displace another span.
  const darkStart=r.start.mouth&&rows[1].s<=12;
  const darkEnd=r.end.mouth&&r.length-rows.at(-2).s<=12;
  for(const p of rows) {
    const w=p.half;
    const depth=p.depth??Math.max(.55,Math.min(2.8,.72+w*.15));
    const mouth=p.s===0&&r.start.mouth||p.s===r.length&&r.end.mouth;
    const covered=p.s===0&&darkStart||p.s===r.length&&darkEnd;
    const band=road?w+(covered?MOUTH/32:0):0;
    const j=vertex(p,-w,0,bed,0,-band,p.s);
    vertex(p,w,0,bed,0,band,p.s);
    vertex(p,-w,-depth,stone?0x9f9282:steel);vertex(p,w,-depth,stone?0x827665:shade);
    if(prev>=0) {
      quad(0,prev,prev+1,j+1,j);
      quad(0,prev,j,j+2,prev+2);
      quad(0,prev+1,prev+3,j+3,j+1);
      quad(1,prev+2,j+2,j+3,prev+3);
    }
    // Stop the steel parapets at the abutments. The paved intersection
    // behind them belongs to the quay, with no railing across the road.
    const linked=prev>=0 && (!metal||p.s>0&&!p.tip);
    if(detail && !(metal&&p.tip)) {
      for(const sign of [-1,1]) {
        const u=sign*w;
        const i=vertex(p,u,metal?.89:0,edge);
        vertex(p,u,1.1,metal?0x607b95:concrete);
        if(detail===2) {
          vertex(p,u-sign*Math.min(.18,w*.14),1.1,metal?0x8496a5:stripe);
          vertex(p,u,.12,edge);
          vertex(p,u-sign*Math.min(1.5,w*.18),.12,edge);
        }
        if(linked) {
          const a=prev+i-j;
          quad(1,a,i,i+1,a+1);
          if(detail===2) {
            quad(2,a+1,i+1,i+2,a+2);
            quad(2,a+3,i+3,i+4,a+4);
          }
        }
        if(metal) {
          // Open steel parapet, posts and the lower flange of the girder.
          const k=vertex(p,u,.08,edge,-.09);
          vertex(p,u,.08,edge,.09);vertex(p,u,1,edge,.09);vertex(p,u,1,edge,-.09);
          quad(1,k,k+1,k+2,k+3);
          vertex(p,u+sign*.06,-depth+.18,edge);
          vertex(p,u+sign*.06,-.24,0x59748b);
          if(linked)quad(1,prev+k-j+4,k+4,k+5,prev+k-j+5);
          if(detail===2) {
            vertex(p,u,.45,edge);
            vertex(p,u,.53,0x637b92);
            if(linked)quad(2,prev+k-j+6,k+6,k+7,prev+k-j+7);
          }
        }
      }
      if(detail===2 && (rail||road&&r.width>6.4)) {
        const track=Math.min(.72,w*.6),stroke=Math.min(.094,w*.18);
        for(const s of rail?[-track,track]:[0]) {
          const line=rail?concrete:covered?0x77746f:stripe;
          const i=vertex(p,s-stroke,.064,line);
          vertex(p,s+stroke,.064,line);
          if(linked)quad(2,prev+i-j,i,i+1,prev+i-j+1);
        }
      }
    } else if(!detail) {
      // The smallest mesh still has raised parapets. Reuse the edge
      // of the asphalt as their foot, omitting the kerb and top strip.
      vertex(p,-w,1.1,edge);vertex(p,w,1.1,edge);
      if(linked) {
        quad(1,prev,j,j+4,prev+4);
        quad(1,prev+1,j+1,j+5,prev+5);
      }
    }
    const landing=(p.s===0 && r.start.approach)||(p.s===r.length && r.end.approach);
    if(metal&&(p.tip||landing)) {
      // Retaining walls close the approach over the low-resolution bank.
      const side=vertex(p,-w,FOOT,shade);
      vertex(p,w,FOOT,shade);
      if(bank>=0) {
        quad(0,prev+2,bank,side,j+2);
        quad(0,prev+3,j+3,side+1,bank+1);
      }
      bank=side;
    } else bank=-1;
    if(landing) {
      const width=r.seine?w+.3:w*.93;
      box(0,p,-width,width,FOOT,-.38,1.18,concrete,stone?0x928573:0x817e78);
    }
    if(p.s===0&&r.start.mouth)drawMouth(g,p,w,-1,r.start.mouth,darkStart);
    if(p.s===r.length&&r.end.mouth)drawMouth(g,p,w,1,r.end.mouth,darkEnd);
    if(p.pier) {
      const portal=r.portals?.get(p.s);
      if(portal) {
        for(const u of [-portal,portal])box(0,p,u-.68,u+.68,FOOT,-depth,.8,concrete,0x706e66);
        box(0,p,-portal-.78,portal+.78,-depth-.7,-depth+.12,.95,concrete,0x918f86);
      } else if(stone) {
        if(detail)seinePier(r,p,g,detail);
        else box(0,p,-w-1.8,w+1.8,FOOT,-.35,1.78,0xc0b39e,0x897967);
      } else {
        const offset=r.offsets?.get(p.s)||0;
        const foot=offset?1.1:Math.max(.65,w*.37);
        box(0,p,offset-foot,offset+foot,FOOT,-depth,1.05,0x928f82,0x706e66);
        const cap=Math.max(w*.86,Math.abs(offset)+foot);
        if(detail)box(1,p,-cap,cap,-depth-.74,-depth,1.26,concrete,0x918f86);
      }
    }
    const lit=metal?!p.tip && p.s>=nextLight:road && (p.pier||r.length<90);
    if(g.night && detail && lit && !mouth) {
      nextLight=p.s+10;
      for(const s of [-1,1]) {
        const l=Math.min(metal?.26:.36,w*.3),u=s*(w-l*2/3);
        const i=vertex(p,u-l,1.16,amber,-.65);
        vertex(p,u-l,1.16,amber,.65);vertex(p,u+l,1.59,amber,.65);vertex(p,u+l,1.59,amber,-.65);
        quad(1,i,i+1,i+2,i+3);
      }
    }
    station(p,p.t,p.rise);
    prev=j;
  }
}

export function bridgeGeometry(bytes,job,coverage) {
  if(coverage)coverage.complete=false;
  const paths=bridgePaths(bytes,job);
  if(!paths.length)return null;
  const {vertices}=bridgeLimits(job.cityProfile,job.size===512);
  // Reserve basic structures for the remaining ways before spending
  // the budget on paint and curbs. Drop only complete spans.
  let reserve=0;
  for(const r of paths) {
    r.priority=r.suspension?4:r.start.height!=null||r.end.height!=null?3:r.seine?2:r.wet?1:0;
    r.cost=(r.points.length+(r.piers?.length?0:1))*6+(r.piers?.length||0)*14;
    if(r.portals)r.cost+=16*r.portals.size;
    if(r.start.mouth)r.cost+=job.night?30:22;
    if(r.end.mouth)r.cost+=job.night?30:22;
    if(r.start.approach)r.cost+=14;
    if(r.end.approach)r.cost+=14;
    // Keep the water crossings first. Within a class, prefer coverage
    // per vertex, with two detailed road sections of fixed overhead so
    // tiny fragments do not push out every substantial land viaduct.
    r.score=r.width*r.length/(r.cost+32);
    reserve+=r.cost;
  }
  paths.sort((a,b)=>b.priority-a.priority||b.score-a.score);
  const g=batch(job.night);
  for(const r of paths) {
    const remaining=vertices-g.used;
    if(remaining<8)break;
    reserve-=r.cost;
    const extra=remaining-reserve;
    r.sparse=extra<r.cost;
    let detail=r.suspension?(vertices>=12000?2:vertices>=5000?1:0):extra>=r.cost*2?2:extra>=r.cost*1.3?1:0;
    if(extra<=0)detail=0;
    while(detail && !g.add(r,vertices-reserve,detail))detail--;
    if(!detail)g.add(r,vertices,0);
  }
  const plan=g.finish();
  if(coverage&&plan)coverage.complete=plan.spans.length===paths.length*SPAN;
  return plan;
}
