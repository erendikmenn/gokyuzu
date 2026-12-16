// A local, unscored arcade activity. All dimensions are game-space tuning.
// The moving pickup uses its own copy of the route. It cannot advance a
// waypoint, take over the player's controls or write into a flight snapshot.
export const HOLD_TIME = 90;
export const ZONE_BACK = 62;
export const ZONE_RADIUS = 26;
export const LIMIT = 480;
export const LOCK_TIME = 1.8;
export const DONE_TIME = 6.5;
const LIFT = 16;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const length = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const point = a => ({x:a.x, z:a.z});
const valid = a => Number.isFinite(a?.x) && Number.isFinite(a?.z);
const inside = (p, b) => !b || (p.x >= b.minX && p.z >= b.minZ && p.x <= b.maxX && p.z <= b.maxZ);
const smooth = t => t*t*(3-2*t);

// A short, rounded path through the remaining legs, with an extension past
// the last pin. The extension is bounded by the playable map at runtime.
function course(f, route) {
  const pts = [point(f.position)];
  for (const pin of (!route?.finished && route?.waypoints?.slice(Math.max(0, route.active || 0))) || []) {
    if (!valid(pin) || length(pts[pts.length-1], pin) < 140) continue;
    pts.push(point(pin));
    if (pts.length === 48) break;
  }
  const routed = pts.length > 1;
  if (!routed) {
    // FlightView reports magnetic headings in degrees. Prefer the actual
    // horizontal track when the aircraft is moving across the map.
    const velocity = f.velocity;
    const heading = velocity && Math.hypot(velocity.x, velocity.z)>1
      ? Math.atan2(velocity.x, -velocity.z) : (Number.isFinite(f.heading) ? f.heading*Math.PI/180 : 0);
    pts.push({x:pts[0].x+Math.sin(heading)*1000, z:pts[0].z-Math.cos(heading)*1000});
  }
  const smoothPath = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i-1], b = pts[i], c = pts[i+1];
    const corner = Math.min(2200, length(a,b)*.35, length(b,c)*.35);
    const lerp = other => {
      const t = corner / length(other,b);
      return {x:b.x+(other.x-b.x)*t, z:b.z+(other.z-b.z)*t};
    };
    const p = lerp(a), q = lerp(c);
    for (let j = 0; j <= 8; j++) {
      const t = j/8, u = 1-t;
      smoothPath.push({x:p.x*u*u+2*t*u*b.x+t*t*q.x, z:p.z*u*u+2*t*u*b.z+t*t*q.z});
    }
  }
  smoothPath.push(pts.at(-1));
  const segments = [];
  let distance = 0;
  for (let i = 1; i < smoothPath.length; i++) {
    const a = smoothPath[i-1], b = smoothPath[i], d = length(a,b);
    if (d < .001) continue;
    segments.push({a, x:(b.x-a.x)/d, z:(b.z-a.z)/d, start:distance, end:distance+d});
    distance += d;
  }
  let k = 0;
  return {
    routed,
    sample(s, out) {
      while (k+1 < segments.length && s > segments[k].end) k++;
      while (k > 0 && s < segments[k].start) k--;
      const seg = segments[k];
      out.x = seg.a.x+(s-seg.start)*seg.x;
      out.z = seg.a.z+(s-seg.start)*seg.z;
      return out;
    },
  };
}

// The contact is already moving when it first appears. Measure a straight
// line from the player, not the sum of the legs around a bend. Leave space
// inside the map for the first few seconds of movement.
function initialLead(path, p, speed, bounds, time) {
  const target = clamp(5650 + speed*8.4 + 320*Math.sin(time*.11), 5550, 9370);
  const test = {}, beyond = {};
  let best = 0, miss = Infinity;
  for (let lead = 5200; lead <= 50000; lead += 100) {
    path.sample(lead, test);
    const d = length(p, test);
    if (d > 9850 || !inside(test, bounds)) break;
    if (d < 5250 || !inside(path.sample(lead + speed*6, beyond), bounds)) continue;
    if (Math.abs(d-target) < miss) { best = lead; miss = Math.abs(d-target); }
    if (d >= target) break;
  }
  return best;
}

