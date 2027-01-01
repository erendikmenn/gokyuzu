import { createGroundATC } from './atc.js';
import { ATC_KEY } from './atc-panel.js';
import { planArrival } from './arrival-path.js';
import { choosePushback, planTaxi } from './departure-path.js';
import { departureReturn } from './departure-return.js';
import { departureHold } from './hold-position.js';
import { taxiDriver } from './taxi-driver.js';
import { serviceCamera } from './ramp-view.js';
import { rampDoors } from './ramp-doors.js';
import { worldApron } from './world-apron.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { runwayUnder } from '../flight/assist.js';
import { taxiStrips } from './runways.js';
import { atStand, createStandAllocator } from './stands.js';
import { alignedEntries, taxiNetwork, towOptions } from './tow-path.js';
import { regionalGrid } from '../maps/world/region-grid.js';
import { EASE, clearStrip, clearTowPath, guidance, monitorTow, PUSH, taxiKey } from './guidance.js';
import { turnaround } from './turnaround.js';
import { canEndAtGate, createGroundPanel, serviceHold, SERVICE_KEY } from './panel.js';
import { goToMenu } from '../core/leave.js';
import { nextFrame } from '../core/slices.js';
import { cabPosition, createRamp } from './ramp.js';
import { fmtInt, KT } from '../ui/util.js';
import { keySet } from '../ui/tutorial-keys.js';
import { $t, tr } from '../i18n/index.js';

const adapters = new WeakMap();
function airportAt(world, icao) {
  return world.runways?.airports?.find(a=>a.icao===icao) ||
    world.runways?.nearby?.find(a=>a.icao===icao);
}

function nearby(world, f) {
  let best = null, distance = Infinity;
  let airports=world.layers?.find((l) => l.airports)?.airports;
  if (world.terrain?.fields) {
    const {airports:primary,nearby}=world.runways || {};
    let cache=adapters.get(world);
    if(cache?.spec!==f.spec || cache.nearby!==nearby || cache.primary!==primary || cache.fields!==world.terrain.fields) {
      const list=world.terrain.fields.map(field=>{
        if(!field.gate)return null;
        // A mounted gate still has a usable apron when navigation is absent.
        // Never infer a runway or a clearance from the parking position.
        const airport=airportAt(world,field.gate.icao);
        const previous=cache?.spec===f.spec && cache.list.find(a=>a.gate===field.gate && a.airport===airport);
        if(previous)return previous;
        return worldApron(field,airport,world.terrain.object,f.spec);
      }).filter(Boolean);
      adapters.set(world,cache={spec:f.spec,list,primary,nearby,fields:world.terrain.fields});
    }
    airports=cache.list;
  }
  for (const apt of airports || []) {
    const [x, z] = apt.meta.origin, d = Math.hypot(f.position.x - x, f.position.z - z);
    if (d <= (apt.meta.radius || 3000) && d < distance) { best = apt; distance = d; }
  }
  return best;
}

export function nextRunway(world, f, icao) {
  const d = (r) => Math.hypot(r.x - f.position.x, r.z - f.position.z);
  return runwayEnds(world.runways).filter((r) => r.airport !== icao && r.landing && r.length >= 2000)
    .sort((a, b) => d(a) - d(b))[0];
}

export function planNext(state, end) {
  const { navRoute: route, world, view: f } = state;
  route.clear();
  route.setPosition(f.position.x, f.position.z, f.heading * Math.PI / 180);
  route.setApproach(end, 'airliner', { groundAt: (x, z) => world.getGroundHeight(x, z),
    obstacleAt: (x, z) => world.getObstacleHeight(x, z), bounds: world.region?.local });
}

/** Free flight only. The host installs control for an accepted request and removes it
 * on exit. No independent animation loop, no polling for a field or a touchdown. */
