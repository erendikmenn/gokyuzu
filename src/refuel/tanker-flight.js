// GÖK-01's flight: the same fixed-wing model the player's aircraft have, with KC-135R data (kc135-spec.js), its own
// autopilot, its own clock and its own flight plan. It never looks at the player: 310 kt indicated on a straight track,
// 25° turns where the map or the ground ends a leg, and after the refuelling the way home to a real runway: approach,
// autoland, taxi, stand, engines off.
//
//   const t = createTankerFlight({ world, runways, box, start: { x, z, altitude, heading } })
//   t.step(dt)                     dt: simulation seconds of the frame (the pose is interpolated to it exactly)
//   t.release(), t.recall()        refuelling is over: straight on, then home; and back on the track for another one
//   t.phase                        'track' | 'leaving' | 'return' | 'approach' | 'landing' | 'taxi' | 'parked'
//
// Two sub-steps of 1/120 s a frame: about 3 µs (tests/refuel-tanker.test.mjs prints it).
import { createFixedWingModel } from '../flight/fixedwing.js';
import { approachGeometry } from '../flight/fixedwing-autopilot.js';
import { tasFromCas } from '../flight/fixedwing-atmosphere.js';
import { createRoute } from '../nav/route.js';
import spec, { REFUEL_IAS } from './kc135-spec.js';
import { chooseBase, taxiRoute } from './bases.js';
import { createTaxi, taxiLine } from './taxi.js';
import { NOTICE, clearRun, planTurn, wrap } from './track.js';

const DEG = Math.PI / 180;
const CLEARANCE = 900;             // m over the ground on the track
const STRAIGHT_ON = 12;            // s more on its track after release() before it turns for home
const DESCENT_IAS = 250 * 0.514444;
const SPOOL = 14;                  // s: fans run down after shut-down
const [NOSE, MAIN] = spec.contacts.map((c) => c.position.z);

