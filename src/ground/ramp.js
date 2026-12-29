import * as THREE from 'three';
import { airportFiles, LAYERS } from '../world-sf/airports_ground.js';
import { equipment, markings } from './ramp-equipment.js';
import { serviceRoads, serviceMounts, towVehicle, ease, rad } from './ramp-traffic.js';
import { vehicle } from './ramp-vehicles.js';

const ROOT = new URL('../../', import.meta.url).href;
export { cabPosition } from './stands.js';
const atGate = new Set(['parked','rundown','connect','docking','unload','unloading','empty',
  'refuel','load','loading','loaded','disconnect','hook','push','towing','unhook','start','starting','route']);

// Flight physics uses the runway datum. Roll the vehicles on the visible
// pavement instead. Regional aprons are draped above that datum, World apron
// polygons sit just below it (mappedSurfaces in game-airfield.js).
function apronLevels(world, stop) {
  const field = world.terrain?.fields?.find(({gate}) =>
    gate && gate.id === stop.ref && Math.hypot(gate.x-stop.x,gate.z-stop.z)<80);
  // The opaque stop bar sits on game-gate-sign's separate lead-in plane.
  // On regional fields its parent follows the terrain at +16 cm.
  if (field) return {
    pavement:field.regional ? LAYERS.apron.off : -.065,
    paint:(field.regional ? .16 : 0)-.018,
    origin:field.gate.stop,
  };
  const airport = world.layers?.find(l=>l.airports)?.airports.find(({meta}) =>
    Math.hypot(meta.origin[0]-stop.x,meta.origin[1]-stop.z) <= (meta.radius || 3000));
  return {pavement:airport ? (airport.meta.fitted ? LAYERS.apron.near : LAYERS.apron.off) : 0};
}

