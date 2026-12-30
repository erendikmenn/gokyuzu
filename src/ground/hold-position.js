// Read the existing airport paint after selecting a candidate lane.
// airports_build.py:_hold_marking draws two 30 cm solid bars with centres
// 60 cm apart (runway) or 150 cm apart (ILS ladder). Intersect the yellow
// triangles on both sides of the centre line to reject edges and text.
function joinPaint(spans) {
  spans.sort((a,b)=>a.lo-b.lo);
  const stripes=[];
  for(const span of spans) {
    const last=stripes.at(-1);
    if(last && span.lo<last.hi+.015)last.hi=Math.max(last.hi,span.hi);
    else stripes.push(span);
  }
  return stripes;
}

function bars(spans) {
  const stripes=joinPaint(spans),hits=[];
  for(let i=1;i<stripes.length;i++) {
    const a=stripes[i-1],b=stripes[i];
    if(Math.abs(a.hi-a.lo-.3)>.045 || Math.abs(b.hi-b.lo-.3)>.045)continue;
    const gap=b.lo-a.lo;
    if(Math.abs(gap-.6)<.055 || Math.abs(gap-1.5)<.08)hits.push({at:a.lo,gap});
  }
  return hits;
}

// Intersect a line across the pavement with the yellow paint. The
// slope follows a slightly oblique marking, not necessarily the lane.
function across(triangles,centre,slope) {
  const spans=[];
  for(const tri of triangles){
    let lo=Infinity,hi=-Infinity;
    for(let i=0;i<3;i++){
      const a=tri[i],b=tri[(i+1)%3];
      const d=a.along-centre-a.side*slope, e=b.along-centre-b.side*slope;
      if((d>0)===(e>0))continue;
      const side=a.side+(b.side-a.side)*d/(d-e);
      lo=Math.min(lo,side);hi=Math.max(hi,side);
    }
    if(hi>lo)spans.push({lo,hi});
  }
  return joinPaint(spans);
}

// Clipping the paint to pavement can leave a large gap to a sign. Check
// which way this lane's actual runway marking faces: from the runway the
// two rows of 90 cm dashes come before the two solid stripes. A ray on a
// dash can put the apparent start half a stripe pitch early on each side.
function reversePattern(triangles,at,slope) {
  const cuts=new Map();
  function line(step){
    if(!cuts.has(step))cuts.set(step,across(triangles,at+.15+step*.3,slope));
    return cuts.get(step);
  }
  const solid=i=>line(i).some(s=>s.lo<=-6 && s.hi>=6);
  const dashed=i=>line(i).filter(s=>s.lo>=-9 && s.hi<=9 && Math.abs(s.hi-s.lo-.9)<.1).length>=5;
  for(let i=0;i<=4;i++) {
    if(solid(i) && solid(i+2) && dashed(i-2) && dashed(i-4))return true;
  }
  return false;
}

// A sign beside the next taxiway may have exactly the same heading
// and longitudinal position. Never discard our mark on that evidence alone.
function facingAway(signs,triangles,hit) {
  const {x,z,dx,dz,at,slope,gap}=hit;
  for(const sign of signs) {
    if(sign.s!=='mand')continue;
    const u=sign.x-x,v=sign.z-z;
    if(Math.abs(u)>50 || Math.abs(v)>50)continue;
    const angle=sign.h*Math.PI/180,fx=-Math.sin(angle),fz=Math.cos(angle);
    const side=u*fz-v*fx,cos=dx*fx+dz*fz;
    if(!(side>0 && side<50 && Math.abs(u*fx+v*fz)<1.6 && cos<-.5))continue;
    // The sign is 6 m beyond the surveyed half-width. Allow 2 m for
    // edge clipping and rounding. Require both stripes to reach it.
    const lateral=u*dz-v*dx;
    const reaches=centre=>across(triangles,centre,slope).some(({lo,hi})=>
      lo<=0 && hi>=0 && lo<=lateral+8 && hi>=lateral-8);
    if(Math.abs(u*dx+v*dz-lateral*slope)<=1.7 && reaches(at+.15) && reaches(at+gap+.15))return true;
    if(gap<1 && reversePattern(triangles,at,(dx*fz-dz*fx)/cos))return true;
  }
  return false;
}

