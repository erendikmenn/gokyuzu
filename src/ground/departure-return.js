import { guidance } from './guidance.js';
import { sampleLane } from './taxi-driver.js';
import { occupies } from './taxi-graph.js';
import { $t } from '../i18n/index.js';

// Keep a reference to just the current departure leg, never a clearance.
// Manual control can continue down this line. It cannot skip a runway hold,
// jump to a later bend, start in a crossing or recover on the active runway.
export function departureReturn(t, f, world) {
  const {driver, lane, leg, stop, departure}=t;
  if (!driver || driver.blocked || !lane || lane.inbound || !departure || driver.lineUp ||
      (leg && leg.phase!=='route') || !['route','taxiOut','taxiStop'].includes(t.returnFrom)) return;
  const goal=leg?.goal ?? lane.hold;
  const guide=driver.guide(leg);
  const id=departure.ident, field=t.icao, reset=f.resets;
  const short=leg?.short?.ident, previous=leg?.clearOf?.ident;
  const protectedStrips=[departure,leg?.short,leg?.clearOf].filter(Boolean);
  let last=guide.travelled;
  const assignment=world.departureRunway;
  const changed=$t('Taksi yolu veya pist değişti. Dur ve rotayı kontrol et.');
  function inspect() {
    if (f.resets!==reset || !f.onGround || f.crashed || f.ditched || driver.blocked || !driver.current() ||
        t.lane!==lane || t.driver!==driver || t.leg!==leg || leg?.clearOf?.ident!==previous || goal!==(leg?.goal ?? lane.hold) || leg?.short?.ident!==short ||
        departure.ident!==id || assignment!==world.departureRunway ||
        (assignment && (assignment.ident!==id || assignment.airport!==field))) return changed;
    const p=guidance(f,stop).p;
    const offset=guide.locate(p), s=guide.travelled;
    // A projection onto a long straight can be arbitrarily far ahead
    // or, after reversing, behind the monotonic travel counter.
    const at=sampleLane(lane.points,s);
    if (!(offset<=9 && s-last<=24 && Math.hypot(at.x-p.x,at.z-p.z)<=9))
      return $t`Pist ${id} taksi çizgisinden ayrıldın. Dur ve J ile rotayı kontrol et.`;
    if (goal-s<3 || world.isOnRunway?.(f.position.x,f.position.z) ||
        protectedStrips.some(r=>occupies(r,f.position,f.spec))) return $t('Pist sınırına geldin. Dur. Yeni bir geçiş iznin yok.');
    const a=sampleLane(lane.points,Math.max(0,s-4)), b=sampleLane(lane.points,Math.min(goal,s+7));
    const heading=Math.atan2(b.x-a.x,a.z-b.z);
    if (!(Math.cos(heading-f.heading*Math.PI/180)>.7)) return $t`Taksi yönün pist ${id} hattıyla uyuşmuyor. Dur ve yönünü kontrol et.`;
    last=s;
    return '';
  }
  return {id,inspect,get travelled(){return guide.travelled;},remaining:()=>Math.max(0,goal-guide.travelled)};
}
