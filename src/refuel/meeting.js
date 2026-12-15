// A local, unscored arcade activity. All dimensions are game-space tuning.
// The moving pickup uses its own copy of the route. It cannot advance a
// waypoint, take over the player's controls or write into a flight snapshot.
export const HOLD_TIME = 6;
export const ZONE_BACK = 126;
export const ZONE_RADIUS = 66;
export const LIMIT = 165;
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
  for (const pin of route?.waypoints?.slice(Math.max(0, route.active || 0)) || []) {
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
    const corner = Math.min(680, length(a,b)*.35, length(b,c)*.35);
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

export function startMeeting(f, route, world) {
  const p = f.position;
  if (f.onGround || f.crashed || !valid(p) || !Number.isFinite(p.y)) return null;
  const path = course(f, route);
  const speed = clamp(Math.hypot(f.velocity?.x || 0, f.velocity?.z || 0) || f.groundSpeed || 135, 50, 430);
  const base = speed*.56;
  const lead = clamp(speed*10.5, 1500, 3350);
  const tank = {x:0, y:p.y, z:0}, zone = {...tank}, ahead = {...tank};
  if (!inside(path.sample(lead, tank), world?.bounds) ||
      !inside(path.sample(lead + base*12, ahead), world?.bounds)) return null;
  const state = {
    tank, zone, heading:0, speed:base, distance:lead, routed:path.routed,
    elapsed:0, progress:0, captured:false, status:'flying', departure:0,
  };
  let s = lead, height = p.y, held = 0, outside = 0, expired = 0, nextGround = 0, floor = 0;
  const last = {x:p.x, y:p.y, z:p.z};
  // A single centreline drives the art, chart and pickup. Looking a little
  // ahead softens yaw changes at the joins of a hand-edited route.
  function pose() {
    path.sample(s, tank);
    path.sample(s+52, ahead);
    const d = Math.hypot(ahead.x-tank.x, ahead.z-tank.z);
    if (d > .1) state.heading = Math.atan2(ahead.x-tank.x, tank.z-ahead.z);
    const dx = Math.sin(state.heading), dz = -Math.cos(state.heading);
    tank.y = height;
    zone.x = tank.x-dx*ZONE_BACK;
    zone.y = height-12;
    zone.z = tank.z-dz*ZONE_BACK;
  }
  const probe = {};
  function clearance() {
    // Game terrain is streamed. Re-evaluate as more detailed tiles arrive.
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
  height = Math.max(floor, p.y+12);
  pose();
  const distance = pos => Math.hypot(pos.x-zone.x, pos.z-zone.z, pos.y-zone.y);
  state.distance = distance(p);
  const end = why => { state.status = why; state.captured = false; return why; };
  function move(dt, pos, v) {
    state.elapsed += dt;
    const dx = Math.sin(state.heading), dz = -Math.cos(state.heading);
    if (state.status === 'complete') {
      // Bank out of the forward view after the reward, instead of stopping
      // at the pickup and disappearing on the player's windscreen.
      expired += dt;
      state.departure=clamp(expired/5.5,0,1);
      state.heading += dt*.47*smooth(clamp(expired*.9,0,1));
      state.speed += (speed*1.15-state.speed)*(1-Math.exp(-dt*1.3));
      tank.x += Math.sin(state.heading)*state.speed*dt;
      tank.z -= Math.cos(state.heading)*state.speed*dt;
      tank.y += dt*29;
      return expired > 5.5 ? end('departed') : state.status;
    }
    const x = pos.x-zone.x, z = pos.z-zone.z;
    const along = x*dx+z*dz, cross = x*dz-z*dx;
    const closing = Math.max(0, (v?.x || 0)*dx + (v?.z || 0)*dz);
    const towards = smooth(clamp((590+along)/470,0,1)) * clamp(1-Math.max(0, Math.abs(cross)-100)/520,0,1);
    // A fast initial request must still be reachable after slowing down.
    // Use speed over the map rather than the closing component here, so
    // rounding a turn does not make the pickup stall. Never chase a detour.
    const pace = Math.min(base, .56*Math.max(50,Math.hypot(v?.x || 0,v?.z || 0)));
    const match = clamp(closing + along*.35, pace*.84, 550);
    const desired = pace+(match-pace)*towards;
    state.speed += (desired-state.speed)*(1-Math.exp(-dt*2.4));
    s += state.speed*dt;
    if (state.elapsed >= nextGround) { clearance(); nextGround = state.elapsed+.51; }
    // Follow gentle climbs but never ask a player to dive into a terrain tile.
    const target = Math.max(floor, pos.y+12);
    height = Math.max(floor, height+clamp(target-height,-dt*34,dt*52));
    pose();
    state.distance = distance(pos);
    if (state.elapsed >= LIMIT || !inside(tank, world?.bounds) || state.distance > 14500) return end('expired');
    // A forgiving, elongated pickup. A brief miss pauses the meter instead
    // of undoing it. A crossing outside the ring does not earn anything.
    const qx = pos.x-zone.x, qz = pos.z-zone.z;
    const radial = Math.hypot(qx*dz-qz*dx, pos.y-zone.y);
    state.captured = closing > 12 && radial < ZONE_RADIUS && Math.abs(qx*dx+qz*dz) < 112;
    if (state.captured) {
      held = Math.min(HOLD_TIME, held + dt);
      outside = 0;
    } else {
      outside += dt;
      if (outside > 1.65) held = Math.max(0, held - dt*.68);
    }
    state.progress = held/HOLD_TIME;
    if (held >= HOLD_TIME) return end('complete');
    return state.status;
  }
  const sample = {x:0,y:0,z:0};
  return {
    state,
    advance(dt, flight) {
      if (state.status !== 'flying' && state.status !== 'complete') return state.status;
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
        if (stage !== 'flying' && stage !== 'complete') break;
      }
      last.x=pos.x; last.y=pos.y; last.z=pos.z;
      return state.status;
    },
  };
}
