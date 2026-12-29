// Track the current final for ATC without changing the guidance or aircraft state.
import { approachGeometry, findApproach } from '../flight/fixedwing-autopilot.js';
import { landingEnds } from '../flight/assist.js';
import { isPavedSurface } from '../maps/world-airports/runways.js';

function usable(runways,r,id) {
  // Match World arrival choices, including displaced thresholds and
  // departure-only or parallel backup strips. Regional surveys may omit
  // the surface label, but an explicitly unpaved strip is not cleared.
  if(!landingEnds(runways,2300).includes(r))return false;
  const airport=runways.airports?.find(a=>a.icao===r.airport) || runways.nearby?.find(a=>a.icao===r.airport);
  const pavement=airport?.runways?.find(s=>s.ends?.some(e=>e.ident===r.ident));
  return pavement?.width>=(id==='a350'?45:35.8) &&
    (!pavement.surface || isPavedSurface(pavement.surface));
}

const rad=Math.PI/180;
const withdraw={kind:'withdraw'};

// Observe approach capture, never arm guidance or grant movement authority.
// Use the same threshold, displaced aim point and slope as the flight model.
// A heading bug, a planned destination and a fly-over are not a final.
export function createFinalWatch(state) {
  let resets,wait,candidate,steady,active,tower,climbing,missed,departing,interrupted;
  const g={};
  function clearCandidate() {
    candidate=null;
    steady=0;
  }
  function reset() {
    resets=state.view?.resets;
    wait=steady=climbing=0;
    interrupted=missed=departing=false;
    tower=active=candidate=null;
  }
  reset();
  function goAround() {
    if(tower && resets===state.view.resets)missed=true;
  }
  function retarget() {
    // A sidestep invalidates every runway-specific line. A report to the
    // last tower names no runway and remains valid inside its corridor.
    clearCandidate();
    interrupted=false;
    active=null;
    return withdraw;
  }
  function interrupt(busy) {
    // Retain the last tower for a possible missed approach. Only an
    // unfinished exchange needs another call after a fresh capture.
    clearCandidate();
    if(active && busy)interrupted=true;
    if(active)return withdraw;
  }
  function selectedEnd(f) {
    const ap=f.autopilot;
    return ap?.on && ap.mode==='LOC G/S' ? ap.approachRunway || (f.nav?.appArm && f.nav.rw?.name) :
      (f.assist?.app?.stage==='final' && f.assist.app.rw?.name) || state.navRoute?.approach?.rw?.name;
  }
  // Decoding and synthesis callbacks run between simulation frames.
  function addressed() {
    const f=state.view;
    if(!active || missed || !f || f.resets!==resets || f.onGround || f.crashed || f.ditched ||
        state.leaving || state.landing?.ending || (state.cruise?.clock?.rate??1)!==1)return false;
    const selected=selectedEnd(f);
    return !selected || selected===active.name;
  }
  function update(dt,busy) {
    const f=state.view;
    if(!f || state.paused || state.halted || !(dt>0))return;
    if(f.resets!==resets)reset();
    if(state.leaving || f.crashed || f.ditched || f.onGround || state.landing?.ending ||
        (state.cruise?.clock?.rate??1)!==1) {
      if(tower || candidate || missed || departing){reset();return withdraw;}
      return;
    }
    // Scan at 5 Hz except during the three spoken final calls. Validate
    // the addressed runway on the same frame as each readback, including
    // the first frame after an alert. Cruise does no airport search.
    wait+=dt;
    if(wait<.2 && !missed && !(active && busy))return;
    const elapsed=Math.min(.3,wait);
    wait=0;
    const p=f.position;
    if(!p)return;
    // A repeated event or one more stale G/S frame cannot renew a clearance.
    if(departing){
      if(f.gearHandleDown && f.verticalSpeed<0 && Math.abs(f.roll)<15)return;
      departing=false;
    }
    if(tower){
      const a=approachGeometry(tower,p.x,p.z,g);
      // Manually abandoning the final does not always emit an AP event.
      // A brief balloon during the flare is not a go-around.
      const pullUp=f.verticalSpeed>1 && (!f.gearHandleDown || f.throttle>.9 || f.assist?.climbout);
      climbing=pullUp ? climbing+elapsed : 0;
      // Guidance can initiate a go-around after the threshold. Preserve
      // the tower until touchdown or the far end, with no new clearance.
      if(a.distThreshold<tower.displaced-tower.length || a.distThreshold>14000 || Math.abs(a.lateral)>350){
        reset();
        return withdraw;
      }
      if(missed || climbing>=1.5){
        const strip=tower;
        reset();
        departing=true;
        return {kind:'missed',strip};
      }
    }
    const ap=f.autopilot;
    const coupled=ap?.on && ap.mode==='LOC G/S';
    const assisted=f.assist?.app?.stage==='final' ? f.assist.app.rw : null;
    const selected=selectedEnd(f);
    const capable=(!ap?.on || coupled || assisted) && f.gearHandleDown && Number.isFinite(f.altitude+f.heading) &&
      f.verticalSpeed<-.4 && f.agl>120 && f.agl<1800 && Math.abs(f.roll)<15;
    if(active && ((selected && selected!==active.name) || !capable)){
      // Keep the last addressed tower during an incipient climb. The
      // pending clearance must not go out while the aircraft is turning.
      if(selected && selected!==active.name)return retarget();
      return interrupt(busy);
    }
    if(!capable || (busy && !active)){
      clearCandidate();
      return;
    }
    const h=f.heading*rad;
    // A manual sidestep has no selected runway. Re-evaluate the
    // geometry after leaving the current localizer, even if both ends
    // are inside the same missed-approach corridor.
    const track=active && (selected || Math.abs(g.lateral)<=110);
    const r=track ? active : findApproach(state.world?.runways,p.x,p.z,h,12000,selected || null);
    if(!r || !r.airport || !/^(?:0?[1-9]|[12]\d|3[0-6])[LRC]?$/.test(r.ident) ||
        Math.cos(h-r.course)<.97 || Math.abs((track?g:approachGeometry(r,p.x,p.z,g)).lateral)>110 ||
        Math.abs(f.altitude-g.gsAlt)>85 || g.distThreshold<3400){
      return interrupt(busy);
    }
    if(active && r.name!==active.name)return retarget();
    if(active && !interrupted)return;
    // Leave enough time for three complete turns, including a slow
    // decoder and the opening pause, before the short-final cutoff.
    const budget=3400+28.5*Math.max(75,f.groundSpeed || 0);
    const minimumDistance=interrupted ? budget : Math.max(5700,budget);
    if(g.distThreshold<minimumDistance || g.distThreshold>11000){clearCandidate();return;}
    if(candidate!==r.name){candidate=r.name;steady=0;}
    steady+=elapsed;
    if(steady<1.4)return;
    if(!usable(state.world.runways,r,f.spec.id)){steady=0;return;}
    tower=active=r;
    interrupted=false;
    return {kind:'final',strip:r};
  }
  return {update,goAround,reset,addressed};
}
