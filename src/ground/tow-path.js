import { atStand } from './stands.js';
import { airfieldPlans } from '../../data/world/airfield-plans.js';
const D = Math.PI / 180;
const wrap = a => a - 360 * Math.round(a / 360);
const clamp = (a,b,c) => Math.max(b,Math.min(a,c));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

// The World gate, the native scene and the HUD must use the same projection.
// Keep the full centre lines for outbound taxi. towOptions clips its own search.
export function taxiNetwork(icao,project) {
  const plan = Object.hasOwn(airfieldPlans,icao) && airfieldPlans[icao];
  if (!plan || !project) return [];
  const result = [];
  for (const line of plan.taxi) {
    const path = [];
    for (let j=0;j<line.length;j+=2) {
      const lon = (plan.tile[0]+line[j]/4096)*360/16384-180;
      const lat = Math.atan(Math.sinh(Math.PI*(1-(plan.tile[1]+line[j+1]/4096)/8192)))/D;
      const [x,n] = project(lon,lat);
      path.push({x,z:-n});
    }
    if (path.length>1) result.push(path);
  }
  return result;
}

function separation(p,a,b) {
  const x=b.x-a.x, z=b.z-a.z;
  const t=clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1),0,1);
  return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z);
}

export function wheelbase(spec) {
  const mains=spec.contacts.filter(c=>c.kind==='main');
  return mains.reduce((v,c)=>v+c.position.z,0)/mains.length-spec.contacts.find(c=>c.kind==='nose').position.z;
}

// s is arc length along the centre of the main bogies. The same circular
// integral is used by the two flight models. Positive curvature increases heading.
export function advance(axle, length, k) {
  const yaw=k*length;
  const mid=axle.h*D+yaw*.5, d=yaw ? 2*Math.sin(yaw*.5)/k : length;
  return { x:axle.x-d*Math.sin(mid),z:axle.z+d*Math.cos(mid),h:axle.h+yaw/D };
}

// A short linear steering ramp at either end keeps the tug from snapping
// sideways. Integrating each interval at its midpoint preserves the exit angle.
function bend(delta,radius) {
  const length=Math.abs(delta)*D*radius;
  const ease=Math.min(9,length*.45), sections=Math.max(2,Math.ceil((length+ease)/1.5));
  const span=(length+ease)/sections;
  const weights=Array.from({length:sections},(_,i)=>Math.min(1,(Math.min(i,sections-1-i)+.5)*span/ease));
  const gain=delta*D/(span*weights.reduce((a,b)=>a+b,0));
  return weights.map(w=>({length:span,k:w*gain}));
}

function trace(start,base,parts,kind) {
  const points=[];
  let axle={...atStand(start,-base),h:start.h}, metres=0;
  const sample=()=>points.push({...atStand(axle,base),h:axle.h,nose:start.nose,s:metres,axle});
  sample();
  for (const part of parts) {
    const steps=Math.ceil(part.length/1.55);
    for(let i=0;i<steps;i++){
      axle=advance(axle,part.length/steps,part.k);
      metres+=part.length/steps;
      sample();
    }
    part.end=metres;
  }
  return {points,parts,length:metres,base,kind,exit:points.at(-1)};
}

export const straightTow=(p,base,metres)=>trace(p,base,[{length:metres,k:0}],'apron');

// At the head of a short exit the chart can finish facing the stand.
// Fit the two opposite changes of heading in main-axle space. Uniform
// scaling then gives the exact reach without moving the chart endpoint.
function fitEntry(stop,base,tip,headingDeg) {
  const a=atStand(stop,-base),b=atStand({...tip,h:headingDeg},-base);
  const deltaDeg=wrap(headingDeg-stop.h);
  const bearingDeg=wrap(Math.atan2(a.x-b.x,b.z-a.z)/D-stop.h);
  if(Math.abs(deltaDeg)>23 || Math.abs(bearingDeg)>20)return;
  const steps=36, smooth=t=>t*t*(3-2*t);
  function integrate(midDeg,parts) {
    const yawDeg=t=>t<.5 ? midDeg*smooth(2*t) : midDeg+(deltaDeg-midDeg)*smooth(2*t-1);
    let p={x:0,z:0,h:0};
    for(let i=1;i<=steps;i++){
      const k=steps*(yawDeg(i/steps)-yawDeg((i-1)/steps))*D;
      p=advance(p,1/steps,k);
      if(parts)parts.push({length:1/steps,k});
    }
    return p;
  }
  // Within this cone the displacement angle increases monotonically.
  let loDeg=-38,hiDeg=38;
  for(let n=0;n<16;n++){
    const midDeg=(loDeg+hiDeg)/2,p=integrate(midDeg);
    if(Math.atan2(-p.x,p.z)/D<bearingDeg) loDeg=midDeg; else hiDeg=midDeg;
  }
  const parts=[],p=integrate((loDeg+hiDeg)/2,parts);
  const scale=distance(a,b)/Math.hypot(p.x,p.z);
  for(const part of parts) {
    part.k/=scale;
    part.length*=scale;
    if(Math.abs(part.k)>1/Math.max(19,base*.96))return;
  }
  const candidate=trace(stop,base,parts,'aligned');
  if(distance(tip,candidate.exit)<.01)return candidate;
}

