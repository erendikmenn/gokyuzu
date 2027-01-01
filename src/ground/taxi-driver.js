import { atStand } from './stands.js';
import { across, along, occupies } from './taxi-graph.js';
import { wheelbase } from './tow-path.js';
import { EASE } from './guidance.js';
import { $t } from '../i18n/index.js';

const D=Math.PI/180;
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const wrap=a=>a-2*Math.PI*Math.round(a/(2*Math.PI));
const idle={pitch:0,roll:0,yaw:0,throttle:0,brake:0};
// Coast through a small overspeed. The pedals come in at the upper margin
// and stay until the jet is a little slow: a light one keeps gaining speed at
// idle, and short dabs of brake in between would never end.
const OVER=.4, RELEASE=.2;

export function sampleLane(points,s,from=1) {
  return readLane(points,s,from,{x:0,z:0});
}
function readLane(points,s,from,out) {
  let i=from;
  while(i<points.length-1 && s>points[i].s)i++;
  const a=points[i-1],b=points[i],t=clamp((s-a.s)/(b.s-a.s),0,1);
  out.x=a.x+(b.x-a.x)*t;
  out.z=a.z+(b.z-a.z)*t;
  return out;
}

// Track the steerable wheel along the mapped line. The fuselage turns more
// slowly; forcing its heading to match each segment cuts inside every bend.
// No position resets or towing commands. Flight physics owns the entire roll.
export function taxiDriver(f,route,world,current=()=>true) {
  const {points,hold,length}=route;
  const steeringEnd=route.alignedEnd??route.apron;
  let index=1,travel=0,previous=0,cruise=.1,rolled=0,pedal=0,braking=false,yaw=0,stalled=0;
  let goal=hold,stop='',blocked=false,safety=0;
  // Samples stay private to this driver. The obstacle check needs its
  // uncorrected point while the steering calculation works on the aim.
  const aimPoint={x:0,z:0},probe={x:0,z:0},before={x:0,z:0},after={x:0,z:0},middle={x:0,z:0};
  const at=(s,out)=>readLane(points,s,index,out);
  const base=wheelbase(f.spec),wide=base>22;
  const wheels=f.spec.contacts.filter(c=>c.kind==='nose' || c.kind==='main');
  // On a measured bend through the threshold buffer, finish the turn
  // inside the strip before the inside rear tyres reach the threshold.
  // Apply only during the specific crossing cleared by Tower.
  function steerPoint(s,leg) {
    const p=at(s,aimPoint);
    if(!leg?.corner)return normalPoint(s,p);
    const {corner,strip:r}=leg;
    const y=corner.side*across(r,p),w=r.width/2;
    const blend=clamp((3.3*w-y)/w,0,1)*clamp((y+1.6*w)/(1.1*w),0,1);
    if(!blend)return normalPoint(s,p);
    const a=readLane(points,s-10,Math.max(1,index-2),before),b=at(s+10,after);
    const x=b.x-a.x,z=b.z-a.z;
    const sign=Math.sign(z*r.dx-x*r.dz)*corner.axis;
    // Stay below the 9 m tracking limit. Narrow jets still need room
    // to clear the inner wheel when the taxiway ends at the threshold.
    const d=sign*clamp(base/3,5,8.65)/(Math.hypot(x,z)||1);
    const tx=p.x+z*d,tz=p.z-x*d;
    normalPoint(s,p);
    p.x+=(tx-p.x)*blend;
    p.z+=(tz-p.z)*blend;
    return p;
  }
  // On a long wheelbase the inner bogie cuts across the shoulder even
  // when the nose precisely follows the paint. Look two wheelbases each
  // way and steer the nose outwards. The final swept lead-in already
  // describes the nose wheel, so fade the correction before joining it.
  function normalPoint(s,p) {
    if(!wide || (route.inbound && s>=steeringEnd))return p;
    const begin=Math.max(0,s-2.5*base),end=Math.min(route.inbound?steeringEnd:length,s+2*base);
    let i=index;
    while(i>1 && points[i-1].s>begin)i--;
    const a=readLane(points,Math.max(0,s-2*base),i,before),b=at(end,after);
    const x=p.x-a.x,z=p.z-a.z,u=b.x-p.x,v=b.z-p.z;
    const norm=Math.hypot(x,z)*Math.hypot(u,v);
    if(!norm)return p;
    const turn=(x*v-z*u)/norm,cos=(x*u+z*v)/norm;
    // In an S-turn the second bend is already in the look-ahead while
    // the rear bogies are still completing the first. Retain that turn
    // over half a wheelbase only when the forward arc reverses.
    const mid=at((s+end)/2,middle);
    // Signed midpoint displacement as a fraction of the forward chord.
    // Blend from zero at an inflection to full correction at five per cent.
    const reverse=-Math.sign(turn)*((mid.x-p.x)*v-(mid.z-p.z)*u)/(u*u+v*v||1);
    let steer=turn;
    if(reverse>0){
      const back=readLane(points,begin,i,middle),lx=p.x-back.x,lz=p.z-back.z;
      const trailing=(lx*v-lz*u)/(Math.hypot(lx,lz)*Math.hypot(u,v)||1);
      if(turn*(trailing-turn)>0)steer+=Math.min(1,reverse/.05)*(trailing-turn);
    }
    // Metres on the mapped taxiway. Reserve the wider offsets for
    // tight bends, returning to the centre on straights and the runway.
    // Allow the inside truck more room when turning off the runway.
    // On departure, keep the narrower lead for lining up on centre.
    const parallel=route.parallel;
    // Leaving the 45 m civil taxi strip for a short perpendicular spur,
    // carry the nose 25 cm further out so the inner bogie clears the
    // fillet. Fade back to the normal line before the runway hold.
    const gap=parallel?Math.abs(across(parallel,p)):Infinity;
    // A short S between a runway crossing and the apron can start the
    // opposite turn while the inside main wheels still trail the first.
    // Retain up to 85 cm more lead only through that reversal.
    // A direct stand entry follows the exit bend without the usual
    // parallel taxiway. Leave the trailing truck half a metre more
    // room as the nose straightens, then fade on the swept approach.
    const extra=steeringEnd>route.apron ? .5 : 0;
    const lead=route.inbound ? 5.05+extra+.85*clamp(reverse/.10,0,1) : 4.9+.25*clamp(2-gap/base,0,1);
    // The inside trucks of a widebody trail by a wheelbase when
    // peeling off a broad runway. Carry a little extra lead through
    // the edge, then taper it out before the first Ground hold.
    const gapToEdge=route.inbound && route.end?.width>=60 && s<hold
      ? Math.abs(across(route.end,p))-route.end.width/2 : Infinity;
    const apronLead=lead+.75*clamp(Math.min(hold-s,base-gapToEdge)/base,0,1);
    const limit=clamp(apronLead+(.4-cos)*22,apronLead,8.1);
    const fade=route.inbound?clamp((steeringEnd-s)/5,0,1):1;
    const d=fade*clamp(steer*13,-limit,limit)/(Math.hypot(b.x-a.x,b.z-a.z)||1);
    p.x+=(b.z-a.z)*d;
    p.z-=(b.x-a.x)*d;
    return p;
  }
  const brake=value=>f.command('ground',{op:'brake',value})!==false;
  const engineUnsafe=()=>f.engines.some(e=>e.out||e.failed||e.fire) || f.reverserCmd;
  function start(nose,lineUp=false,until) {
    if(blocked || !f.parkingBrake || f.groundSpeed>.25 || f.throttle>.05)return false;
    goal=until ?? (lineUp?length:hold);
    // Re-check after the radio exchange, before releasing the brake.
    if(engineUnsafe())return pause($t('Motorları kontrol et'),true);
    if(locate(nose)>9 || !clear(nose,f.groundSpeed))return pause($t('Taksi yolu kapalı'),true);
    if(!brake(0))return pause($t('Park freni bırakılamadı'),true);
    previous=yaw=stalled=safety=rolled=pedal=0;
    braking=false;
    stop='';
    return true;
  }
  function pause(reason=$t('Durma isteği'),lock=false) { stop=reason;blocked||=lock; }
  function locate(nose) {
    let best=Infinity;
    for(let i=index;i<points.length && points[i-1].s<travel+24;i++){
      const a=points[i-1],b=points[i],x=b.x-a.x,z=b.z-a.z;
      const t=clamp(((nose.x-a.x)*x+(nose.z-a.z)*z)/(x*x+z*z),0,1);
      const err=Math.hypot(nose.x-a.x-x*t,nose.z-a.z-z*t);
      if(err<best) {
        best=err;index=i;
        travel=Math.max(travel,a.s+(b.s-a.s)*t);
      }
    }
    return best;
  }
  function clear(nose,speed,leg) {
    const spec=f.spec,half=spec.span/2;
    const span=Math.max(12,speed*speed*.6+6);
    const hit=(p,r,h)=>world.hitTest?.(p.x,world.getGroundHeight(p.x,p.z)+h,p.z,r);
    const blocked=p=>world.isWater?.(p.x,p.z) || hit(p,spec.fuselageRadius+1,4);
    for(const {position:v} of wheels){
      const p=atStand(nose,-nose.nose-v.z,v.x);
      if(world.isWater?.(p.x,p.z))return false;
    }
    for(let d=0;d<span;d+=4){
      const s=Math.min(goal,travel+d),p=at(s,probe);
      if(blocked(p))return false;
      if(wide || leg?.corner){
        const q=steerPoint(s,leg);
        if(Math.hypot(p.x-q.x,p.z-q.z)>.5 && blocked(q))return false;
      }
      for(let r=-half+1;r<=half;r+=4.5){
        const wing=atStand(nose,d-nose.nose-.43*Math.abs(r),r);
        if(hit(wing,2.8,4.2))return false;
      }
    }
    return true;
  }
  function checkHold(leg) {
    const r=route.end,p=f.position;
    if(!route.inbound && goal===length){
      if(along(r,p)<0 || along(r,p)>r.length || Math.abs(across(r,p))>3 ||
        Math.cos(f.heading*D-r.course)<Math.cos(3*D))pause($t('Pist hizası doğrulanamadı'),true);
      return;
    }
    // Progress measures the nose wheel. The fuselage, tail and wings
    // must also clear the pavement before announcing the next leg.
    const inside=strip=>strip && occupies(strip,p,f.spec);
    if(((leg?.phase==='vacate' || (!route.inbound && goal===hold)) && inside(r)) ||
      inside(leg?.strip) || inside(leg?.short) || leg?.via?.some(inside))
      pause($t('Pist emniyet mesafesi yetersiz'),true);
  }
  function control(nose,dt,leg) {
    const speed=f.groundSpeed,err=locate(nose),left=goal-travel;
    const aim=steerPoint(travel+(leg?.corner?4:wide?6.5:10)+speed,leg);
    const angle=wrap(Math.atan2(aim.x-nose.x,nose.z-aim.z)-nose.h*D);
    const a=at(travel+5,before), b=at(travel+36,after);
    const bend=Math.abs(wrap(Math.atan2(b.x-a.x,a.z-b.z)-nose.h*D));
    if(!stop) {
      if(err>9 || speed>7.1)pause($t('Taksi sınırı aşıldı'),true);
      else if(engineUnsafe())pause($t('Motorları kontrol et'),true);
      else if((safety-=dt)<=0) {
        safety=.2;
        if(!clear(nose,speed,leg))pause($t('Taksi yolu kapalı'),true);
      }
      stalled=speed<.08 ? stalled+dt : 0;
      if(stalled>14)pause($t('Uçak hareket edemiyor'),true);
    }
    if(stop || left<1.1) {
      previous=stop?0:Math.max(0,previous-EASE*dt);
      rolled=speed;
      if(speed<.09 && f.throttle<.05 && !previous) {
        if(!stop)checkHold(leg);
        if(!f.parkingBrake && !brake(1))pause($t('Park freni uygulanamadı'),true);
        return {...idle};
      }
      if(stop)return {...idle,brake:1};
      // Squeeze the last metre. Never less than the pressure that stops
      // the nose short of the line from the present speed.
      const need=speed*speed/(2*Math.max(.15,left-.45))*.35;
      pedal=Math.min(1,Math.max(Math.min(.6,pedal+dt*.4),need));
      return {...idle,throttle:previous,brake:pedal};
    }
    // Enter the apron at walking speed. Slow down before turning onto
    // the stand, not halfway through the final alignment.
    const approach=route.inbound ? Math.min(5.3,1.45+Math.max(0,left-25)*.022,
      2.15+Math.max(0,route.apron-travel)*.055) : 5.3;
    const target=Math.min(approach,clamp(5.3-4*bend,2.35,5.3),Math.sqrt(1.10*(left-.6)));
    const delta=target-speed;
    const maxSteer=(f.spec.gear?.steerMax??70)*D/(1+(speed/6)**2);
    // At a square junction the aim point can move almost abeam. Full
    // tiller scrubs the nose tyres sideways instead of tightening the turn.
    // A fully fuelled widebody slides farther out through tight corners.
    // Allow a few more degrees only when steering back towards the line.
    let limit=58*D;
    const mass=f.spec.mass;
    if(wide && err>6 && f.mass>mass?.typical && mass.mtow>mass.typical) {
      const p=at(travel,probe), h=nose.h*D;
      const right=(p.x-nose.x)*Math.cos(h)+(p.z-nose.z)*Math.sin(h);
      const load=clamp((f.mass-mass.typical)/(mass.mtow-mass.typical),0,1);
      if(angle*right>0)limit+=3*D*load*clamp((err-6)/2,0,1);
    }
    const demand=clamp(clamp(angle,-limit,limit)/maxSteer,-1,1);
    yaw+=clamp(demand-yaw,-dt*1.8,dt*1.8);
    return {...idle,yaw,...drive(delta,speed,left,dt)};
  }
  // One lever movement towards the wanted acceleration. Speed already gained
  // counts against it, so pulling away from rest or out of a bend cannot wind
  // the lever up, whatever the aircraft weighs and the surface it rolls on.
  function drive(delta,speed,left,dt) {
    const gained=speed-rolled;
    rolled=speed;
    if(delta<-OVER)braking=true;
    else if(delta>RELEASE)braking=false;
    if(braking) {
      previous=Math.max(0,previous-EASE*dt);
      // Firmer on the way to a line: arriving fast would leave a hard stop
      // for the last metre.
      pedal=Math.min(.7,pedal+dt*.8,Math.max(.05,-delta*(left<20?1:.45)));
      return {throttle:previous,brake:pedal};
    }
    pedal=0;
    let next=previous+.16*(clamp(delta*.15,-.5,.22)*dt-gained);
    // After a stop or a bend, return to the lever position that last held
    // a steady speed instead of searching for it from idle.
    if(delta>.5 && next<cruise*.8)next=previous+dt*.1;
    previous=clamp(next,Math.max(0,previous-EASE*dt),Math.min(.29,previous+dt*.1));
    if(Math.abs(delta)<.25)cruise+=(previous-cruise)*Math.min(1,dt*.2);
    return {throttle:previous,brake:0};
  }
  // A pilot taking over may still follow the approved segment on the
  // chart. Give the chart a position tracker, with no access to controls.
  function guide(leg) {
    return {lane:route,leg,current,locate,get travelled(){return travel;}};
  }
  return {start,pause,control,current,guide,
    get power(){return previous;},
    get lineUp(){return goal===length;},
    get reason(){return stop;},
    get blocked(){return blocked;},
    get travelled(){return travel;},
    get remaining(){return Math.max(0,goal-travel);},
    get parked(){return !!(stop||goal-travel<1.1) && f.parkingBrake && f.groundSpeed<.12;}
  };
}
