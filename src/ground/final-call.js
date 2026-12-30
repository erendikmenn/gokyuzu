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

const radPerDeg=Math.PI/180;
const bankLimitDeg=15;
const maxSilence=12+1e-9; // Allow for round-off at exactly 12 s on either clock.
const runwayIdent=/^(?:0?[1-9]|[12]\d|3[0-6])[LRC]?$/;
const withdraw={kind:'withdraw'};
// Leave 2.35 s per lazy decode. The longest recorded lines are 8.11,
// 4.73 and 4.94 s, plus the gap between updates. Recheck at each turn
// because an alert can consume most of an otherwise valid approach.
const remainingSeconds=[25.8,15,7.7];
function fits(distance,speed,turn,initialDelay=0) {
  return distance>=3400+(initialDelay+remainingSeconds[turn])*Math.max(75,speed || 0);
}

// Observe approach capture, never arm guidance or grant movement authority.
// Use the same threshold, displaced aim point and slope as the flight model.
// A heading bug, a planned destination and a fly-over are not a final.
export function createFinalWatch(state) {
  let resets,wait,candidate,steady,active,tower,climbing,missed,departing,retry;
  let simSilence,audioClock,endedAt;
  const g={};
  function clearCandidate() {
    candidate=null;
    steady=0;
  }
  function resetSilence() {
    simSilence=0;
    audioClock=null;
  }
  function voiceEnded(context,time) {
    // A voice can start and stop entirely between simulation frames.
    if(!active)return;
    audioClock=context;
    endedAt=time;
    simSilence=0;
  }
  function expired() {
    // Keep a real stop on its own clock, including across a suspension.
    // Capped frame deltas only time captions or a lost audio context.
    if(audioClock && audioClock===state.audio?.context && audioClock.state!=='closed'){
      const gap=audioClock.currentTime-endedAt;
      if(gap>=0)return gap>maxSilence;
    }
    return simSilence>maxSilence;
  }
  function reset() {
    resets=state.view?.resets;
    wait=steady=climbing=0;
    resetSilence();
    missed=departing=false;
    retry=null;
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
    retry=null;
    active=null;
    return withdraw;
  }
  function interrupt(busy,step) {
    // Retain the last tower for a possible missed approach. Only an
    // unfinished exchange needs another call after a fresh capture.
    clearCandidate();
    if(active && busy)retry=step;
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
        Math.abs(f.roll)>=bankLimitDeg || state.leaving || state.landing?.ending || (state.cruise?.clock?.rate??1)!==1 ||
        expired())return false;
    const selected=selectedEnd(f);
    return !selected || selected===active.name;
  }
  function canStart(turn) {
    const f=state.view;
    if(!turn)resetSilence();
    if(!addressed()){
      // The clock can cross the limit between update and keying up.
      if(expired())interrupt(true,0);
      return false;
    }
    return fits(approachGeometry(active,f.position.x,f.position.z,g).distThreshold,f.groundSpeed,turn);
  }
  function update(dt,busy,step=0,cancelled=false,speaking=false) {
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
    // Include the wait for a resumed call. A second alert can arrive
    // after capture but before a single syllable of the retry is heard.
    const partial=retry>0 || (busy && step>0);
    if(!partial)resetSilence();
    else simSilence=speaking ? 0 : simSilence+wait;
    wait=0;
    const p=f.position;
    if(!p)return;
    // A repeated event or one more stale G/S frame cannot renew a clearance.
    if(departing){
      if(f.gearHandleDown && f.verticalSpeed<0 && Math.abs(f.roll)<bankLimitDeg)return;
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
      f.verticalSpeed<-.4 && f.agl>120 && f.agl<1800 && Math.abs(f.roll)<bankLimitDeg;
    if(active && selected && selected!==active.name)return retarget();
    if(active && expired())return interrupt(true,0);
    if(active && (!capable || cancelled)){
      // Keep the last addressed tower during an incipient climb. The
      // pending clearance must not go out while the aircraft is turning.
      return interrupt(busy,step);
    }
    if(!capable || (busy && !active)){
      clearCandidate();
      return;
    }
    const h=f.heading*radPerDeg;
    // A manual sidestep has no selected runway. Re-evaluate the
    // geometry after leaving the current localizer, even if both ends
    // are inside the same missed-approach corridor.
    const track=active && (selected || Math.abs(g.lateral)<=110);
    const r=track ? active : findApproach(state.world?.runways,p.x,p.z,h,12000,selected || null);
    if(!r || !r.airport || !runwayIdent.test(r.ident) ||
        Math.cos(h-r.course)<.97 || Math.abs((track?g:approachGeometry(r,p.x,p.z,g)).lateral)>110 ||
        Math.abs(f.altitude-g.gsAlt)>85 || g.distThreshold<3400){
      return interrupt(busy,step);
    }
    if(active && r.name!==active.name)return retarget();
    if(active && retry===null)return;
    const from=retry??0;
    if((retry===null && g.distThreshold<5700) || g.distThreshold>11000 ||
        !fits(g.distThreshold,f.groundSpeed,from,1.7) || (retry!==null && state.audio?.alertActive)){
      clearCandidate();
      return;
    }
    if(candidate!==r.name){candidate=r.name;steady=0;}
    steady+=elapsed;
    if(steady<1.4)return;
    if(!usable(state.world.runways,r,f.spec.id)){steady=0;return;}
    tower=active=r;
    retry=null;
    return {kind:'final',strip:r,from};
  }
  return {update,goAround,reset,addressed,canStart,resetSilence,voiceEnded};
}