function paintedBar(paint,points,hold) {
  const {geometry,origin,position}=paint;
  const pos=geometry?.attributes?.position?.array,color=geometry?.attributes?.color?.array;
  const ix=geometry?.index?.array;
  if(!pos || !color || !ix)return;
  const k=points.findIndex(p=>p.s>=hold);
  if(k<1)return;
  // Work in metres in the native airport grid, even on intercontinental
  // routes where the axes can be rotated relative to the aircraft.
  const a=points[k-1],b=points[k],start=position(a),end=position(b);
  const length=Math.hypot(end.x-start.x,end.z-start.z);
  if(!(length>0))return;
  const dx=(end.x-start.x)/length,dz=(end.z-start.z)/length;
  const scale=length/(b.s-a.s),s=(hold-a.s)*scale;
  const x=start.x+dx*s-origin[0],z=start.z+dz*s-origin[1];
  // Follow the selected straight in either direction. A branch does
  // not end it, but distant markings behind a junction may belong to a
  // previous crossing. Use the same local nose window across the split.
  const near=22;
  function extent(i,dir,limit) {
    let d=(points[i].s-hold)*dir*scale;
    while(d<limit && points[i+dir]) {
      if(points[i].junction){
        if(d>=near)break;
        limit=near;
      }
      const p=points[i],q=points[i+dir];
      const dot=(q.x-p.x)*(b.x-a.x)+(q.z-p.z)*(b.z-a.z);
      if(dir*dot<.996*Math.abs(q.s-p.s)*(b.s-a.s))break;
      i+=dir;
      d=(q.s-hold)*dir*scale;
    }
    return dir*Math.min(d,limit);
  }
  const min=extent(k-1,-1,120),max=extent(k,1,near);
  const rays=[-7,-3.6,3.6,7].map(side=>({side,spans:[]}));
  const signed=paint.signs?.length ? [] : null;
  for(let i=0;i<ix.length;i+=3){
    const j=ix[i]*3;
    if(color[j]<.8 || color[j+1]<.4 || color[j+2]>.1)continue;
    const vx=pos[j]-x,vz=pos[j+2]-z;
    if(Math.abs(vx)>165 || Math.abs(vz)>165 || Math.abs(vx*dz-vz*dx)>45)continue;
    const vertices=[];
    for(let n=i;n<i+3;n++){
      const v=ix[n]*3,ex=pos[v]-x,ez=pos[v+2]-z;
      vertices.push({along:ex*dx+ez*dz,side:ex*dz-ez*dx});
    }
    if(signed)signed.push(vertices);
    for(const {side,spans} of rays) {
      let lo=Infinity,hi=-Infinity;
      for(let n=0;n<3;n++){
        const p=vertices[n],q=vertices[(n+1)%3];
        if((p.side>side)===(q.side>side))continue;
        const t=p.along+(q.along-p.along)*(side-p.side)/(q.side-p.side);
        lo=Math.min(lo,t);hi=Math.max(hi,t);
      }
      if(hi>lo && hi>=min-2 && lo<=max+2)spans.push({lo,hi});
    }
  }
  // A ray may hit a rung. A symmetric pair still identifies the first
  // leading edge at the centre line even if the bar is slightly oblique.
  let nearest=Infinity;
  for(let i=0;i<2;i++){
    const left=bars(rays[i].spans),right=bars(rays[3-i].spans);
    for(const p of left)for(const q of right) {
      if(Math.abs(p.gap-q.gap)>.08 || Math.abs(p.at-q.at)>2.5)continue;
      const at=(p.at+q.at)*.5;
      if(at<min || at>max || at>=nearest)continue;
      const slope=(p.at-q.at)/(rays[i].side-rays[3-i].side);
      if(signed && facingAway(paint.signs,signed,{x:x+at*dx,z:z+at*dz,dx,dz,at,slope,gap:p.gap}))continue;
      nearest=at;
    }
  }
  if(Number.isFinite(nearest))return hold+nearest/scale;
}

function airportPaint(apt) {
  return apt.gate?.regionalPaint || {
    geometry:apt.ground?.getObjectByName?.('apt-marks')?.geometry,
    origin:apt.meta?.origin,signs:apt.meta?.signs,position:p=>p,
  };
}

// A geometric hold already includes the nose overhang. Earlier paint
// can only move that hold back, never forward. Keep every separate
// Tower leg and never reduce the clearance needed to vacate a strip.
export function crossingHolds(lane,apt,spec) {
  if(!lane?.legs || !apt)return lane;
  const paint=airportPaint(apt);
  if(!paint.geometry)return lane;
  const front=spec.contacts.find(c=>c.kind==='nose');
  const overhang=Math.max(0,spec.length/2+front.position.z);
  const legs=[];
  for(const leg of lane.legs) {
    const mark=leg.short && paintedBar(paint,lane.points,leg.goal);
    if(mark==null || mark>=leg.goal+overhang+3){legs.push(leg);continue;}
    if(leg.phase!=='inbound' && leg.phase!=='route')return null;
    const goal=mark-overhang-10,prev=legs.at(-1);
    if(goal<5 || (prev && goal<prev.goal))return null;
    // As in taxiLegs, wait on the previous clearance if a separate
    // Ground roll would be shorter than 20 m. Do not skip the crossing.
    if(prev && goal-prev.goal<20)legs[legs.length-1]={...prev,short:leg.short,mark};
    else legs.push({...leg,goal,mark});
  }
  return {...lane,legs};
}

export function holdPosition(lane,apt,spec) {
  const paint=airportPaint(apt);
  const mark=paintedBar(paint,lane.points,lane.hold);
  // The controller tracks the nose wheel. Leave the entire radome and
  // a visible gap before the paint. Never erode the protected distance.
  const nose=spec.contacts.find(c=>c.kind==='nose');
  const overhang=Math.max(0,spec.length/2+nose.position.z);
  const hold=(mark===undefined ? lane.hold : Math.min(lane.hold,mark-10))-overhang;
  return {...lane,mark,hold};
}

// After a crossing the nose must travel far enough for the tail to clear
// the previous strip. Two close parallel runways can leave less than one
// taxi leg between that point and the hold for line-up (LAX north pair).
export function departureHold(route,apt,spec) {
  const lane=crossingHolds(holdPosition(route,apt,spec),apt,spec);
  if (!(lane?.hold>=5)) return null;
  if (!lane.legs) return lane;
  const crossing=lane.legs.at(-2), last=lane.legs.at(-1);
  const gap=lane.hold-crossing.goal;
  if (gap>=20) {
    lane.legs=[...lane.legs.slice(0,-1),{...last,goal:lane.hold}];
    return lane;
  }
  // The driver brakes up to 1.1 m early. Preserve the full exit allowance
  // even before that stop, and never move a surveyed stop bar.
  if (!(gap>=2) || crossing.phase!=='cross' || last.phase!=='route' ||
      !lane.end?.ident || !crossing.strip?.ident || lane.mark!=null) return null;
  lane.legs=[...lane.legs.slice(0,-2),{...crossing,goal:lane.hold,short:lane.end}];
  return lane;
}