export function createTankerFlight({ world, runways, box, start, now = 0 }) {
  const m = createFixedWingModel(spec, { failureSeed: 1 });
  m.failures.random.setHost({ mode: 'off', hold: true });
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
  const base = chooseBase(runways, start.x, start.z);
  // The ground the model lands on. Far from the camera the terrain is a coarse stand-in, so the field's own elevation
  // carries the wheels there (it is the height the terrain is levelled to); near the camera it eases over to the live
  // ground that is drawn.
  let detailed = false, detail = 0;
  const onField = (x, z) => base && Math.hypot(x - base.x, z - base.z) < 4500;
  const own = {
    runways: base ? { airports: runways.airports.filter((a) => a.icao === base.icao) } : { airports: [] },
    getGroundHeight(x, z) {
      if (!onField(x, z)) return world.getGroundHeight(x, z);
      const flat = base.level(x, z), live = detail > 0 ? world.getGroundHeight(x, z) : flat;
      return Math.abs(live - flat) < 4 ? flat + (live - flat) * detail : flat;
    },
    getObstacleHeight: () => -Infinity,
    isWater: (x, z) => !onField(x, z) && !!world.isWater?.(x, z),
    isOnRunway: (x, z) => { if (!base) return false; const q = base.local(x, z); return Math.abs(q.s) < base.ref.length / 2 && Math.abs(q.o) < base.ref.width / 2; },
    runwayAt: () => null, hitTest: () => null,
  };
  const A = m.autopilot;
  const t = {
    model: m, spec, base, phase: 'track', time: now, position: m.position, quaternion: m.quaternion, velocity: m.velocity,
    turn: null,                    // { in: s until it starts, angle, heading } an announced turn, { left } while turning
    fan: 1, stand: null, end: null, taxi: null, parkedAt: null, run: 0,
    get heading() { return m.heading * DEG; },
    get ias() { return m.ias; },
    get turning() { return !!t.turn && !(t.turn.in > 0); },
    /** Terrain around the tanker is drawn in detail (the camera is near): the wheels then use it. */
    setDetailed(v) { detailed = v; },
    release, recall, step,
  };
  let look = 0, since = 0, alt = start.altitude, line = null, targetHdg = start.heading, speed = REFUEL_IAS, down = false, tryHome = 0;

  m.reset({ x: start.x, z: start.z, altitude: alt, heading: start.heading, speed: tasFromCas(REFUEL_IAS, alt) }, own,
    { gearDown: false, flapIndex: 0, approach: false });
  hold(start.heading);

  function hold(h) {
    if (!A.on) m.command('autopilot');
    A.heading = ((h / DEG) % 360 + 360) % 360; A.altitude = alt; A.speed = speed;
  }
  function ground(x, z) { const g = world.getGroundHeight(x, z); return Number.isFinite(g) ? g : 0; }

  /** Straight legs, announced turns, and height over the ground ahead. */
  function track(dt) {
    const p = m.position, v = Math.max(m.groundSpeed, 100);
    const turnAfter = (s) => planTurn({ x: p.x + Math.sin(targetHdg) * v * s, z: p.z - Math.cos(targetHdg) * v * s, heading: targetHdg, speed: v },
      box, (x, z) => ground(x, z) + CLEARANCE * 0.6 > alt);
    look -= dt;
    if (look <= 0) {
      look = 1;
      let top = -Infinity;
      for (let s = 0; s <= 24000; s += 800) top = Math.max(top, ground(p.x + Math.sin(targetHdg) * s, p.z - Math.cos(targetHdg) * s));
      if (down) alt = Math.max(top + CLEARANCE, base.ref.elevation + 1000);
      else if (top + CLEARANCE > alt) alt = Math.min(top + CLEARANCE + 150, 9500);
      t.run = clearRun(p.x, p.z, targetHdg, box, 1000);
      if (!t.turn) {
        // the last moment from which a turn still fits the map (or this leg's end)
        const plan = turnAfter(NOTICE), later = turnAfter(NOTICE + 4);
        if (later.out > plan.out || t.run < v * (NOTICE + 1)) t.turn = { in: NOTICE, angle: plan.angle, heading: plan.heading, left: Math.abs(plan.angle) };
      }
    }
    const T = t.turn;
    if (T) {
      T.in -= dt;
      if (T.in <= 0) {
        // the autopilot turns the short way: long turns are given to it a quarter at a time
        const side = Math.sign(T.angle), now = m.heading * DEG;
        const left = side * wrap(T.heading - now);
        T.left = T.left > Math.PI * 0.75 ? Math.min(T.left, left < 0 ? left + Math.PI * 2 : left) : Math.max(left, 0);
        targetHdg = T.left > Math.PI / 2 ? now + side * Math.PI / 2 : T.heading;
        if (T.left < 0.5 * DEG) { targetHdg = T.heading; t.turn = null; look = 0; }
      }
    }
    hold(targetHdg);
  }

  function release() { if (t.phase === 'track') { t.phase = 'leaving'; since = 0; tryHome = 0; } }

  /** Another customer: back up to the track from where it is (false: too far into its landing). */
  function recall() {
    if (t.phase === 'track') return true;
    if (t.phase !== 'leaving' && t.phase !== 'return') return false;
    if (t.phase === 'return') { drop(); targetHdg = m.heading * DEG; t.turn = null; }
    t.phase = 'track'; down = false; speed = REFUEL_IAS; alt = Math.max(alt, start.altitude); look = 0;
    return true;
  }
  /** Leaves the approach route and cleans the aircraft up. */
  function drop() {
    m.setRoute(null);
    if (m.sys.gearHandleDown) m.command('gear');
    for (let i = m.sys.flapIndex; i > 0; i--) m.command('flapsUp');
    m.ap.reset();
  }

  /** The shorter way in of the runway's two directions (when one can be flown from here); the route is the tanker's own. */
  function goHome() {
    const p = m.position, v = m.velocity, trk = Math.atan2(v.x, -v.z);
    const env = { groundAt: (x, z) => (onField(x, z) ? base.level(x, z) : ground(x, z)), bounds: box };
    let best = null;
    for (const rw of base.ends) {
      const route = createRoute();
      route.setPosition(p.x, p.z, trk);
      if (!route.setApproach(rw, 'airliner', env)) continue;
      const first = route.waypoints[0], turn = Math.abs(wrap(Math.atan2(first.x - p.x, -(first.z - p.z)) - trk));
      const left = route.remaining();
      if (left < (p.y - first.alt) * 16 + 8000) continue;           // too high to get down on the way
      const way = left + turn * 6000;
      if (!best || way < best.way) best = { route, rw, way };
    }
    if (!best) return;
    // no higher over the entry point than the ground asks for: the glide path is then met from below
    const [first, next] = best.route.waypoints;
    if (first.kind === 'base') {
      let top = -Infinity;
      for (const [a, b] of [[p, first], [first, next]]) for (let k = 0; k <= 40; k++) top = Math.max(top, env.groundAt(a.x + (b.x - a.x) * k / 40, a.z + (b.z - a.z) * k / 40));
      first.alt = Math.max(next.alt, Math.min(first.alt, top + 300));
    }
    t.end = best.rw;
    m.setRoute(best.route);
    m.engageNav();
    t.phase = 'return'; t.turn = null;
  }

  function step(dt) {
    if (!(dt > 0)) return;
    t.time += dt; since += dt;
    const to = detailed ? 1 : 0, settled = detail === to;
    detail += Math.max(-dt * 0.4, Math.min(dt * 0.4, to - detail));
    switch (t.phase) {
      case 'track': track(dt); break;
      case 'leaving':
        track(dt);
        if (since > STRAIGHT_ON && base) {
          // descending on the same track until there is room for an approach from the present height
          if (!down) { down = true; look = 0; speed = DESCENT_IAS; }
          if ((tryHome -= dt) <= 0 && !t.turning) { tryHome = 2; goHome(); }
        }
        break;
      case 'return': if (m.sys.gearHandleDown) t.phase = 'approach'; break;
      case 'approach':
        if (m.wow) land();
        else if ((tryHome -= dt) <= 0) { tryHome = 1; if (unstable()) goAround(); }
        break;
      case 'landing': rollout(); break;
      case 'taxi': {
        const left = line.step(m, dt, inp);
        if (left === 0) { t.phase = 'parked'; t.parkedAt = t.time; inp.yaw = 0; inp.throttle = 0; inp.brake = 0.7; m.sys.parkingBrake = true; }
        break;
      }
      case 'parked':
        t.fan = Math.min(1, Math.max(0, 1 - (t.time - t.parkedAt - 4) / SPOOL)) ** 1.6;
        if (t.time - t.parkedAt > 3 && settled) return;       // chocks in: nothing moves any more
        break;
      default:
    }
    for (let left = dt; left > 0; left -= 0.25) m.step(Math.min(left, 0.25), inp, own);      // (the model takes 0.25 s at most)
  }

  /** Still high or off the centreline close in: not a landing. */
  function unstable() {
    const g = approachGeometry(t.end, m.position.x, m.position.z);
    return g.along < 3500 && g.along > 600 && (m.position.y - g.gsAlt > 45 || Math.abs(g.lateral) > 80);
  }
  function goAround() {
    drop();
    t.phase = 'leaving'; t.turn = null; targetHdg = t.end.course; look = 0; tryHome = 60;
  }

  function land() { t.phase = 'landing'; inp.throttle = 0; }
  /** The autopilot keeps the centreline down to 10 m/s; then the first exit that can be made is taken. */
  function rollout() {
    if (A.on) return;
    const q = base.local(m.position.x, m.position.z), dir = Math.cos(m.heading * DEG - base.ref.course) > 0 ? 1 : -1;
    const way = taxiRoute(base, q.s, dir, 60);
    m.sys.autobrake = ''; m.setRoute(null);
    m.sys.groundSpoilers = m.sys.gsArmed = false;                    // after-landing checks: spoilers down, flaps up
    for (let i = m.sys.flapIndex; i > 0; i--) m.command('flapsUp');
    t.stand = way.points[way.points.length - 1];
    line = createTaxi(taxiLine([{ x: m.position.x, z: m.position.z }, base.at(q.s + dir * 20, 0), ...way.points]),
      { wheelbase: MAIN - NOSE, mainZ: MAIN, steerMax: spec.gear.steerMax, steerPedal: spec.gear.steerPedal });
    t.taxi = line; t.phase = 'taxi';
  }
  return t;
}
