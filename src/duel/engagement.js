// Arcade duel. Each pilot has one tracking channel, one missile in flight,
// and a separate supply of decoys. All times are on the match clock.
export const RACK = 4, FLARES = 6, BELT = 480, FLARE_DELAY = 2.4;
export const RANGE = 1800, MIN_RANGE = 70, HEALTH = 100, IR_DAMAGE = 45;

export function station(unlimited=false) {
  return { hp:HEALTH, unlimited, rounds:BELT, spent:0, strikes:0, salvos:0,
    trigger:false, tap:false, cycle:0, burst:0, aligned:false,
    trace:{x:0,y:0,z:0,dx:0,dy:0,dz:0,length:0},
    lock:0, shot:null, fired:0, missiles:RACK, reload:0,
    flares:FLARES, rest:0, hits:0, saves:0, evades:0 };
}

export function tickStation(a, dt) {
  a.rest = Math.max(0, a.rest - dt);
  a.reload = Math.max(0, a.reload - dt);
  a.cycle = Math.max(0,a.cycle-dt);
  a.burst = Math.max(0,a.burst-dt);
}

export function track(a, inCone, dt, duration) {
  // A stale full track must never authorise a shot outside the cone.
  a.lock = inCone ? Math.min(1, a.lock + dt / duration) : 0;
}

export function ready(a) {
  return a.lock === 1 && !a.shot && !a.reload && a.missiles > 0;
}

export function launch(a, from, target, distance) {
  if (!ready(a)) return false;
  if (!a.unlimited) a.missiles--;
  a.fired++;
  a.reload = 1.6;
  // A readable flight time even at the closest pass. After release the
  // IR seeker is independent of the launching aircraft's radar.
  const duration = 1.8 + distance / 1450;
  const x = from.x, y = from.y - 1, z = from.z;
  const glide = (from.speed || 0) * duration;
  a.shot = { x, y, z, vx:0, vy:0, vz:0, age:0, duration, diverted:false,
    startX:x, startY:y, startZ:z, glideX:Math.sin(from.heading||0)*glide, glideZ:-Math.cos(from.heading||0)*glide,
    heading:target.heading, lost:false, aimX:target.x, aimY:target.y, aimZ:target.z };
  return true;
}

export function dispense(a, incoming, target) {
  if (a.rest > 0 || !a.flares) return false;
  if (!a.unlimited) a.flares--;
  a.salvos++;
  a.rest = FLARE_DELAY;
  // A salvo spent early gives no immunity. Only a live threat can switch
  // to this decoy; the other pilot's radar continues to see the aircraft.
  if (incoming && !incoming.diverted && !incoming.lost) {
    incoming.diverted = true;
    incoming.aimX = target.x;
    incoming.aimY = target.y - 12;
    incoming.aimZ = target.z;
    a.saves++;
  }
  return true;
}

// Move toward a moving aim point. A sharp turn across the seeker
// near the end of a pass can leave the missile behind. Resolve against
// actual separation; a complete radar track never deals damage on its own.
export function flyShot(a, target, dt) {
  const m = a.shot;
  if (!m) return;
  m.age += dt;
  if (!m.diverted && !m.lost && Math.cos(target.heading - m.heading) < .55) m.lost = true;
  if (!m.diverted && !m.lost) {
    m.aimX = target.x;
    m.aimY = target.y;
    m.aimZ = target.z;
  } else {
    m.aimY -= 8 * dt;
  }
  // Interpolate from the moving launch rail to the tracked point over
  // the whole animation. Chasing the previous frame's point with a speed
  // cap left every shot short against fast, straight-flying opponents.
  const u = Math.min(1,m.age/m.duration), v = 1-u;
  const x = v*(m.startX + u*m.glideX) + u*m.aimX;
  const y = v*m.startY + u*m.aimY;
  const z = v*(m.startZ + u*m.glideZ) + u*m.aimZ;
  m.vx = (x-m.x)/dt; m.vy = (y-m.y)/dt; m.vz = (z-m.z)/dt;
  m.x = x; m.y = y; m.z = z;
  const hit = !m.diverted && !m.lost && Math.hypot(target.x-m.x, target.y-m.y, target.z-m.z) < 13;
  if (!hit && m.age < m.duration) return;
  a.shot = null;
  if (hit) a.hits++;
  return hit ? 'hit' : m.diverted ? 'decoy' : 'miss';
}

// Same three-round pulse and cadence as free flight. Test the nose ray
// against a forgiving arcade hit volume. Radar and flares do not steer it.
export function cannon(a,from,fx,fy,fz,target) {
  const x=target.x-from.x, y=target.y-from.y, z=target.z-from.z;
  const norm=Math.hypot(fx,fy,fz)||1;
  fx/=norm; fy/=norm; fz/=norm;
  const along=x*fx+y*fy+z*fz;
  const radius=13+.035*along;
  a.aligned=along>7 && along<=850 && x*x+y*y+z*z-along*along<=radius*radius;
  const pressed=a.trigger || a.tap;
  a.tap=false;
  if (!pressed || a.cycle>1e-8 || !a.rounds) return 0;
  const count=Math.min(3,a.rounds);
  if (!a.unlimited) a.rounds-=count;
  a.spent+=count;
  a.cycle=.05;
  a.burst=.075;
  const t=a.trace;
  t.x=from.x+fx*7; t.y=from.y+fy*7-.35; t.z=from.z+fz*7;
  t.dx=fx; t.dy=fy; t.dz=fz;
  t.length=a.aligned ? along-7 : 843;
  if (!a.aligned) return 0;
  a.strikes+=count;
  return count;
}