// Existing parked-aircraft and equipment checks use the same swept line
// for the surveyed entry and for the outward apron reversal.
function openSweep(apt,spec,path) {
  if(!apt.gate.openTaxi)return true;
  const sweep=Object.assign(path.points.slice(),{apronExit:true});
  return apt.gate.openTaxi([sweep],spec.span,apt.airport).includes(sweep);
}

// Use an open end of one surveyed line, never a branch,
// an inferred connector or a gap in the chart. The caller additionally
// sweeps the wheels and the whole aircraft before accepting the path.
export function alignedEntries(stop,spec,paths,apt) {
  const gate=apt?.gate;
  if(!gate?.mapped || apt.provisional)return [];
  const survey=!gate.paved && apt.surveyedLanes?.(paths);
  if(!gate.paved && !survey)return [];
  const options=[],base=wheelbase(spec);
  for(const line of paths) {
    if(line.apronExit || line.length<2)continue;
    for(const first of [true,false]){
      const tip=first?line[0]:line.at(-1),d=distance(stop,tip);
      if(d<55 || d>130)continue;
      // A line clipped by parked traffic has no surveyed endpoint here.
      if(survey && !survey.includes(line))continue;
      // Average over the last few surveyed vertices. A 4 m segment
      // alone can point well away from the axis of the incoming wheels.
      let previous;
      for(let i=1;i<line.length;i++){
        const p=first?line[i]:line.at(-1-i);
        if(distance(tip,p)>12){previous=p;break;}
      }
      if(!previous)continue;
      const headingDeg=Math.atan2(tip.x-previous.x,previous.z-tip.z)/D;
      if(Math.abs(wrap(headingDeg-stop.h))>23)continue;
      if(paths.some(other=>other!==line && other.some((p,i)=>i && separation(tip,other[i-1],p)<3)))continue;
      if(line.some((p,i)=>i && i!==(first?1:line.length-1) && separation(tip,line[i-1],p)<1.2))continue;
      const entry=fitEntry(stop,base,tip,headingDeg);
      if(!entry)continue;
      if(!openSweep(apt,spec,entry))continue;
      if(survey)entry.survey=paths;
      options.push(entry);
    }
  }
  return options;
}

// When no transverse lane reaches the runway, a push to the surveyed
// tip leaves the nose pointing back into the stand. Two opposite bends
// allow the tug to turn the aircraft while backing continuously. The
// intervening and final straights solve the main-axle displacement.
export function* alignedTows(stop,spec,paths,apt,usable) {
  const base=wheelbase(spec),first=Math.max(11,spec.length*.22);
  for(const entry of alignedEntries(stop,spec,paths,apt)){
    if(!usable(entry))continue;
    const tip=entry.exit,offsetDeg=wrap(tip.h-stop.h);
    for(const radius of new Set([Math.max(19,base*.96),Math.max(19,base*.86)]))for(const side of [1,-1]){
      const a=bend(-60*side,radius),b=bend(240*side+offsetDeg,radius);
      const end={...tip,h:tip.h+180},target=atStand(end,-base);
      const start={...atStand(stop,-base-first),h:stop.h};
      const mid=a.reduce((p,s)=>advance(p,s.length,s.k),start);
      const aim=b.reduce((p,s)=>advance(p,s.length,s.k),mid);
      const x=target.x-aim.x,z=target.z-aim.z;
      const t=mid.h*D,u=aim.h*D,det=Math.sin(u-t);
      // Leave at least 9 m straight for uncoupling. On shorter jets
      // lengthen the initial push instead of increasing steering lock.
      const gain=Math.sin(t-stop.h*D)/det;
      const final=-(x*Math.cos(t)+z*Math.sin(t))/det;
      const extra=Math.max(0,(9-final)/gain);
      const middle=(x*Math.cos(u)+z*Math.sin(u)+extra*Math.sin(stop.h*D-u))/det;
      const last=final+extra*gain;
      if(middle<0 || middle>100 || last>130 || first+extra>140)continue;
      const path=trace(stop,base,[{length:first+extra,k:0},...a,{length:middle,k:0},...b,{length:last,k:0}],'apronTurn');
      if(distance(path.exit,tip)>.01)continue;
      // Opposite sweeps finish on the same heading. Clearance must
      // remain tied to the side and radius shown by the preview.
      path.signedTurnRadius=side*radius;
      if(!openSweep(apt,spec,path))continue;
      let i=0;
      for(const p of path.points){
        while(i<path.parts.length-1 && path.parts[i].end<p.s)i++;
        p.tugHeadingDeg=p.h-Math.atan(path.parts[i].k*base)/D;
      }
      if(entry.survey)path.survey=paths;
      yield path;
    }
  }
}

