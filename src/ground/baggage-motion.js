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

function lift(slot, t, cart, local, box) {
  const {d,high,rise,slide,seat,free,withdraw,stow,shelf}=slot;
  const stroke=(a,b)=>ease((t-a)/(b-a));
  // The platform rises between the rollers, above the two shelf runners.
  // Seat the case before withdrawing the forks through the gap underneath.
  const reach=stroke(rise,slide);
  const x=lerp(LANE,RACK,reach);
  const hoist=ease(Math.max(0,t/rise)**1.65);
  const y=lerp(lerp(DECK,high,hoist),shelf,stroke(slide,seat));
  const parked=.728;
  const top=lerp(lerp(parked,y,stroke(-.12,0))-.005*stroke(seat,free),parked,stroke(withdraw,stow));
  const centre=lerp(x,LANE,stroke(free,withdraw));
  const base=LANE+.146, start=Math.min(x-.166,base-.06), end=centre+.211;
  for(const s of [-1,1]){
    const at=(r,y)=>local(cart,d+s*PITCH/6,r,y);
    const length=top-.02-.704;
    box(0x97a6b2,at(base,.704+length*.5),.092,length,.034,cart.h);
    box(0xec9724,at(base,.704+length*.22),.117,length*.44,.038,cart.h);
    box(0x384859,at((start+end)*.5,top-.01),end-start,.02,.036,cart.h);
    box(0xffbf37,at(end-.048,top-.009),.097,.018,.04,cart.h);
  }
  return local(cart,d,x,y);
}

// Across the hitch, follow both trolley heights and rock over the higher
// lip. A straight interpolation over the entire train would pass through
// the deck of the downhill trolley or hover above the other one.
function across(d,first,second,gap,local) {
  const y=z=>lerp(0,second.y-first.y,Math.min(1,Math.max(0,(-z-bridgeEdge)/gap)));
  const edge=.163, front=y(d+edge), back=y(d-edge);
  const slope=(front-back)/(edge*2);
  let base=(front+back)*.5;
  for(const lip of [-bridgeEdge,-bridgeEdge-gap])
    if(Math.abs(lip-d)<edge)base=Math.max(base,y(lip)-slope*(lip-d));
  return [local(first,d,LANE,DECK+base),Math.atan(slope)];
}

// Distance increases from inside the hold towards the carts. At both belt
// hinges track the two contact patches of the case, including the convex
// crest where the straight chord would otherwise clip the last roller.
function incline(age,line,a,b,feed,span,local,nose) {
  const {turn,depth,outside,foot,junction}=line;
  const u=Math.max(0,(age-foot)/(junction-foot));
  const level=a.distanceTo(feed);
  const s=age<=turn ? -depth :
    age<=outside ? lerp(-depth,clearance,(age-turn)/(outside-turn)) :
    age<=foot ? lerp(clearance,span,(age-outside)/(foot-outside)) :
    span+level*u*(1+u-u*u);
  function contact(d) {
    if(d<0)return local({...b,h:nose.h},0,d,.107);
    if(d<=span){
      const p=b.clone().lerp(a,d/span);
      p.y+=.107;
      return p;
    }
    const p=a.clone().lerp(feed,(d-span)/level);
    p.y+=.086+.021*Math.max(0,1-(d-span)/.12);
    return p;
  }
  const edge=.25, lo=contact(s+edge), hi=contact(s-edge);
  const run=Math.hypot(hi.x-lo.x,hi.z-lo.z);
  const pitch=Math.atan2(hi.y-lo.y,run), yaw=Math.atan2(lo.x-hi.x,lo.z-hi.z);
  const p=lo.clone().lerp(hi,.5);
  if(Math.abs(s)<edge){
    const k=Math.hypot(lo.x-b.x,lo.z-b.z)/run;
    p.y+=Math.max(0,b.y+.107-lerp(lo.y,hi.y,k));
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
      const [p,roll]=across(along,first,second,step-bridgeEdge*2,local);
      bags.place(id,p,yaw,0,roll);
      continue;
    }
    const pose=incline(age,run.line,a,b,feed,span,local,nose);
    const shift=age<run.line.turn ? -run.line.shift*ease(1-age/run.line.turn) :
      branch*PITCH/2*ease(pose.level/.355);
    // The transverse rollers divert the case onto its own side of the
    // T-junction before an opposing lift can enter the shared throat.
    const p=shift?local({...pose.p,h:first.h},shift,0,0):pose.p;
    bags.place(id,p,pose.yaw,pose.pitch);
  }
}