export function startMeeting(f, route, world) {
  const p = f.position;
  if (f.onGround || f.crashed || !valid(p) || !Number.isFinite(p.y)) return null;
  const path = course(f, route);
  const bounds = world?.bounds || world?.region?.local;
  const speed = clamp(Math.hypot(f.velocity?.x || 0, f.velocity?.z || 0) || f.groundSpeed || 135, 50, 430);
  const base = speed*.56;
  const lead = initialLead(path, p, speed, bounds, f.visual?.time || 0);
  if (!lead) return null;
  const tank = {x:0, y:p.y, z:0}, zone = {...tank}, ahead = {...tank};
  const state = {
    tank, zone, heading:0, speed:base, distance:0, range:0, routed:path.routed,
    elapsed:0, progress:0, held:0, link:0, latching:false, captured:false, status:'flying', departure:0,
  };
  let s = lead, height = p.y, onward = 0, nextGround = 0, floor = 0;
  const last = {x:p.x, y:p.y, z:p.z};
  const probe = {};
  function pose(pos) {
    path.sample(s, tank);
    path.sample(s+52, ahead);
    const d = Math.hypot(ahead.x-tank.x, ahead.z-tank.z);
    if (d > .1) state.heading = Math.atan2(ahead.x-tank.x, tank.z-ahead.z);
    tank.y = height;
    zone.x = tank.x - Math.sin(state.heading)*ZONE_BACK;
    zone.y = height-LIFT;
    zone.z = tank.z + Math.cos(state.heading)*ZONE_BACK;
    state.distance = Math.hypot(pos.x-zone.x, pos.z-zone.z, pos.y-zone.y);
    state.range = Math.hypot(pos.x-tank.x, pos.z-tank.z, pos.y-tank.y);
  }
  function clearance() {
    // The ground can change resolution as the nearby tiles stream in.
    floor = -Infinity;
    for (let offset = -310; offset <= 1070; offset += 230) {
      path.sample(s+offset, probe);
      const ground = world?.getGroundHeight?.(probe.x, probe.z);
      const top = world?.getObstacleHeight?.(probe.x, probe.z);
      if (Number.isFinite(ground)) floor = Math.max(floor, ground+145);
      if (Number.isFinite(top)) floor = Math.max(floor, top+75);
    }
  }
  clearance();
  height = Math.max(floor, p.y+LIFT);
  pose(p);
  if (state.range > 10000 || state.distance > 10000) return null;
  const end = why => { state.status = why; state.captured = state.latching = false; return why; };

  function move(dt, pos, v) {
    state.elapsed += dt;
    if (state.elapsed >= nextGround) { clearance(); nextGround = state.elapsed+.51; }
    if (state.status !== 'flying') {
      // The transfer ends but the same aircraft continues on its saved route.
      // The connector winds back in as separation opens. Never modify the
      // player's position, autopilot, route, input or current speed.
      state.departure += dt;
      state.link = Math.max(0, 1-state.departure/1.6);
      const target = onward + 40*smooth(clamp(state.departure/5,0,1));
      state.speed += (target-state.speed)*(1-Math.exp(-dt*.94));
      s += state.speed*dt;
      height = Math.max(floor, height+dt*6*smooth(clamp(state.departure/3,0,1))*clamp(22-state.departure,0,1));
      pose(pos);
      if (state.departure >= DONE_TIME) {
        if (state.range > 14500 || !inside(tank,bounds)) return end('departed');
        return end('transit');
      }
      return state.status;
    }

    // The NPC adapts its own forward pace near the moving game target.
    const dx = Math.sin(state.heading), dz = -Math.cos(state.heading);
    const x = pos.x-zone.x, z = pos.z-zone.z;
    const along = x*dx+z*dz-state.speed*dt, cross = x*dz-z*dx;
    const vx = v?.x || 0, vz = v?.z || 0;
    const closing = Math.max(0, vx*dx + vz*dz);
    const motion = Math.hypot(vx,vz);
    const towards = smooth(clamp(1+along/Math.max(580, motion*3.2),0,1)) *
      clamp(1-Math.max(0,Math.abs(cross)-90)/400,0,1);
    const pace = Math.min(base, .56*Math.max(50,motion));
    const match = clamp(closing + along*.32, pace*.84, 580);
    const desired = pace+(match-pace)*towards;
    state.speed += (desired-state.speed)*(1-Math.exp(-dt*2.4));
    s += state.speed*dt;
    const target = Math.max(floor, pos.y+LIFT);
    height = Math.max(floor, height+clamp(target-height,-dt*34,dt*52));
    pose(pos);
    if (state.elapsed >= LIMIT || !inside(tank,bounds) || state.distance > 14500) return end('expired');

    const qx = pos.x-zone.x, qz = pos.z-zone.z;
    const radial = Math.hypot(qx*dz-qz*dx, pos.y-zone.y);
    const gap = Math.abs(qx*dx+qz*dz);
    const aligned = closing > 12 && closing > motion*.88;
    const inReach = aligned && radial < (state.captured ? ZONE_RADIUS*1.32 : ZONE_RADIUS)
      && gap < (state.captured ? 34 : 22);
    state.latching = inReach && !state.captured;
    if (!inReach) {
      // Never give back fuel or lose previously earned progress on a miss.
      state.captured = false;
      state.link = Math.max(0, state.link-dt/.85);
    } else if (!state.captured) {
      state.link = Math.min(1,state.link + dt/LOCK_TIME);
      state.captured = state.link >= 1;
    } else {
      state.held = Math.min(HOLD_TIME,state.held+dt);
      state.progress = state.held/HOLD_TIME;
      if (state.held >= HOLD_TIME) {
        onward = state.speed;
        return end('complete');
      }
    }
    return state.status;
  }
  const sample = {x:0,y:0,z:0};
  return {
    state,
    advance(dt, flight) {
      if (state.status !== 'flying' && state.status !== 'complete' && state.status !== 'transit') return state.status;
      const pos = flight.position;
      if (flight.crashed || flight.onGround || !valid(pos) || !Number.isFinite(pos.y)) return end('cancelled');
      if (!(dt > 0) || !Number.isFinite(dt)) return state.status;
      if (dt > 1.25 || length(last,pos) > Math.max(350, dt*1150) || Math.abs(pos.y-last.y)>450) return end('cancelled');
      // A slow frame may carry several simulation steps. Interpolate the
      // segment instead of judging the entire interval by its last point.
      const count = Math.ceil(dt*60-1e-6) || 1;
      for (let i=1; i<=count; i++) {
        const t=i/count;
        sample.x = last.x+(pos.x-last.x)*t;
        sample.y = last.y+(pos.y-last.y)*t;
        sample.z = last.z+(pos.z-last.z)*t;
        const stage = move(dt/count, sample, flight.velocity);
        if (stage !== 'flying' && stage !== 'complete' && stage !== 'transit') break;
      }
      last.x=pos.x; last.y=pos.y; last.z=pos.z;
      return state.status;
    },
  };
}