// A short straight centreline is often the closed end of a gate alley.
// Follow joined sections in the direction the aircraft can actually taxi.
// A nearby parallel lane or a crossing with no shared vertex is not a join.
function forwardRun(end, legs) {
  const dx=Math.sin(end.h*D), dz=-Math.cos(end.h*D);
  const limit=260, stack=[], visited=new Set();
  let best=0;
  for(const l of legs) {
    if(separation(end,l.a,l.b)>2.7) continue;
    for(const b of [l.a,l.b]) {
      const length=distance(end,b);
      if(length>0 && ((b.x-end.x)*dx+(b.z-end.z)*dz)>.94*length)
        stack.push({p:b,u:dx,v:dz,d:length});
    }
  }
  // Bounded even for dense terminal maps with circular taxiways.
  for(let i=0; stack.length && i<128; i++) {
    const {p,u,v,d}=stack.pop();
    if(d>=limit)return limit;
    best=Math.max(best,d);
    if(visited.has(p))continue;
    visited.add(p);
    for(const {a,b} of legs) {
      const q=distance(a,p)<1.6 ? b : distance(b,p)<1.6 ? a : null;
      if(!q || visited.has(q))continue;
      const len=distance(p,q);
      if(len<1)continue;
      const x=(q.x-p.x)/len,z=(q.z-p.z)/len;
      if(x*u+z*v>.42 && x*dx+z*dz>-.1)stack.push({p:q,u:x,v:z,d:d+len});
    }
  }
  return best;
}

// Prefer an early turn-off over following the lane around a terminal
// loop. The branch must leave the centreline in the forward direction.
function turnOff(end,legs) {
  const dx=Math.sin(end.h*D),dz=-Math.cos(end.h*D);
  let best=Infinity;
  for(const {a,b,len} of legs){
    const along=(b.x-a.x)*dx+(b.z-a.z)*dz;
    if(Math.abs(along)<.25*len || Math.abs(along)>.98*len)continue;
    const p=along>0?a:b;
    const ahead=(p.x-end.x)*dx+(p.z-end.z)*dz;
    if(ahead>=10 && ahead<best && Math.abs((p.x-end.x)*dz-(p.z-end.z)*dx)<2.75)
      best=ahead;
  }
  return best;
}

