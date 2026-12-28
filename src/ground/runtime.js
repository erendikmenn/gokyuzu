import { serviceCamera } from './ramp-view.js';
import { worldApron } from './world-apron.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { atStand, createStandAllocator } from './stands.js';
import { taxiNetwork, towOptions } from './tow-path.js';
import { regionalGrid } from '../maps/world/region-grid.js';
import { clearStrip, clearTowPath, guidance, PUSH, taxiKey } from './guidance.js';
import { turnaround } from './turnaround.js';
import { createGroundPanel } from './panel.js';
import { cabPosition, createRamp } from './ramp.js';

const adapters = new WeakMap();
function nearby(world, f) {
  let best = null, distance = Infinity;
  let airports=world.layers.find((l) => l.airports)?.airports;
  if (world.terrain?.fields) {
    let cache=adapters.get(world);
    if(cache?.spec!==f.spec || cache.nearby!==world.runways.nearby) {
      const list=world.terrain.fields.map(field=>{
        const previous=cache?.spec===f.spec && cache.list.find(a=>a.gate===field.gate);
        if(previous)return previous;
        const airport=world.runways.airports.find(a=>a.icao===field.gate?.icao) ||
          world.runways.nearby?.find(a=>a.icao===field.gate?.icao);
        return airport && worldApron(field,airport,world.terrain.object,f.spec);
      }).filter(Boolean);
      adapters.set(world,cache={spec:f.spec,list,nearby:world.runways.nearby});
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
  const panel = createGroundPanel(hud, act);
  const director=serviceCamera(world,f.spec.id,panel);
  const tell = (s) => hud.showMessage(s, 3200);
  let trip = null, field, allocator, ramp, destination, restoreAssist, seen, redraw = 0;
  let bay, berth, bridge, timer = 0;
  const cabAt=(apt,stop)=>apt.gate ? apt.cab : cabPosition(apt.meta,stop);
  function setBay(apt,stop) {
    if (bay===apt && berth?.ref===stop?.ref) return;
    ramp?.dispose();
    bay=apt; berth=stop; bridge=apt ? cabAt(apt,stop) : null;
    ramp=apt ? createRamp({scene,loader,world,spec:f.spec},stop,bridge) : null;
  }

  // Independent of the F8 panel. Prepare the assigned stand and its parked
  // vehicles on approach, keep them resident through taxi and disconnection.
  function frame(vis,dt) {
    if(!trip && (timer-=dt)<=0) {
      timer=.5;
      const apt=nearby(world,f);
      const close=apt?.gate && Math.hypot(f.position.x-apt.gate.x,f.position.z-apt.gate.z)<(bay===apt?3700:3000);
      if(!close) setBay(null,null);
      else if(apt!==bay) {
        const stop=createStandAllocator(apt.meta).reserve(f.spec);
        if(stop)setBay(apt,stop);
      }
    }
    if(!ramp)return;
    if(bay.gate && bridge!==bay.cab && (!trip || ['taxi','parked','rundown','connect'].includes(trip.phase))) {
      bridge=bay.cab;
      ramp.setCab?.(bridge);
      if(trip)panel.setCab(bridge);
    }
    if(trip){
      trip.guide=guidance(f,trip.stop);
      if (trip.phase==='towing') {vis.steer=trip.towAngle;vis.wheelSpeed=-trip.towSpeed;}
      if (f.spec.id==='a350') vis.doors={
        '1L':Number(trip.dock===1 && trip.phase!=='disconnect'),
        AFT:Number(trip.carts>.44 && trip.phase!=='disconnect')
      };
    } else if(f.spec.id==='a350')vis.doors=0;
    ramp.update(trip,f,dt);
  }
  const busy = () => !state.readyAt || state.paused || state.halted || state.leaving || state.helpVisible || state.navMap.isOpen ||
    state.landing?.ending || state.mission || state.duel || state.view !== f || !f.onGround || f.crashed || f.ditched || f.spec.category !== 'airliner';

  function finish(show = true, completed = false) {
    if (trip) {
      onService?.(completed ? 'done' : 'cancel');
      useControls(null);
      director.end();
      allocator.release(trip.stop);
      if(!field.gate)setBay(null,null);
      if (restoreAssist && state.settings?.assist !== false) f.setAssist(true);
      if (trip.reason) tell(trip.reason);
      field = allocator = trip = null;
    }
    panel.reset(show && f.onGround && !f.crashed && !f.ditched && !!nearby(world, f));
  }

  function request(icao, aircraft, start) {
    if (busy() || trip) return false;
    const id = typeof aircraft === 'string' ? aircraft : aircraft?.id;
    // Both the free-flight id and the landing card's short aircraft name.
    if (typeof id !== 'string' || typeof icao !== 'string') return false;
    const names = [f.spec.id, f.spec.name, f.spec.name.replace(/^(Airbus|Boeing) /, '')];
    if (!names.some((name) => name.toLowerCase() === id.toLowerCase())) return false;
    const apt = nearby(world, f);
    if (!apt || apt.meta.icao !== icao.toUpperCase() || !apt.ground || f.engines.some((e) => e.fire || e.failed)) return false;
    const stands = createStandAllocator(apt.meta);
    const stop = stands.reserve(f.spec, { from: f.position, back: PUSH + 3, clear: (s) =>
      (!start || (start === 'remote' ? s.cls === 'remote' : start === s.ref)) && clearStrip(apt, world, f.spec, s, PUSH + 3) });
    if (!stop) return false;
    const canTow = (p, back) => stands.clearForTow(stop, f.spec, p, back) && clearStrip(apt, world, f.spec, p, back);
    let native;
    // A gate start has no assigned departure. Use the nearest suitable
    // threshold as a tie-breaker only. A runway spawn retains its own end.
    const dist=r=>Math.hypot(stop.x-r.x,stop.z-r.z);
    const ends=runwayEnds(world.runways).filter(r=>r.airport===apt.meta.icao &&
      r.length>=2300 && r.width>=(f.spec.id==='a350'?45:30) && Number.isFinite(dist(r)));
    const assigned=ends.find(r=>state.spawn?.id==='WORLD-'+r.airport+'-'+r.ident);
    const target=assigned ? {...assigned,assigned:true} :
      ends.sort((a,b)=>dist(a)-dist(b))[0];
    const planTow = p => {
      if(!apt.gate && world.region?.originUTM && !native) {
        const grid=regionalGrid(world.region);
        native=taxiNetwork(apt.meta.icao,(lon,lat)=>{
          const q=grid.position({lon,lat});
          return [q.x,-q.z];
        },stop);
      }
      const paths=apt.taxiPaths?.() || native || [];
      const free=pose=>stands.clearForTow(stop,f.spec,pose,0);
      const options=towOptions(p,f.spec,paths,target);
      const usable=path=>clearTowPath(apt,world,f.spec,path,free);
      const first=options.find(usable);
      if(!first)return;
      const other=options.find(o=>Math.cos((o.exit.h-first.exit.h)*Math.PI/180)<-.5 &&
        o.run>=Math.min(180,first.run) && usable(o));
      return other ? [first,other] : first;
    };
    const cab=cabAt(apt,stop);
    if (start) {
      // Explicit loopback development start only. A gate request never moves the aircraft.
      f.reset({ ...atStand(stop, -stop.nose - 32), heading: stop.h * Math.PI / 180 }, world);
      input.setThrottle(0);
    }
    allocator = stands; field = apt;
    // Keep an existing departure plan including its climb and cruise altitude.
    // A lone approach hundreds of miles away is not a departure route.
    destination = world.terrain?.fields ? null : nextRunway(world, f, apt.meta.icao);
    trip = turnaround(f, stop, { unlimited: state.fuelUnlimited, canTow, planTow, manifest });
    if (apt.gate && f.parkingBrake && trip.guide.ready) trip.act('next');
    seen = f.resets;
    restoreAssist = !!f.assist?.on;
    if (restoreAssist) f.setAssist(false);   // a small throttle input must not command takeoff power
    setBay(apt,stop);
    panel.begin(apt, stop, cab, destination);
    panel.update(trip, f);
    useControls(api);
    onService?.(trip.phase);
    return true;
  }
  function call(start) {
    if (busy()) return;
    if (state.landing?.awaitingResult) return tell('Yer hizmetleri için iniş sonucunu bekle.');
    const apt = nearby(world, f);
    if (!request(apt?.meta.icao, f.spec.id, start)) tell('Uygun ve boş park yeri bulunamadı.');
  }
  function act(action) {
    if (busy()) return;
    if (action === 'call') return call();
    if (!trip) return;
    if (action === 'watch') { director.toggle(); return; }
    if (action === 'throttle' && trip.phase === 'taxi') { input.setThrottle(taxiKey(f) / 10); return; }
    if (action === 'route' && trip.phase === 'route' && destination) {
      planNext(state, destination);
      tell(destination.name + ' rotası hazır. J ile haritayı aç.');
      action = 'next';
    }
    const phase = trip.phase;
    trip.act(action);
    if (trip.phase === 'done') finish(true, phase === 'route' && action === 'next');
    else {
      if (phase !== trip.phase) onService?.(trip.phase);
      panel.update(trip, f);
    }
  }
  const api = {
    label(icao) {
      const apt=nearby(world,f);
      if(!apt || apt.meta.icao!==icao || trip || f.engines.some(e=>e.fire||e.failed)) return null;
      const stop=createStandAllocator(apt.meta).reserve(f.spec,{from:f.position,back:PUSH+3,clear:s=>clearStrip(apt,world,f.spec,s,PUSH+3)});
      if (!stop) return null;
      return (apt.gate?.label || ((stop.bridge?'Kapı ':'Park ')+stop.ref))+' · '+Math.round(Math.hypot(stop.x-f.position.x,stop.z-f.position.z))+' m';
    },
    frame,
    film(rig,camera){return director.film(rig,camera,trip,ramp?.actors);},
    prepareBay() {
      frame({},0);
      return ramp?.ready;
    },
    beginGate() { if (!trip) call(); },
    get active() { return trip; },
    reset() { finish(); setBay(null,null);timer=0; },
    control(inp, dt) {
      if (!trip) return inp;
      if (f.resets !== seen || state.view !== f) { finish(); return inp; }
      if (nearby(world, f) !== field) { trip.cancel(); finish(false); return inp; }
      const phase = trip.phase;
      const out = trip.control(inp, dt);
      if (trip.phase === 'done') finish(true, !trip.aborting && !trip.reason);
      else {
        if (phase !== trip.phase) onService?.(trip.phase);
        redraw -= dt;
        if (redraw <= 0 || phase !== trip.phase) { panel.update(trip, f); redraw = 0.1; }
      }
      return out;
    },
  };

  window.addEventListener('irtifa:gate-request', (e) => {
    if (!e.cancelable || e.defaultPrevented || !e.detail) return;
    if (request(e.detail.icao, e.detail.aircraft)) e.preventDefault();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F8' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || busy()) return;
    e.preventDefault();
    if (trip) panel.toggle(); else call();
  });
  f.on('takeoff', () => finish(false));
  f.on('crash', () => finish(false));
  f.on('touchdown', () => queueMicrotask(() => { if (!trip) finish(); }));
  finish();
  if (atGate) call();
  if (demo && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) call(demo);
  return api;
}
