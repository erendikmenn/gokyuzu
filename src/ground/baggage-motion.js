import { ease, rad } from './ramp-traffic.js';
import { clearance, DECK, LANE, PITCH, RACK, slots } from './baggage-transfer.js';

const half = Math.PI / 2;
const lerp = (a,b,k) => a+(b-a)*k;
export const bridgeEdge = 1.39;

// A short acceleration and braking zone keeps the centre moving through
// the long straight section without snapping onto the lift at either end.
function travel(t,ramp) {
  if(t<ramp)return t*t/(2*ramp*(1-ramp));
  if(t>1-ramp)return 1-travel(1-t,ramp);
  return (t-ramp/2)/(1-ramp);
}

// The outboard slide and the inboard fingers share this one stroke,
// including the five millimetres of lost motion after seating a case.
export const forkHome=.728;
export function liftPose(slot,t) {
  const {high,rise,slide,seat,free,withdraw,stow,shelf}=slot;
  const stroke=(a,b)=>ease((t-a)/(b-a));
  // The platform rises between the rollers, above the two shelf runners.
  // Seat the case before withdrawing the forks through the gap underneath.
  const reach=stroke(rise,slide);
  const x=lerp(LANE,RACK,reach);
  const hoist=ease(Math.max(0,t/rise)**1.65);
  const y=lerp(lerp(DECK,high,hoist),shelf,stroke(slide,seat));
  const top=lerp(lerp(forkHome,y,stroke(-.12,0))-.005*stroke(seat,free),forkHome,stroke(withdraw,stow));
  const centre=lerp(x,LANE,stroke(free,withdraw));
  return {x,y,top,centre};
}

function lift(slot,t,cart,local,box) {
  const {d}=slot;
  const {x,y,top,centre}=liftPose(slot,t);
  // Leave 49 mm of yellow exposed past even the outermost case fitting.
  // The heels travel back with the tips to expose the returning slides.
  const base=LANE+.146, start=Math.min(centre-.3,base-.08), end=centre+.366;
  // A separate yellow tip shares a bearing plane with the tine. Keep
  // the two top faces disjoint to avoid flicker in the close-up.
  const shoulder=end-.115;
  for(const s of [-1,1]){
    const at=(r,y)=>local(cart,d+s*PITCH/6,r,y);
    const length=top-.02-.704;
    const sleeve=length*.48;
    box(0x97a6b2,at(base,.704+(sleeve+length)*.5),.107,length-sleeve,.034,cart.h);
    box(0xec9724,at(base,.704+sleeve*.5),.146,sleeve,.038,cart.h);
    box(0x384859,at((start+shoulder)*.5,top-.01),shoulder-start,.02,.036,cart.h);
    box(0xffbf37,at((shoulder+end)*.5,top-.01),end-shoulder,.02,.04,cart.h);
  }
  return local(cart,d,x,y);
}

// Across the hitch, follow both trolley heights and rock over the higher
// lip. A straight interpolation over the entire train would pass through
// the deck of the downhill trolley or hover above the other one.
function across(d,first,second,gap,local,edge) {
  const y=z=>lerp(0,second.y-first.y,Math.min(1,Math.max(0,(-z-bridgeEdge)/gap)));
  const front=y(d+edge), back=y(d-edge);
  const slope=(front-back)/(edge*2);
  const reach=edge/Math.hypot(1,slope);
  let base=Math.max(y(d+reach)-slope*reach,y(d-reach)+slope*reach);
  for(const lip of [-bridgeEdge,-bridgeEdge-gap])
    if(Math.abs(lip-d)<reach)base=Math.max(base,y(lip)-slope*(lip-d));
  return [local(first,d,LANE,DECK+base),Math.atan(slope)];
}

