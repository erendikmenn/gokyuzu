// A rearm clearance belongs to one field and one runway end. Share the
// assisted-flight geometry without changing the player's route or controls.
import { landingEnds, pickRunway } from '../flight/assist.js';
import { approachGeometry, glideslopeDots } from '../flight/fixedwing-autopilot.js';
import { wrap180 } from '../ui/util.js';

export const TOWER_RANGE = 20000;
const DEG = Math.PI / 180;
const gate = 5500;
export const MIN_LANDING_LENGTH = 1400; // fighter configuration in flight/assist
const runwayNumber = /^(?:0[1-9]|[12]\d|3[0-6])[LRCT]?$/;

function localRunways(airport) {
  const runways = [];
  for (const r of airport.runways) {
    if (r.closed || r.ends?.length !== 2 || !r.ends.every(e => Number.isFinite(e.x) && Number.isFinite(e.z))) continue;
    const ends = r.ends.map((e,i) => {
      const far = r.ends[1-i];
      const headingTrue = e.headingTrue ?? Math.atan2(far.x-e.x,e.z-far.z) / DEG;
      const ident = String(e.ident || '').toUpperCase().replace(/^(\d)(?=\D|$)/,'0$1');
      return {...e,headingTrue,ident,landing:e.landing !== false && runwayNumber.test(ident)};
    });
    runways.push({...r,ends});
  }
  return { airports:[{...airport,runways}] };
}

export function hasLandingEnd(airport) {
  return landingEnds(localRunways(airport),MIN_LANDING_LENGTH).length > 0;
}

export function assignRunway(airport, view, world) {
  const {x,z} = view.position;
  return pickRunway(localRunways(airport),x,z,view.heading*DEG,{gate,minLength:MIN_LANDING_LENGTH,world});
}

// Re-resolve by designator only when the local grid has changed. Flying
// across a parallel or passing the field must never switch a clearance.
export function resolveRunway(airport, ident) {
  return landingEnds(localRunways(airport),MIN_LANDING_LENGTH).find(e => e.ident === ident);
}

export function guideToRunway(end, view, out = {}) {
  const p = view.position;
  approachGeometry(end,p.x,p.z,out);
  const {along,lateral,distThreshold} = out;
  const offset = Math.abs(lateral);
  const trackError = Math.abs(wrap180(view.heading - end.course/DEG));
  // Capture the extended centreline ahead of the threshold. From the back
  // side first fly to the join, never to the wrong end of the pavement.
  const inbound = along > 0 && offset <= Math.max(150,along*.45) && trackError < 100;
  const over = distThreshold <= 0 && distThreshold > -end.length && offset < 150 && trackError < 65;
  out.ident = end.ident;
  out.over = over;
  // Move the steerpoint up the final as the aircraft closes. The look-ahead
  // gives a correcting intercept, rather than a diagonal track to touchdown.
  const ahead = Math.max(1600, offset*1.7);
  const back = inbound ? Math.max(0,along-ahead) : gate + (along-distThreshold);
  out.x = end.aimX - end.dx * back;
  out.z = end.aimZ - end.dz * back;
  out.elev = end.elevation + back * end.gsTan;
  out.final = inbound && distThreshold > 0 && trackError < 40;
  // Fly towards the needles. Same dots and signs as the cockpit ILS.
  out.loc = Math.atan2(-lateral,along + end.length - end.displaced) / DEG;
  out.gs = -glideslopeDots(end,p.y - end.elevation,along);
  return out;
}
