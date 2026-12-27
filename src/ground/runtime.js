import { worldApron } from './world-apron.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { atStand, createStandAllocator } from './stands.js';
import { clearStrip, PUSH } from './guidance.js';
import { turnaround } from './turnaround.js';
import { createGroundPanel } from './panel.js';
import { cabPosition, createRamp } from './ramp.js';

const adapters = new WeakMap();
function nearby(world, f) {
  let best = null, distance = Infinity;
  let airports=world.layers.find((l) => l.airports)?.airports;
  if (world.terrain?.fields) {
    let cache=adapters.get(world);
    if(cache?.spec!==f.spec) {
      const list=world.terrain.fields.map(field=>{
        const airport=world.runways.airports.find(a=>a.icao===field.gate?.icao);
        return airport && worldApron(field,airport,world.terrain.object,f.spec);
      }).filter(Boolean);
      adapters.set(world,cache={spec:f.spec,list});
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
  const tell = (s) => hud.showMessage(s, 3200);
  let trip = null, field, allocator, ramp, destination, restoreAssist, seen, redraw = 0;
  const busy = () => !state.readyAt || state.paused || state.halted || state.leaving || state.helpVisible || state.navMap.isOpen ||
    state.landing?.ending || state.mission || state.duel || state.view !== f || !f.onGround || f.crashed || f.ditched || f.spec.category !== 'airliner';

  function finish(show = true, completed = false) {
    if (trip) {
      onService?.(completed ? 'done' : 'cancel');
      useControls(null);
      allocator.release(trip.stop);
      ramp.dispose();
      if (restoreAssist && state.settings?.assist !== false) f.setAssist(true);
      if (trip.reason) tell(trip.reason);
      field = allocator = ramp = trip = null;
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
    const cab = apt.cab || cabPosition(apt.meta, stop);
    if (start) {
      // Explicit loopback development start only. A gate request never moves the aircraft.
      f.reset({ ...atStand(stop, -stop.nose - 32), heading: stop.h * Math.PI / 180 }, world);
      input.setThrottle(0);
    }
    allocator = stands; field = apt;
    // Keep an existing departure plan including its climb and cruise altitude.
    // A lone approach hundreds of miles away is not a departure route.
    destination = world.terrain?.fields ? null : nextRunway(world, f, apt.meta.icao);
    trip = turnaround(f, stop, { unlimited: state.fuelUnlimited, canTow, manifest });
    if (apt.gate && f.parkingBrake && trip.guide.ready) trip.act('next');
    seen = f.resets;
    restoreAssist = !!f.assist?.on;
    if (restoreAssist) f.setAssist(false);   // a small throttle input must not command takeoff power
    ramp = createRamp({ scene, loader, world, spec:f.spec }, stop, cab);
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
    if (action === 'throttle' && trip.phase === 'taxi') { input.setThrottle(0.2); return; }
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
    get active() { return trip; },
    reset() { finish(); },
    control(inp, dt) {
      if (!trip) return inp;
      if (f.resets !== seen || state.view !== f) { finish(); return inp; }
      if (nearby(world, f) !== field) { trip.cancel(); finish(false); return inp; }
      const phase = trip.phase;
      const out = trip.control(inp, dt);
      if (trip.phase === 'done') finish();
      else {
        if (phase !== trip.phase) onService?.(trip.phase);
        ramp.update(trip, f);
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
    if (trip) act('cancel'); else call();
  });
  f.on('takeoff', () => finish(false));
  f.on('crash', () => finish(false));
  f.on('touchdown', () => queueMicrotask(() => { if (!trip) finish(); }));
  finish();
  if (atGate) call();
  if (demo && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) call(demo);
  return api;
}