// Distance increases from inside the hold towards the carts. At both belt
// hinges track the two contact patches of the case, including the convex
// crest where the straight chord would otherwise clip the last roller.
function incline(age,line,a,b,feed,span,nose,edge) {
  const {turn,depth,outside,foot,junction}=line;
  const u=Math.max(0,(age-foot)/(junction-foot));
  const level=a.distanceTo(feed);
  const s=age<=turn ? -depth :
    age<=outside ? lerp(-depth,clearance,(age-turn)/(outside-turn)) :
    age<=foot ? lerp(clearance,span,(age-outside)/(foot-outside)) :
    span+level*u*(1+u-u*u);
  // Attitude can put the live sill several centimetres out of line with
  // the dolly. Steer on the flat beds, keeping the full base perpendicular
  // to the shaft while the case balances on either hinge.
  const reference=half-nose.h*rad, dx=a.x-b.x, dz=a.z-b.z;
  const x=Math.sin(reference), z=Math.cos(reference);
  const skew=Math.atan2(dx*z-dz*x,dx*x+dz*z);
  const yaw=reference+skew*ease((s+depth)/(depth-edge))*ease((span+level-s)/(level-edge));
  function contact(d) {
    if(d>=0 && d<=span){
      const p=b.clone().lerp(a,d/span);
      p.y+=.107;
      return p;
    }
    const p=(d<0?b:a).clone(), offset=d<0?d:d-span;
    p.x+=offset*Math.sin(yaw);
    p.z+=offset*Math.cos(yaw);
    p.y+=.107;
    return p;
  }
  const lo=contact(s+edge), hi=contact(s-edge);
  const run=Math.hypot(hi.x-lo.x,hi.z-lo.z);
  const pitch=Math.atan2(hi.y-lo.y,run);
  const p=lo.clone().lerp(hi,.5);
  if(Math.abs(s)<edge){
    const k=Math.hypot(lo.x-b.x,lo.z-b.z)/run;
    p.y+=Math.max(0,b.y+.107-lerp(lo.y,hi.y,k));
  }else if(Math.abs(s-span)<edge){
    // The chord over the concave hinge is shorter than the rigid base.
    // Raise the case by the larger end overhang on the two support planes.
    const extra=edge-Math.hypot(run,hi.y-lo.y)*.5;
    const slope=(b.y-a.y)/Math.hypot(b.x-a.x,b.z-a.z);
    p.y+=extra*Math.max(Math.sin(pitch),slope*Math.cos(pitch)-Math.sin(pitch));
  }
  return {p,yaw,pitch,level:s-span};
}

export function moveBaggage(bags, total, run, first, second, nose, a, b, feed, local, box) {
  const span=a.distanceTo(b), step=Math.hypot(first.x-second.x,first.z-second.z);
  const yaw=half-first.h*rad;
  for(let id=0;id<total;id++){
    const slot=slots[id], cart=slot.rear?second:first;
    const age=run ? run.age(id) : Infinity;
    if(age<=0)break;
    const time=run ? age-run.line.junction-slot.arrive : Infinity;
    if(time>=slot.stow){
      bags.place(id,local(cart,slot.d,RACK,slot.shelf),half-cart.h*rad);
      continue;
    }
    const fork=time>-.12 && lift(slot,time,cart,local,box);
    if(time>=0){
      bags.place(id,fork,yaw);
      continue;
    }
    const d=slot.d-(slot.rear?step:0), branch=Math.sign(d);
    if(age>=run.line.junction){
      const along=lerp(branch*PITCH/2,d,travel(1+time/slot.arrive,Math.min(.15,.075/slot.arrive)));
      const [p,roll]=across(along,first,second,step-bridgeEdge*2,local,bags.halfWidth(id));
      bags.place(id,p,yaw,0,roll);
      continue;
    }
    const pose=incline(age,run.line,a,b,feed,span,nose,bags.halfBase(id));
    const shift=age<run.line.turn ? -run.line.shift*ease(1-age/run.line.turn) :
      branch*PITCH/2*ease(pose.level/.355);
    // The transverse rollers divert the case onto its own side of the
    // T-junction before an opposing lift can enter the shared throat.
    const p=shift?local({...pose.p,h:(half-pose.yaw)/rad},shift,0,0):pose.p;
    bags.place(id,p,pose.yaw,pose.pitch);
  }
}