/** The stand owns the vehicles, even before taxi-in and after the trip. */
export function createRamp({ scene, loader, world, spec, pause = null }, stop, cab) {
  const root = new THREE.Group();
  root.name = 'ground-ops';
  root.visible = !pause;   // no individual vehicle can appear at the origin between frames
  scene.add(root);
  // A World arrival may be thousands of kilometres from the map origin.
  // Keep all Float32 instance translations and hose vertices near the stand.
  // The camera, terrain, roads and whole vehicle poses stay in world space.
  const bay = new THREE.Group();
  // While the prop library is in flight a zero-count batch or an
  // automatically selected LOD could still link shaders at the origin.
  // Reveal the stand only after the first complete parked pose.
  bay.visible = false;
  bay.position.set(stop.x,0,stop.z);
  root.add(bay);
  const relative = p => ({x:p.x-stop.x,z:p.z-stop.z,h:p.h});
  const height = p => world.getGroundHeight(p.x, p.z);
  const {pavement,paint=pavement,origin=stop} = apronLevels(world, stop);
  const stripeOrigin=relative(origin);
  const c=Math.cos(stop.h*rad), s=Math.sin(stop.h*rad);
  function leadIn(p){
    if(paint===pavement)return 0;
    const x=p.x-stripeOrigin.x,z=p.z-stripeOrigin.z,side=Math.abs(x*c+z*s),ahead=x*s-z*c;
    return (paint-pavement)*ease((1.2-side)/.8)*ease((.9-ahead)/.6);
  }
  // A chassis and its attachments share one terrain sample for this pose.
  // Clear between frames so newly streamed pavement can still settle.
  const levels=new Map();
  function apronHeight(p) {
    if(!levels.has(p))levels.set(p,height(p)+pavement);
    return levels.get(p);
  }
  const ground = (p, y) => new THREE.Vector3(p.x, world.getGroundHeight(p.x+stop.x,p.z+stop.z) + y, p.z);
  const here = p => ({ ...relative(p), y: apronHeight(p) });
  const roads = serviceRoads(stop, spec?.id);
  const { layout, bays } = roads;
  const contactNose=spec?.contacts?.find(p=>p.kind==='nose')?.position;
  const fittedPosition=new THREE.Vector3(), fittedRotation=new THREE.Quaternion();
  let fitted=false;
  // The camera needs the live cab, not the stand's nominal bridge. A
  // late terminal must leave the stair camera in place during service.
  const actors={get bridge(){return !useStairs && active() ? cab : null;}};
  const tow = towVehicle(bays.tug);
  const gear = equipment(bay, ground, spec?.id, pavement, spec);
  gear.lamps.apply(bay);
  let stripes;
  let disposed = false, stable = false, fleet, library, trip, signalling;
  let nose = stop, path = roads.approach(stop);
  let dock = 0, carts = 0, tanker = 0, tug = 0, coupled, occupied = false;
  let useStairs = false, stairTravel = 0, startFuel;

  // A terminal may stream in after the rest of the field. Do not swap a
  // connected staircase out from underneath the passenger door.
  const active = () => !!cab && cab.active?.() !== false;
  const hasTrain = () => !!fleet && fleet.train.every(Boolean);
  function chooseBridge() {
    const stairs = !active() || (useStairs && stairTravel > 0);
    if (stripes && stairs === useStairs) return;
    useStairs = stairs;
    if (stairs) fleet.stairs = vehicle(library, root, 'stairs_truck', apronHeight, gear.lamps);
    else {
      fleet.stairs?.dispose();
      fleet.stairs = null;
    }
    stripes?.dispose();
    const localBays=Object.fromEntries(Object.entries(bays).map(([name,p])=>[name,relative(p)]));
    stripes = markings(bay, relative(stop), localBays, stairs, ground);
    stable = false;
  }

  function update(t, f, dt = 1 / 60, ticket) {
    if (disposed) return;
    trip = t;
    if (fleet) chooseBridge();
    const taxi = t?.phase === 'taxi';
    stripes?.taxi(taxi);
    if (!fleet) return;
    // The truck's delivery register follows actual fuel, even on a
    // stationary frame. A paused or interrupted transfer cannot advance it.
    if(t?.phase!=='refuel')startFuel=undefined;
    else if(startFuel===undefined && Number.isFinite(f?.fuel))startFuel=f.fuel;
    fleet.tanker?.delivered(t?.fuelTarget>startFuel && Number.isFinite(f?.fuel)
      ? (f.fuel-startFuel)/(t.fuelTarget-startFuel) : 0);
    const signal = taxi ? (t.guide.ready || t.guide.left < .4 ? 'stop' : 'forward') : 'rest';
    // Avoid rebuilding all service equipment while waiting for pilot input,
    // including during a stationary refuel. The live tow and bags always tick.
    const loading = t?.phase === 'loading' || t?.phase === 'unloading';
    // During the first part of disconnect the trucks stand still while
    // the belt folds clear of the moving cargo hatch.
    const folding = t?.phase === 'disconnect' && t.carts > .78;
    // The pilot can wait for pushback clearance with the pin locked.
    // Preserve the last pose by value: guidance may reuse its point.
    const locked = t?.phase === 'push' && t.tug === 1 && t.guide?.p;
    const sameTug = locked ? coupled && Math.abs(coupled.x-locked.x)<.0005 &&
      Math.abs(coupled.z-locked.z)<.0005 && Math.abs(coupled.h-locked.h)<.002 &&
      coupled.angle===t.towAngle : !t?.tug && !tug;
    const serving=!!(dock || carts || tanker || t?.dock || t?.carts || t?.tanker);
    const follow=serving && contactNose && f?.position && f?.quaternion;
    const moved=follow && (!fitted || fittedPosition.distanceToSquared(f.position)>.000004 ||
      1-Math.abs(fittedRotation.dot(f.quaternion))>5e-10);
    const contact=atGate.has(t?.phase) && t.guide?.p;
    if (stable && !moved && !folding && !loading && sameTug && signalling === signal && occupied===!!contact &&
        dock === (t?.dock || 0) && carts === (t?.carts || 0) && tanker === (t?.tanker || 0) &&
        !tow.canResume(t,f,ticket)) return;
    levels.clear();
    occupied=!!contact;
    signalling = signal;
    if (!dock && !carts && !tanker && (t?.dock || t?.carts || t?.tanker)) {
      nose = { ...t.guide.p };
      path = roads.approach(nose);
    }
    // Cancellation can end the panel early. Run the return paths anyway.
    const previousDock = dock;
    dock = t ? t.dock || 0 : Math.max(0, dock - dt / 12);
    carts = t ? t.carts || 0 : Math.max(0, carts - dt / 12);
    tanker = t ? t.tanker || 0 : Math.max(0, tanker - dt / 10);
    tug = t ? t.tug || 0 : Math.max(0, tug - dt / 9);
    const tractor = tow(t || (tug ? { tug, phase: 'unhook' } : null), dt, f, ticket);
    const train = path.train(carts), truck = path.tanker(tanker);
    // Door, port and tow-eye heights use the aircraft datum.
    // The aircraft can move independently of the service train once all
    // doors are shut. Keep main gear beneath the body as the nose steers.
    const anchor=contact && !dock && !carts && !tanker ? contact : nose;
    const origin = { ...relative(anchor), y: height(anchor) };
    const mounts=follow ? serviceMounts(layout,contactNose,f,anchor,origin.y) : layout;
    if (follow) {
      fittedPosition.copy(f.position);
      fittedRotation.copy(f.quaternion);
    }
    fitted=!!follow;
    actors.tug=tractor.pose; actors.tanker=truck;
    fleet.tug?.move(tractor.pose);
    fleet.tanker?.move(truck);
    fleet.train.forEach((v, i) => v?.move(train[i]));
    gear.begin();
    if(contact)gear.aircraftContact(origin,layout,leadIn,fleet.tug && tractor.bar);
    gear.marshal(relative(stop), signal, tug, !t || t.phase==='unhook');
    if (useStairs && fleet.stairs) {
      // If the terminal went away mid-service, drive in from the bay.
      stairTravel = stairTravel === previousDock ? dock : Math.min(dock, stairTravel + dt / 12);
      const p = path.stairs(stairTravel);
      if (follow) {
        const k=ease(stairTravel/.88), h=nose.h*rad;
        const along=mounts.door[0]-layout.door[0], side=mounts.door[1]-layout.door[1];
        p.x+=k*(Math.sin(h)*along+Math.cos(h)*side);
        p.z+=k*(-Math.cos(h)*along+Math.sin(h)*side);
      }
      const base=here(p);
      const lift = 3.56 + (origin.y + mounts.door[2] - base.y - 3.56) * ease(stairTravel / .88);
      fleet.stairs.move(p, lift);
      gear.stairs(base, lift, stairTravel);
    } else if (active()) {
      gear.bridge({...relative(cab),floor:cab.floor}, origin, mounts.door, dock);
    }
    if (hasTrain()) gear.train(train.map(here), origin, mounts.hold, carts, t);
    if (fleet.tanker) gear.tanker(here(truck), origin, mounts.fuel, tanker);
    if (fleet.tug) gear.drawbar(here(tractor.pose), tractor.axis && relative(tractor.axis), layout, tractor.bar, leadIn);
    gear.finish();
    coupled = locked && { ...locked, angle:t.towAngle };
    stable = !loading && (!!locked || (!tug && !tractor.driving)) && (!fleet.stairs || stairTravel === dock);
  }

  // Use the same absolute cache key as airports_props.js. Begin loading on
  // stand allocation, never in response to a service or a panel action.
  // Building all five detailed rigs in the final decoder microtask
  // stalls short final. Keep a single owner for the incomplete fleet,
  // then publish it with its first pose, including a late bridge change.
  const forming = [];
  const ready = loader.loadGLTF(ROOT + airportFiles.props, pause ? {pause} : undefined).then(async ({ scene }) => {
    if (disposed) return;
    library = scene;
    for (const name of ['tug','fuel_truck','baggage_tractor','baggage_cart','baggage_cart']) {
      if (pause && !trip) await pause();
      if (disposed) return;
      forming.push(vehicle(library, root, name, apronHeight, gear.lamps, spec?.id));
    }
    if (pause && !trip) await pause();
    if (disposed) return;
    fleet = { tug: forming[0], tanker: forming[1], train: forming.slice(2) };
    forming.length = 0;
    if(hasTrain())gear.bindTrain(root.getObjectsByProperty('name','baggage_cart-close'));
    update(trip, null, 0);
    bay.visible = root.visible = true;
  }, error => console.warn('[ground] props', error.message));

  return {
    ready, update, actors,
    get cargoAccess() { return carts>.44 && hasTrain(); },
    get access() {
      if(!fleet)return 'missing';
      if(!useStairs && active())return dock===1?'bridge':'moving';
      if(!fleet.stairs)return 'missing';
      return stairTravel===1?'stairs':'moving';
    },
    setCab(next) { cab = next; stable = false; },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      stripes?.dispose();
      gear.dispose();
      for (const v of forming) v?.dispose();
      forming.length = 0;
      if (fleet) for (const v of [fleet.tug, fleet.tanker, fleet.stairs, ...fleet.train]) v?.dispose();
    },
  };
}