// Solve the length of the first straight section from the lateral residual
// at the end of the bend. The nose and mains then share the same taxi axis.
// Test both directions and reject a short spur that only looks aligned at one end.
export function towOptions(start,spec,paths,target,{inbound=false}={}) {
  const base=wheelbase(spec), axle={...atStand(start,-base),h:start.h};
  const options=[], seen=new Set(), legs=[], nearby=[];
  for (const path of paths) for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],len=distance(a,b);
    if (len<=1)continue;
    const dist=separation(axle,a,b);
    if(dist<420) nearby.push({a,b,len});
    if(dist<195) legs.push({a,b,len,link:path.apronExit});
  }
  const err = p => legs.reduce((best,l)=>Math.min(best,separation(p,l.a,l.b)),Infinity);
  for(const {a,b,len,link} of legs) {
    const u=(b.x-a.x)/len,v=(b.z-a.z)/len;
    const cross=p=>(p.x-a.x)*v-(p.z-a.z)*u;
    const change=-Math.sin(start.h*D)*v-Math.cos(start.h*D)*u;
    if (Math.abs(change)<.64) continue;
    const intercept=-cross(axle)/change;
    if (intercept<base+9 || intercept>168) continue;
    const at=atStand(axle,-intercept);
    if(separation(at,a,b)>20) continue;
    for (const sign of [1,-1]) {
      // The link starts at the surveyed taxiway and ends on the apron.
      // A reversed tow enters from that taxiway, a push faces back out.
      if(link && sign!==(inbound ? 1 : -1))continue;
      const delta=wrap(Math.atan2(sign*u,-sign*v)/D-start.h);
      if(Math.abs(delta)>122) continue;
      // A wide arc can cut the inside edge with the mains while a tight one
      // puts the nose outside the lead-in. Try the intermediate arc too,
      // retaining the same swept-body and all-wheel pavement checks.
      for(const radius of [Math.max(23,base*1.12), Math.max(19,base*.96), Math.max(19,base*.86), Math.max(19,base*.78)]) {
        const turn=bend(delta,radius);
        const aim=turn.reduce((p,s)=>advance(p,s.length,s.k),axle);
        const first=-cross(aim)/change;
        if(first<Math.max(11,spec.length*.22) || first>140) continue;
        const key=[Math.round(delta),Math.round(first*2),Math.round(radius)].join(',');
        if(seen.has(key)) continue;
        seen.add(key);
        const path=trace(start,base,[{length:first,k:0},...turn,{length:Math.max(9,base*.45),k:0}],link?'link':'taxi');
        const end=path.exit;
        const error=Math.max(err(end),err(end.axle),err(atStand(end,-base*.5)),err(atStand(end,8)));
        if(error>2.6) continue;
        // Prefer the connected exit over the end of a spur. Use only a
        // departure threshold at this field, never the flight destination.
        path.run=link ? 260 : forwardRun(end,nearby);
        path.turnOff=turnOff(end,nearby);
        const toward=target ? (distance(end,target)-distance(atStand(end,60),target))/60 : 0;
        path.score=intercept + error*20 + .28*Math.abs(delta) + (radius<base?12:0)
          + (radius<base*.85?7:0) + .6*Math.max(0,245-path.run) - toward*(target?.assigned?23:8)
          - (path.turnOff<115 && path.run>=200 ? 51 : 0);
        path.offset=error;
        options.push(path);
      }
    }
  }
  return options.sort((a,b)=>Math.round(a.score*100)-Math.round(b.score*100) ||
    Math.round(wrap(a.exit.h-start.h)*1000)-Math.round(wrap(b.exit.h-start.h)*1000) ||
    a.length-b.length);
}

// Some airports map the taxiway as far as the apron, omitting all internal
// taxilanes. Extend one open end over existing concrete only. Never paint
// another strip over a surveyed exit, a runway or unclassified ground.
export function apronLink(gate,paths,available) {
  if(!gate?.mapped || !paths.length) return null;
  const centre={x:gate.x,z:gate.z,h:gate.headingDeg};
  const mid=atStand(centre,-68);
  const ends=[];
  for(const path of paths) {
    for(let i=1;i<path.length;i++) if(separation(mid,path[i-1],path[i])<55)return null;
    if(path.length>1)ends.push(path[0],path.at(-1));
  }
  const c=Math.cos(gate.heading),s=Math.sin(gate.heading);
  for(const a of ends.sort((a,b)=>distance(a,mid)-distance(b,mid))) {
    const dx=a.x-gate.x,dz=a.z-gate.z;
    const side=c*dx+s*dz, back=c*dz-s*dx;
    if(Math.abs(side)<45 || Math.abs(side)>165 || back<56 || back>165)continue;
    if(ends.some(p=>p!==a && distance(p,a)<1))continue;
    for(const depth of [91,98,85,107]) {
      const slope=(back-depth)/side;
      if(Math.abs(slope)>.52)continue;
      const reach=-Math.sign(side)*69;
      const b=atStand(centre,-depth-reach*slope,reach);
      const h=Math.atan2(a.x-b.x,b.z-a.z)/D;
      const length=distance(a,b);
      let clean=true;
      for(let d=0;d<length&&clean;d+=3) {
        for(const r of [0,-8,8]) {
          if(d<13)continue; // joins the end cap of the 26 m taxi pavement
          if(!available(atStand({...a,h},-d,r))){clean=false;break;}
        }
      }
      if(clean) {
        const link=[a,b];
        link.apronExit=true;
        return link;
      }
    }
  }
  return null;
}