export function createGroundOps({ state, hud, scene, loader, input, useControls, demo, onService, atGate=false }) {
  const { view: f, world } = state;
  const manifest = {};
  const controls = () => keySet(input.gamepadConnected ? 'pad' : input.touchMode ? 'touch' : 'kb');
  const panel = createGroundPanel(hud, act, world, callBlocked, controls);
  const atc=createGroundATC(state,undefined,panel.caption);
  const director=serviceCamera(world,f.spec.id,panel);
  const doors=rampDoors(f.spec.id);
  const tell = (s, ms = 3200) => hud.showMessage(s, ms);
  const easeThrottle = () => input.easeThrottle(EASE);
  const needsStop = () => f.groundSpeed>=.09 || f.throttle>=.05 || f.reverserCmd;
  let brakePrompt;
  function manualNotice(text, untilStopped=false) {
    brakePrompt=untilStopped ? text : null;
    if(suspended)suspended.notice=text;
    tell(text);
  }
  function retireNotice() {
    // dismissMessage compares the text, so a newer warning is untouched.
    const text=suspended?.notice || brakePrompt;
    if(text)hud.dismissMessage?.(text);
    if(suspended)suspended.notice=null;
    brakePrompt=null;
  }
  function handover(warning = '') {
    const keys = controls(), brake = keys.kb ? 'B' : keys.label('brake');
    const rolling=!f.parkingBrake && f.groundSpeed>.25;
    const status = f.parkingBrake ? $t('Park freni çekili.') :
      rolling ? $t`Uçak ilerliyor. ${brake} ile dur.` : $t('Park freni bırakıldı.');
    manualNotice($t('Kontrol sende. ') + status + (warning ? ' ' + warning : ''), rolling && !warning);
  }
  let trip = null, suspended, field, allocator, ramp, destination, restoreAssist, seen, told, redraw = 0;
  let bay, berth, bridge, arrival, timer = 0, gatePending=false, manualTaxi=false, inbound=false, called=false, lit;
  let assistOff=false, noted=false, landed=false, lined=0;
  // The arrow over the stand: from touchdown, or a call for a stand, until the
  // aircraft is parked there. Never over a stand on bare ground.
  const guideIn=(apt,on)=>{
    const gate=apt?.bare ? null : apt?.gate;
    inbound=on;
    if(lit && lit!==gate)lit.inbound=false;
    lit=gate;
    if(gate)gate.inbound=on;
  };
  const arrived=()=>{called=false;guideIn(field,false);};
  const cabAt=(apt,stop)=>apt.gate ? apt.cab : cabPosition(apt.meta,stop);
  function setBay(apt,stop,pause=null) {
    if (bay===apt && berth?.ref===stop?.ref) return;
    doors.reset();
    ramp?.dispose();
    bay=apt; berth=stop; bridge=apt ? cabAt(apt,stop) : null;
    ramp=apt ? createRamp({scene,loader,world,spec:f.spec,pause},stop,bridge) : null;
  }

  // Independent of the F8 panel. Prepare the assigned stand and its parked
  // vehicles on approach, keep them resident through taxi and disconnection.
  function frame(vis,dt) {
    if(gatePending && !busy())api.beginGate();
    if(brakePrompt && !needsStop())retireNotice();
    if(suspended)checkReturn();
    offerAssist(dt);
    atc.update(trip,dt);
    if(!trip && (timer-=dt)<=0) {
      timer=.5;
      const apt=nearby(world,f);
      // Use the actual stand elevation. Cruising over the airport
      // should not load its fleet. Retain the existing 700 m release
      // margin to keep the same paint and poses on a circling approach.
      const gate=apt?.bare ? null : apt?.gate;
      // The model reports a hop after the touchdown as a takeoff, and not the
      // contact that ends it. Only a climb away ends the way in.
      const range=gate ? Math.hypot(f.position.x-gate.x,f.position.z-gate.z,
        f.position.y-(gate.elevation??f.position.y)) : Infinity;
      // The parking brake at the stand parks the aircraft without the service too.
      if(inbound && f.onGround && f.parkingBrake && f.groundSpeed<.5 && range<20)arrived();
      else guideIn(apt,inbound && (f.onGround || f.agl<30));
      const close=range<(bay?.gate===gate?3700:3000);
      if(!close) setBay(null,null);
      else if(apt!==bay) {
        const stop=createStandAllocator(apt.meta).reserve(f.spec);
        // At approach distance the close-ups are not visible yet. Never
        // defer a gate start, an active service or a nearby stand request.
        const preparing=state.readyAt && f.onGround===false && range>300;
        if(stop)setBay(apt,stop,preparing ? nextFrame : null);
      }
    }
    if(!ramp)return;
    if(bay.gate && bridge!==bay.cab) {
      // Loss of a live head immediately requires stairs. A replacement
      // head must wait until the current service has disconnected.
      const select=!trip || ['taxi','parked','rundown','connect'].includes(trip.phase);
      if(select || bridge){
        bridge=select ? bay.cab : null;
        ramp.setCab(bridge);
        if(trip)panel.setCab(bridge);
      }
    }
    if(trip){
      trip.guide=guidance(f,trip.stop);
      if (trip.phase==='towing') {vis.steer=trip.towAngle;vis.wheelSpeed=-trip.towSpeed;}
    }
    ramp.update(trip,f,dt,suspended?.ticket);
    let openings=0;
    if(trip) {
      trip.access=ramp.access;
      openings={
        '1L':Number((trip.access==='bridge' || trip.access==='stairs') && trip.phase!=='disconnect'),
        AFT:Number(ramp.cargoAccess && trip.phase!=='disconnect')
      };
    }
    if(f.spec.id==='a350')vis.doors=openings;
    else doors.update(state.rig?.object,openings,dt);
  }
  const busy = () => !state.readyAt || state.paused || state.halted || state.leaving || state.helpVisible || state.navMap?.isOpen ||
    state.landing?.ending || state.mission || state.duel || state.view !== f || !f.onGround || f.crashed || f.ditched || f.spec.category !== 'airliner';

  // The landing card owns the first choice, even if the aircraft has already stopped.
  function callBlocked() {
    if (f.groundSpeed * KT > 10) return $t('Yer hizmetleri 10 kt ve altında açılır.');
    if (state.landing?.awaitingResult || state.landing?.ending) return $t('Yer hizmetleri için iniş sonucunu bekle.');
    if (f.engines.some(e => e.fire || e.failed)) return $t('Motor arızası nedeniyle yer hizmetleri kullanılamıyor.');
    // The only stand is on bare ground. The panel keeps asking: the pavement
    // of a regional field can arrive after the landing.
    if (nearby(world, f)?.bare) return $t('Uygun ve boş park yeri bulunamadı.');
    return '';
  }

  function manualHint() {
    if(trip.leg?.phase==='cross')return trip.phase==='taxiOut' || trip.returnFrom==='taxiOut'
      ? $t('Pist geçişini elle tamamla. Diğer pistler için izin yok.') : $t('Bu geçişte otomatik taksiye dönülemez.');
    if(trip.driver?.lineUp)return $t('Pistte otomatik taksiye dönülemez.');
    return '';
  }
  // Taxiing by hand leaves assisted flight off, and only the player turns it
  // back on. Once lined up, say so a single time per departure.
  function linedUp() {
    if(!assistOff || landed || !state.settings?.assist || f.groundSpeed>10)return false;
    const h=f.heading*Math.PI/180,r=runwayUnder(world.runways,f.position.x,f.position.z,h);
    return !!r && Math.cos(h-r.course)>.985 &&
      Math.abs((f.position.z-r.pz)*r.dx-(f.position.x-r.px)*r.dz)<r.width/2;
  }
  function assistNote() {
    assistOff=false;noted=true;
    return $t('Destekli uçuş kapalı. Kalkışta istersen üstteki düğmeyle aç.');
  }
  function offerAssist(dt) {
    // After a landing the aircraft first has to leave that runway.
    if(landed && !world.isOnRunway?.(f.position.x,f.position.z))landed=false;
    if(!f.onGround || f.resets!==seen)noted=false;
    if(trip || !f.onGround || f.assist?.on || f.resets!==seen)assistOff=false;
    if(!assistOff)return;
    lined=linedUp() ? lined+dt : 0;
    // The handover message stays readable first, and so does any other. One
    // that ends while the game is paused (dt 0) is no reason to speak there.
    if(dt && lined>4 && !hud.talking)tell(assistNote());
  }
  function forgetReturn() {
    retireNotice();
    if(!suspended)return;
    suspended.allocator.release(suspended.trip.stop);
    suspended=null;
    panel.returnToRunway();
  }
  function checkReturn() {
    const apt=nearby(world,f);
    const same=apt===suspended.field || (apt?.gate && apt.gate===suspended.field.gate);
    const reason=state.view!==f || !same ? $t('Meydan değişti. J ile taksi yolunu kontrol et.') : suspended.ticket.inspect();
    if(!reason)return true;
    forgetReturn();
    if(f.onGround && !f.crashed && !f.ditched && f.resets===seen)tell(reason);
    return false;
  }
  function rejoin() {
    if(!suspended || trip || !checkReturn())return;
    const keys=controls(),brake=keys.kb?'B':keys.label('brake');
    if(needsStop())
      return manualNotice($t`Gazı kes. ${brake} ile dur. ${keys.kb ? $t`${SERVICE_KEY} ile taksiye dön, ${ATC_KEY} ile izin iste.` : $t('Otomatik taksiye dön ve izin iste.')}`,true);
    if(f.engines.some(e=>e.fire || e.failed || e.out))
      return manualNotice($t('Taksiye dönmeden iki motoru da kontrol et.'));
    if(!f.parkingBrake && f.command('ground',{op:'brake',value:1})===false)
      return manualNotice($t('Park freni uygulanamadı. Kontrol sende.'));
    // A deliberate hand-back at rest. Restore only the same taxi driver
    // and its current leg. Never restore a Tower or Ground clearance.
    ({trip,field,allocator}=suspended);
    trip.rejoin(suspended.ticket);
    retireNotice();
    suspended=null;
    manualTaxi=false;
    if(f.assist?.on){restoreAssist=true;f.setAssist(false);}
    input.setThrottle(0);
    atc.reset();
    atc.update(trip,0);
    setBay(field,trip.stop);
    panel.begin(field,trip.stop,cabAt(field,trip.stop),destination);
    panel.update(trip,f);
    useControls(api);
    onService?.(trip.phase);
  }

  function finish(show = true, completed = false) {
    forgetReturn();
    atc.reset();
    arrival=null;
    manualTaxi = false;
    if (trip) {
      onService?.(completed ? 'done' : 'cancel');
      useControls(null);
      director.end();
      const ticket=show && trip.manual && !trip.aborting && !state.leaving && f.resets===seen &&
        departureReturn(trip,f,world);
      if(ticket)suspended={ticket,trip,field,allocator};
      else allocator.release(trip.stop);
      if(!field.gate)setBay(null,null);
      // A call taken back before a departure leaves no arrow behind.
      if(called)arrived();
      // On a runway assisted flight takes a push above 12% throttle as the
      // take-off. A jet handed back while it rolls stays without it: the
      // pilot taxis on, and decides at the runway (offerAssist).
      const rolling=f.onGround && f.resets===seen && (f.throttle>.05 || f.groundSpeed>.25 || f.reverserCmd);
      manualTaxi = !!trip.manual || rolling;
      if (restoreAssist && !manualTaxi && state.settings?.assist !== false) f.setAssist(true);
      // The setting, not the last trip, says what the player wants: a second
      // service after a taxi by hand already found the assist off.
      assistOff=!noted && !!state.settings?.assist && !f.assist?.on;
      lined=0;
      if (trip.reason) {
        if (trip.manual) handover(manualHint());
        else tell(trip.reason);
      }
      field = allocator = trip = null;
    }
    panel.reset(show && f.onGround && !f.crashed && !f.ditched && !!nearby(world,f));
    if(suspended && checkReturn())panel.returnToRunway(suspended.ticket.id);
  }

  function request(icao, aircraft, start, load) {
    if (busy() || trip || callBlocked()) return false;
    const id = typeof aircraft === 'string' ? aircraft : aircraft?.id;
    // Both the free-flight id and the landing card's short aircraft name.
    if (typeof id !== 'string' || typeof icao !== 'string') return false;
    const names = [f.spec.id, f.spec.name, f.spec.name.replace(/^(Airbus|Boeing) /, '')];
    if (!names.some((name) => name.toLowerCase() === id.toLowerCase())) return false;
    const apt = nearby(world, f);
    if (!apt || apt.meta.icao !== icao.toUpperCase() || !apt.ground) return false;
    const stands = createStandAllocator(apt.meta);
    const stop = stands.reserve(f.spec, { from: f.position, back: PUSH + 3, clear: (s) =>
      (!start || (start === 'remote' ? s.cls === 'remote' : start === s.ref)) && clearStrip(apt, world, f.spec, s, PUSH + 3) });
    if (!stop) return false;
    const canTow = (p, back) => stands.clearForTow(stop, f.spec, p, back) && clearStrip(apt, world, f.spec, p, back);
    let native;
    // A planned gate can nominate a departure. Preserve a runway spawn's
    // end too, but reject routes needing an unapproved crossing.
    const dist=r=>Math.hypot(stop.x-r.x,stop.z-r.z);
    let nav;
    function navigation() {
      const airport=airportAt(world,apt.meta.icao);
      if(nav && nav.data===airport?.runways)return nav;
      const strips=taxiStrips(airport);
      const ends=strips.filter(r=>r.departure!==false && r.length>=2300 && r.width>=(f.spec.id==='a350'?45:30) && Number.isFinite(dist(r)));
      const assigned=ends.find(r=>state.spawn?.id==='WORLD-'+r.airport+'-'+r.ident ||
        (!world.departureRunway?.provisional && r.airport===world.departureRunway?.airport &&
          r.ident===world.departureRunway.ident));
      const target=assigned ? {...assigned,assigned:true} : ends.sort((a,b)=>dist(a)-dist(b))[0];
      return nav={data:airport?.runways,strips,assigned,target};
    }
    const lines = () => {
      if(apt.provisional)return [];
      if(!apt.gate && world.region?.originUTM && world.region.crs && !native) {
        const grid=regionalGrid(world.region);
        native=taxiNetwork(apt.meta.icao,(lon,lat)=>{
          const q=grid.position({lon,lat});
          return [q.x,-q.z];
        });
      }
      return apt.taxiPaths?.() || native || [];
    };
    const follow=(lane,paths,strips)=>({
      lane,driver:taxiDriver(f,lane,world,()=>navigation().strips===strips && lines()===paths),
    });
    const prepareHold = route => {
      // Reduced-distance departures are tested only through the game's
      // typical load. Keep heavier or unknown loads on a full-length path.
      if(route.intersection && !(f.mass>=f.spec.mass.empty &&
          f.mass<=Math.min(f.spec.mass.typical,f.spec.mass.mtow)))return null;
      return departureHold(route,apt,f.spec);
    };
    const planDeparture = exit => {
      const {strips,assigned}=navigation(),paths=lines();
      const lane=planTaxi(paths,exit,strips,f.spec,assigned?.ident,prepareHold);
      if(!lane)return null;
      const r=lane.end;
      if(world.terrain?.fields) {
        world.departureRunway={...r,x:r.px,z:r.pz,heading:r.course,headingTrue:r.course*180/Math.PI};
        state.onDepartureRunway?.(world.departureRunway);
      }
      return follow(lane,paths,strips);
    };
    const free=pose=>stands.clearForTow(stop,f.spec,pose,0);
    const usable=path=>clearTowPath(apt,world,f.spec,path,free);
    const watchTow=path=>monitorTow(apt,world,f.spec,path,free,f);
    const planInbound = nose => {
      const paths=lines(),{strips}=navigation();
      // Check the whole stand turn in reverse before letting the driver
      // follow it forward. No tractor movement or position reset on arrival.
      const approaches=towOptions(stop,f.spec,paths,null,{inbound:true});
      const choose=options=>planArrival(paths,nose,strips,f.spec,options,apt);
      let lane=choose(approaches);
      // A7 alone has more than twenty feasible arcs. Sweep the selected
      // path first. Search the other clear options only if it is obstructed.
      if(lane && !usable(lane.leadIn)) {
        const blocked=lane.leadIn;
        lane=choose(approaches.filter(p=>p!==blocked && usable(p)));
      }
      if(!lane) {
        const aligned=alignedEntries(stop,f.spec,paths,apt);
        if(aligned.length)lane=choose(aligned.filter(usable));
      }
      return lane && follow(lane,paths,strips);
    };
    const planTow = p => {
      const paths=lines(),{target,strips,assigned}=navigation();
      const options=towOptions(p,f.spec,paths,target);
      return choosePushback(options,usable,{apt,stop:p,paths,strips,spec:f.spec,requested:assigned?.ident,prepare:prepareHold});
    };
    const cab=cabAt(apt,stop);
    if (start) {
      // Explicit loopback development start only. A gate request never moves the aircraft.
      f.reset({ ...atStand(stop, -stop.nose - 32), heading: stop.h * Math.PI / 180 }, world);
      input.setThrottle(0);
    }
    forgetReturn();
    allocator = stands; field = apt;
    called=!inbound;
    guideIn(apt,true);
    // Keep an existing departure plan including its climb and cruise altitude.
    // A lone approach hundreds of miles away is not a departure route.
    destination = world.terrain?.fields || !state.navRoute ? null : nextRunway(world, f, apt.meta.icao);
    trip = turnaround(f, stop, { unlimited: state.fuelUnlimited, canTow, planTow, watchTow, planDeparture, planInbound, manifest, load, easeThrottle });
    // Query late-streamed paths again when the pilot stops. Synthetic
    // parking pads do not imply a surveyed route to a runway.
    trip.canPlanIn=()=>!load && !start && navigation().strips.length>0 && lines().length>0;
    trip.icao=apt.meta.icao;
    // The landing card clears its score after this synchronous handover.
    trip.arrival=!load && !!state.landing?.last?.onRunway;
    atc.update(trip,0);
    if(arrival && !load && !start && !lines().length){
      const {strips}=navigation();
      atc.observeExit(trip,arrival,strips,()=>navigation().strips===strips && !lines().length);
    }
    arrival=null;
    if (apt.gate && f.parkingBrake && trip.guide.ready) {
      trip.act('next');
      if(load)trip.act('next');
      arrived();
    }
    seen = f.resets;
    told = false;
    restoreAssist = !!f.assist?.on;
    if (restoreAssist) f.setAssist(false);   // the ground crew and the taxi driver move the lever
    setBay(apt,stop);
    panel.begin(apt, stop, cab, destination);
    panel.update(trip, f);
    useControls(api);
    onService?.(trip.phase);
    return true;
  }
  function call(start) {
    if (busy()) return;
    const reason = callBlocked();
    if (reason) return tell(reason);
    const apt = nearby(world, f);
    if (!request(apt?.meta.icao, f.spec.id, start)) tell($t('Uygun ve boş park yeri bulunamadı.'));
  }
  function act(action) {
    if (busy()) return;
    if (action === 'call') return call();
    if (action === 'rejoin') return rejoin();
    if (!trip) return;
    if (action === 'end') {
      if (canEndAtGate(trip, f)) goToMenu();
      return;
    }
    if (action === 'watch') { director.toggle(); return; }
    // The previous button can still be on screen when a brake or coupling changes.
    if (action !== 'cancel' && serviceHold(trip, f)) { panel.update(trip, f); return; }
    if (action === 'throttle' && trip.phase === 'taxi') { input.setThrottle(taxiKey(f) / 10); return; }
    const freeTaxi = action === 'next' && trip.phase === 'route';
    if (action === 'route' && trip.phase === 'route' && destination) {
      planNext(state, destination);
      tell($t`${destination.name} rotası hazır. Taksi kontrolü sende. J ile haritayı aç.`);
      action = 'next';
    }
    if (atc.intercept(trip,action)) { panel.update(trip,f);return; }
    const phase = trip.phase;
    const warning = trip.driver?.blocked ? $t('Yolu kontrol et.') :
      trip.atc && !trip.atc.cleared ? $t('Henüz izin yok.') :
      phase==='holdShort' || phase==='lineUp' ? $t('Kalkış izni yok.') : '';
    const hint=action==='manual' ? manualHint() : '';
    if(action==='manual') easeThrottle();
    if(action==='depart') input.setThrottle(0);
    trip.act(action);
    if(trip.phase==='parked')arrived();
    atc.update(trip,0);
    if (trip.phase === 'done') {
      finish(action!=='depart', action==='manual' || action==='depart' || (phase==='route' && action==='next'));
      if(action==='manual' || freeTaxi) handover([warning,hint].filter(Boolean).join(' '));
      if(action==='depart') {
        const keys = controls();
        const note=linedUp() && assistNote();
        tell($t`Kalkış iznin var. Kontrol sende. ${keys.touch ? $t('Gazı artırınca') : $t`${keys.label('thrUp')} ile gaz verince`} park freni çözülür.`+(note ? ' '+note : ''),note ? 6000 : 3200);
      }
    }
    else {
      if(action==='manual') handover(trip.manualGuide ? '' : warning || $t('Hareket için izin yok.'));
      if (phase !== trip.phase) onService?.(trip.phase);
      panel.update(trip, f);
    }
  }
  const api = {
    label(icao, live = false) {
      const apt=nearby(world,f);
      if(!apt || apt.bare || apt.meta.icao!==icao || trip || f.engines.some(e=>e.fire||e.failed)) return null;
      const stop=createStandAllocator(apt.meta).reserve(f.spec,{from:f.position,back:PUSH+3,clear:s=>clearStrip(apt,world,f.spec,s,PUSH+3)});
      if (!stop) return null;
      // One stand search per result. The jet can still roll a few metres
      // behind the card, so update the distance from the current nose wheel.
      const prefix=(tr(apt.gate?.label) || ((stop.bridge?$t('Kapı '):$t('Park '))+stop.ref))+' · ';
      const read=()=>prefix+fmtInt(guidance(f,stop).distance)+' m';
      return live ? read : read();
    },
    frame,
    film(rig,camera){return director.film(rig,camera,trip,ramp?.actors);},
    prepareBay() {
      frame({},0);
      return ramp?.ready;
    },
    beginGate() {
      gatePending=false;
      if(trip)return;
      if(!state.gateLoad)return call();
      if(busy()){gatePending=true;return;}
      const apt=nearby(world,f);
      if(!request(apt?.meta.icao,f.spec.id,null,state.gateLoad)) {
        // No service slot. Keep the original flight plan flyable.
        state.gateLoad=null;
        f.reset(state.spawn,world,state.dispatch||{});
        tell($t('Park yeri kullanılamıyor. Uçak kalkış yüküyle hazır.'));
      }
    },
    get active() { return trip; },
    get taxiReturn() { return !!suspended; },
    get manualTaxi() { return manualTaxi && !trip && f.onGround && f.resets===seen; },
    // A late HUD attach or a change in Ayarlar must not give the takeoff
    // assist a taxi driver's throttle. Keep the preference for handover.
    deferAssist(view, enabled) {
      if (!trip || view !== f) return false;
      restoreAssist = enabled;
      return true;
    },
    reset() {
      guideIn(nearby(world,f),false);
      gatePending=false; finish(); setBay(null,null);timer=0;
    },
    control(inp, dt) {
      if (!trip) return inp;
      if (f.resets !== seen || state.view !== f) { finish(); return inp; }
      const current=nearby(world,f);
      // Rebuilding the navigation adapter need not evict the mounted gate.
      if (current!==field && !(field.gate && current?.gate===field.gate)) {
        const reason=$t('Park yeri artık kullanılamıyor. Taksi kontrolü sende.');
        // Keep the driver until it has braked, or the ramp until it has
        // disconnected. Returning the last auto throttle here keeps rolling.
        if (['taxiIn','taxiOut','lineUp'].includes(trip.phase)) {
          trip.driver.pause($t('Park yeri artık kullanılamıyor'),true);
        } else if (trip.tug || trip.dock || trip.carts || trip.tanker) {
          trip.act('cancel');
        } else {
          trip.cancel(reason);
          finish(false);
          setBay(null,null);
          return inp;
        }
      }
      const {phase, bags} = trip;
      const out = trip.control(inp, dt);
      if (trip.eased && !told) {
        told = true;
        tell($t('Durma çizgisine yaklaştın. Durma desteği gazı kısıp fren yapıyor.'));
      }
      if (trip.phase === 'done') finish(true, !trip.aborting && !trip.reason);
      else {
        if (phase !== trip.phase) {
          if(trip.phase==='route') director.end();
          if(trip.phase==='parked')arrived();
          atc.update(trip,0);
          onService?.(trip.phase);
        }
        redraw -= dt;
        // A case crossing the sill changes dry weight on this simulation tick.
        // Show its count in the same frame, keeping routine updates at 10 Hz.
        if (redraw <= 0 || phase !== trip.phase || bags !== trip.bags) {
          panel.update(trip, f);
          redraw = 0.1;
        }
      }
      return out;
    },
  };

  window.addEventListener('irtifa:gate-request', (e) => {
    if (!e.cancelable || e.defaultPrevented || !e.detail) return;
    if (request(e.detail.icao, e.detail.aircraft)) e.preventDefault();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F8' && e.code !== ATC_KEY && e.code !== SERVICE_KEY) return;
    if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing ||
        e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || busy()) return;
    if (e.code === ATC_KEY || e.code === SERVICE_KEY) {
      if (e.code === SERVICE_KEY ? panel.service() : trip && panel.transmit()) e.preventDefault();
      return;
    }
    e.preventDefault();
    if (trip) panel.toggle(); else call();
  });
  f.on('nav', e => { if(e.type==='unstable'||e.type==='hold')atc.goAround(); });
  f.on('assist', e => { if(e.type==='goAround')atc.goAround(); });
  f.on('takeoff', info => { finish(false); atc.announce(false,info); });
  f.on('crash', () => finish(false));
  f.on('touchdown', info => {
    landed=true;
    guideIn(nearby(world,f),!(info?.ditched || info?.belly));
    if(trip)return;
    arrival=atc.announce(true,info);
    queueMicrotask(() => {
      if(!trip && f.onGround && !f.crashed && !f.ditched)panel.reset(!!nearby(world,f));
    });
  });
  finish();
  if (atGate) call();
  if (demo && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) call(demo);
  return api;
}
