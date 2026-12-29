import { cartEye, cartPitch, cartPin, tractorPin } from './baggage-hitch.js';
import * as THREE from 'three';
import { atStand } from './stands.js';

export const rad = Math.PI / 180;
export function ease(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

// Stations measured from nose-gear ground contact in the Blender layouts.
// [forward, starboard, height] in metres. The fuel point is under the right wing.
const aircraft = {
  // A350 GLB service_* nodes relative to contact_nose. The tow eye
  // turns with the truck, 40 cm ahead of the axle.
  a350: { door: [1.24, -2.838, 5.04], hold: [-40.81, 1.933, 3.31], fuel: [-25.52, 13.8, 4.465], axle: .525, towOffset: .4 },
  // The narrow bodies have painted doors. Use the GLB skin at each
  // sill and let the top of the coupling meet the underside of the wing.
  // The 737 cap is at 12.8 m spanwise and 35% chord (b737/textures.py).
  a320neo: { door: [.03, -1.925, 3.5], hold: [-17.62, 1.099, 2.18], fuel: [-12.5, 9.2, 3.383], axle: .36 },
  b737: { door: [-.98, -1.659, 2.71], hold: [-24.11, 1.108, 1.72], fuel: [-17.883, 12.8, 2.962], axle: .325 },
};

export const serviceLayout = id => aircraft[id] || aircraft.a320neo;
export const station = (p, d, r = 0, heading = 0) => ({ ...atStand(p, d, r), h: p.h + heading });
const point = (p) => new THREE.Vector2(p.x, p.z);

// The wheels sit on a slope, while the trucks follow a horizontal stand
// frame. Rotate each attachment with the airframe before resolving it in
// that frame. The rear hold can be over 40 m behind the nose wheel.
export function serviceMounts(layout, contact, flight, anchor, level) {
  const pos=flight?.position, q=flight?.quaternion;
  if (!contact || !pos || !q) return layout;
  const s=Math.sin(anchor.h*rad), c=Math.cos(anchor.h*rad);
  const v=new THREE.Vector3();
  function mount([d,r,y]) {
    v.set(contact.x+r,contact.y+y,contact.z-d).applyQuaternion(q);
    const x=pos.x-anchor.x+v.x, z=pos.z-anchor.z+v.z;
    return [s*x-c*z,c*x+s*z,pos.y-level+v.y];
  }
  return {door:mount(layout.door),hold:mount(layout.hold),fuel:mount(layout.fuel)};
}

// Signed controls let a truck drive in reverse while keeping its cab facing
// the exit. Sample by metres, including each trailer's own distance and tangent.
function drive(start, end, a, b, straight = 0) {
  const corner = station(end, -straight);
  const curve = new THREE.CubicBezierCurve(point(start), point(atStand(start, a)),
    point(atStand(corner, -b)), point(corner));
  const bend = curve.getLength(), length = bend + straight;
  function at(s) {
    if (s <= 0) return station(start, Math.sign(a) * s);
    if (s >= bend) return station(end, s - length);
    const p = curve.getPointAt(s / bend), v = curve.getTangentAt(s / bend);
    return { x: p.x, z: p.y, h: Math.atan2(v.x, -v.y) / rad + (a < 0 ? 180 : 0) };
  }
  return { at, length };
}

// Tangent between two turning circles. At the stand the tractor has to be
// parallel to its bay, even if the exit was perpendicular to that bay.
export function yardRoad(start,end,radius=6.5) {
  let best;
  const wrap=a=>((a%360)+360)%360;
  for(const l of [-1,1])for(const r of [-1,1]){
    const a=station(start,0,l*radius), b=station(end,0,r*radius);
    const dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dz), offset=(r-l)*radius;
    if(dist<=Math.abs(offset))continue;
    const h=(Math.atan2(dx,-dz)-Math.asin(offset/dist))/rad;
    const leg=Math.sqrt(dist*dist-offset*offset);
    const first=wrap(l*(h-start.h))*rad*radius, last=wrap(r*(end.h-h))*rad*radius;
    const length=first+leg+last;
    if(best && best.length<=length)continue;
    function at(s) {
      if(s<=0)return start;
      if(s>=length)return end;
      if(s<first)return station({...a,h:start.h+l*s/(radius*rad)},0,-l*radius);
      if(s>first+leg)return station({...b,h:end.h-r*(length-s)/(radius*rad)},0,-r*radius);
      return station({...a,h},s-first,-l*radius);
    }
    best={length,at};
  }
  return best || drive(start,end,4,4);
}

// The eyes are 2.03 m ahead of the dolly centres. In a 3.7 m turn
// equal delays along the road stretch the 36 cm link to over 70 cm.
// Use a wider U with gradual steering changes so the eye can follow
// its pin through the exit with the chassis still over 3.6 m apart.
function trainRoad(start, end, spacing, finish) {
  const radius = 5.6, ramp = 5, leadIn = 3, steps = 256;
  const from = start.h * rad, to = end.h * rad;
  const sweep = Math.PI + Math.atan2(-Math.sin(to - from), -Math.cos(to - from));
  const sx = Math.sin(from), sz = -Math.cos(from), ex = Math.sin(to), ez = -Math.cos(to);
  const dx = end.x - start.x, dz = end.z - start.z, alignment = sx * ex + sz * ez;
  const curve = new Float64Array((steps + 1) * 3);
  let entry, bend, length;

  // Integrate a linear ramp in curvature. Widen the U with a straight
  // across the lane, or swing out first if there is less than a diameter
  // to turn in. Fit this single parameter to the final tangent by secant.
  const rise = (s, run = ramp) => s <= 0 ? 0 : s < run ? s * s / (2 * run) : s - run / 2;
  const chord = (s, half) => half ? s * Math.sin(half) / half : s;
  let width = 0, lastWidth, lastError;
  for (let pass = 0; pass < 10; pass++) {
    // Shorten the initial ramp down to 3 m in the tightest lanes.
    // Shift the next ramp by half the difference to conserve heading.
    const out = Math.max(0, -width), shift = Math.min(out, ramp - leadIn) / 2;
    const turn = out + leadIn + shift;
    const across = turn + out + Math.PI * radius / 2;
    const resume = across + Math.max(0, width);
    const exit = resume + (sweep - Math.PI / 2) * radius;
    bend = exit + ramp;
    let x = 0, z = 0, h = from;
    curve[2] = h;
    for (let i = 1; i <= steps; i++) {
      const s = i * bend / steps;
      const swing = rise(s - out + shift) - rise(s, ramp - 2 * shift);
      const next = from + (swing + rise(s - turn) - rise(s - across) +
        rise(s - resume) - rise(s - exit)) / radius;
      const half = (next - h) / 2, ds = chord(bend / steps, half);
      x += ds * Math.sin(h + half);
      z -= ds * Math.cos(h + half);
      h = next;
      curve[i * 3] = x;
      curve[i * 3 + 1] = z;
      curve[i * 3 + 2] = h;
    }
    // Fit the straight legs along the bay and hold axes. Leave the
    // last 8.1 m straight so both carts line up before the belt unfolds.
    const along = (dx - x) * ex + (dz - z) * ez;
    entry = Math.max(0, (along - 8.1) / alignment);
    length = entry + bend + along - entry * alignment;
    const error = (dz - z - entry * sz) * ex - (dx - x - entry * sx) * ez;
    if (Math.abs(error) < 1e-9) break;
    const correction = pass ? error * (width - lastWidth) / (error - lastError) : error;
    lastError = error;
    lastWidth = width;
    width -= correction;
  }

  // Local metres and radians until all three poses are solved. Inside
  // each interval evaluate the circular arc, including its exact tangent.
  function at(s, p) {
    if (s <= entry) {
      p.x = s * sx; p.z = s * sz; p.h = from;
      return 0;
    }
    if (s >= entry + bend) {
      p.x = dx + (s - length) * ex; p.z = dz + (s - length) * ez; p.h = to;
      return 0;
    }
    const u = (s - entry) * steps / bend;
    const i = Math.min(steps - 1, Math.floor(u)), j = i * 3;
    const angle = curve[j + 5] - curve[j + 2], half = angle * (u - i) / 2;
    const ds = chord((u - i) * bend / steps, half);
    p.x = entry * sx + curve[j] + ds * Math.sin(curve[j + 2] + half);
    p.z = entry * sz + curve[j + 1] - ds * Math.cos(curve[j + 2] + half);
    p.h = curve[j + 2] + 2 * half;
    return angle * steps / bend;
  }

  // Intersect the moving cart eye with the circle about the rear pin.
  // Newton's derivative includes the eye's motion as the chassis yaws.
  function follow(s, lead, rear, cart) {
    const front = cartEye, span = spacing - rear - front;
    const x = lead.x - rear * Math.sin(lead.h), z = lead.z + rear * Math.cos(lead.h);
    let t = s - spacing;
    for (let i = 0; i < 6; i++) {
      const turn = at(t, cart), sin = Math.sin(cart.h), cos = Math.cos(cart.h);
      const a = x - cart.x - front * sin, b = z - cart.z + front * cos;
      const distance = Math.sqrt(a * a + b * b), error = distance - span;
      if (Math.abs(error) < 1e-12) return t;
      t += error * distance / (a * sin - b * cos + front * turn * (a * cos + b * sin));
    }
    at(t, cart);
    return t;
  }

  // Pace the turn by the fastest moving member. Store the travel once
  // so reversing and interrupted docking can seek to any pose directly.
  const travel = new Float64Array(steps + 1), step = length / steps;
  const frames = [[{}, {}, {}], [{}, {}, {}]];
  const [tractor, first, last] = frames[0];
  let previous = -spacing, tail = -2 * spacing;
  for (let i = 1; i <= steps; i++) {
    const s = i * step;
    at(s, tractor);
    const u = follow(s, tractor, tractorPin, first);
    const v = follow(u, first, cartPin, last);
    travel[i] = travel[i - 1] + Math.max(step, u - previous, v - tail);
    previous = u; tail = v;
  }

  // Normally accelerate and brake over one car length each. Allow more
  // time at cruise on long detours to stay below 6.3 m/s (12 s per unit k).
  const distance = travel[steps], cruise = Math.min(6.2 * 12, (distance + 2 * spacing) / finish);
  const accel = Math.max(0, finish - distance / cruise), speed = distance / (finish - accel);
  let frame = 0;
  return function sample(k) {
    const t = Math.min(k, finish - k);
    const run = speed * (t < accel ? t * t / (2 * accel) : t - accel / 2);
    const d = k <= finish / 2 ? run : distance - run;
    let i = 0, j = steps;
    while (j - i > 1) {
      const mid = (i + j) >> 1;
      if (travel[mid] < d) i = mid;
      else j = mid;
    }
    // Cubic Hermite interpolation of distance along the road keeps
    // the speed continuous where the fastest member changes.
    const span = travel[j] - travel[i], fraction = (d - travel[i]) / span;
    const a = i ? 2 * span / (travel[j] - travel[i - 1]) : 1;
    const b = j < steps ? 2 * span / (travel[j + 1] - travel[i]) : 1;
    const s = step * (i + fraction + fraction * (1 - fraction) *
      ((1 - fraction) * (a - 1) - fraction * (b - 1)));

    // Keep the preceding frame intact without allocating on every tick.
    frame = 1 - frame;
    const cars = frames[frame];
    at(s, cars[0]);
    const u = follow(s, cars[0], tractorPin, cars[1]);
    follow(u, cars[1], cartPin, cars[2]);
    for (const p of cars) {
      p.x += start.x; p.z += start.z; p.h /= rad;
    }
    return cars;
  };
}

function footprint(p, width, length) {
  const h = p.h * rad;
  return { x: p.x, z: p.z, c: Math.cos(h), s: Math.sin(h), w: width / 2, l: length / 2 };
}

// Separate on the lateral and longitudinal axes of both rectangles.
function overlap(a, b) {
  const x = a.x - b.x, z = a.z - b.z;
  const c = Math.abs(a.c * b.c + a.s * b.s), s = Math.abs(a.c * b.s - a.s * b.c);
  return Math.abs(x * a.c + z * a.s) <= a.w + b.w * c + b.l * s &&
    Math.abs(x * a.s - z * a.c) <= a.l + b.w * s + b.l * c &&
    Math.abs(x * b.c + z * b.s) <= b.w + a.w * c + a.l * s &&
    Math.abs(x * b.s - z * b.c) <= b.l + a.w * s + a.l * c;
}

function clearsBays(road, parked) {
  if (!parked) return true;
  // Half-metre samples with 45 cm added on each side of the 3.7 x 7.4 m
  // tug bay, including corner travel on a 6.5 m radius turn.
  const steps = Math.ceil(road.length * 2);
  for (let i = 0; i <= steps; i++) {
    const tug = footprint(road.at(road.length * i / steps), 4.6, 8.3);
    if (parked.some(bay => overlap(tug, bay))) return false;
  }
  return true;
}

export function serviceRoads(stop, id) {
  const wide = id === 'a350', layout = serviceLayout(id);
  const { door, hold } = layout;
  const spacing = cartPitch, d = hold[0] + spacing, lane = wide ? 24 : 18;
  const bays = {
    tug: station(stop, 11.6, 12, -90),
    stairs: station(stop, 2.4, -18, -65),
    tanker: station(stop, .4, lane, 46),
    // Use the outer half of the lane to fit both arcs at the stop limits.
    train: station(stop, d - 5, lane + .9, -180),
  };
  // The other vehicles are stowed before hookup. Reserve their painted
  // spaces (ramp-equipment.js), including both dollies and the stair deck.
  bays.tug.parked = [
    footprint(station(bays.train, -3.8), 2.65, 11.7),
    footprint(bays.tanker, 3.35, 10.5),
    footprint(station(bays.stairs, -.5), 3.3, 8.6),
  ];
  function approach(p) {
    const stairs = drive(bays.stairs, station(p, door[0], door[1] - 4.34, -90), -3, -4);
    const tanker = drive(bays.tanker, station(p, wide ? -13.8 : -6.7, wide ? 15.9 : 10.65),
      wide ? -7 : -4.2, wide ? -6 : -4);
    const end = station(p, d, wide ? 8 : 6.6), finish = .78;
    const line = q => [q, station(q, -spacing), station(q, -2 * spacing)];
    const parked = line(bays.train), docked = line(end);
    let rolling;
    return {
      stairs: k => stairs.at(ease(k) * stairs.length),
      tanker: k => tanker.at(ease(k / .76) * tanker.length),
      train(k) {
        if (k <= 0) return parked;
        if (k >= finish) return docked;
        rolling ??= trainRoad(bays.train, end, spacing, finish);
        return rolling(k);
      },
    };
  }
  return { layout, bays, approach };
}

// A departure can loop back across the equipment bays. From the bay
// outwards along the return road, find a waiting pose off the entire
// taxi route. Check segments since a long taxiway may have no vertex
// anywhere near the stand. Route station follows the nose wheel.
function returnHold(home, limit, points) {
  // Low nacelles, the tug's half diagonal and lateral tracking room.
  const margin = 22;
  let until = 0;
  for (let s = 0; s <= limit; s += 4) {
    const p = home.at(s);
    let occupied = false;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dx = b.x - a.x, dz = b.z - a.z, x = p.x - a.x, z = p.z - a.z;
      const u = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - u * dx, z - u * dz) > margin) continue;
      occupied = true;
      // Allow 60 m behind the nose plus the width of the crossing.
      until = Math.max(until, a.s + u * (b.s - a.s) + 60 + margin);
    }
    if (!occupied) return { s, until };
  }
  // No safe holding point on this road. Keep the normal return.
  return null;
}

const starting = t => t?.phase === 'start' || t?.phase === 'starting';

// Once the towbar releases, keep the departure path tied to the last coupled
// pose. Neither subsequent aircraft motion nor ending the trip can move its bay.
export function towVehicle(bay) {
  let pose = bay, axis, path, distance = 0, linked = false, approach, speed;
  function route() {
    const d = Math.hypot(pose.x - bay.x, pose.z - bay.z);
    return drive(bay, pose, Math.min(8, d * .48), Math.min(17, d * .36));
  }
  function departure() {
    const dx = bay.x - pose.x, dz = bay.z - pose.z;
    if (Math.hypot(dx, dz) < 24) return route();
    // First reverse into a side lane, clear of the nose and the taxi axis.
    // Only then follow the service road back, after the crew is free to taxi.
    const side = Math.sign(dx * Math.cos(axis.h * rad) + dz * Math.sin(axis.h * rad)) || 1;
    let home, escape;
    for (const flank of [side, -side]) {
      const clear = station(axis, 16, flank * 12, 180 + flank * 90);
      escape = drive(clear, pose, 6.4, 5.9);
      home = yardRoad(bay, clear);
      if (clearsBays(escape, bay.parked) && clearsBays(home, bay.parked)) break;
      home = null;
    }
    // A tow interrupted inside the stand can have equipment on both
    // flanks. Reverse down the vacated centre instead of circling a truck.
    if (!home) {
      const direct = yardRoad(bay, pose);
      return { ...direct, clearance: Math.min(16, direct.length) };
    }
    const limit = Math.min(40, home.length / 2);
    let points, hold;
    return {
      length: escape.length + home.length, clearance: escape.length,
      at: s => s > home.length ? escape.at(s - home.length) : home.at(s),
      stopAt(t,flight,ticket) {
        if (!t || t.aborting || t.manual || t.phase === 'done') {
          // Taking the controls does not clear the aircraft. A valid
          // hand-back ticket tracks the nose along the same pavement.
          if (ticket && hold && ticket.travelled < hold.until) return hold.s;
          // The pilot may have left the lane, invalidating the ticket.
          // The last limit metres of the return fit in a disc about the
          // bay. Keep a 46 m allowance for the A350 and the tug corners.
          const p=flight?.position;
          return p && flight.onGround && Math.hypot(p.x-bay.x,p.z-bay.z)<limit+46 ? limit : 0;
        }
        // The pilot can wait indefinitely before the route is assigned.
        if (starting(t)) return limit;
        if (!t.driver || !t.lane?.points) return 0;
        if (points !== t.lane.points) {
          points = t.lane.points;
          hold = returnHold(home, limit, points);
        }
        return hold && t.driver.travelled < hold.until ? hold.s : 0;
      },
    };
  }
  function update(t, dt, flight, ticket) {
    const k = t?.tug || 0;
    if (t?.guide && (k === 1 || (k > 0 && !linked && t.phase !== 'unhook'))) {
      const p = t.guide.p;
      speed = 3.3;
      linked = k === 1;
      if (linked || !approach) {
        axis = { ...p, h: p.h + (t.towAngle || 0) / rad };
        pose = station(axis, 5.4, 0, 180);
        approach = linked ? null : route();
      }
      if (linked) path = null;
      else {
        path = approach;
        distance = path.length * ease(k / .84);
        pose = path.at(distance);
      }
    } else if (linked || (path && k > 0)) {
      if (!path) path = departure();
      approach = null;
      const u = Math.max(0, 1 - k / .84);
      distance = path.clearance ? path.length - path.clearance * u * u * (2 - u)
        : path.length * ease(k / .84);
      pose = path.at(distance);
      if (!k) linked = false;
    } else if (distance > 0) {
      approach = null;
      const stop = Math.min(distance, path.stopAt?.(t,flight,ticket) || 0);
      speed = Math.min(3.3, speed + 1.05 * dt, Math.sqrt(2.1 * (distance - stop)));
      distance = Math.max(stop, distance - dt * speed);
      pose = path.at(distance);
    }
    return { pose, axis, bar: ease((k - .84) / .16), driving: linked || (distance > 0 && speed !== 0) };
  }
  // The fleet can sleep through a hold. Check just the clearance, not
  // the pose, trailer curves, ground heights and hitch transforms.
  update.canResume = (t,flight,ticket) => distance>0 && !linked && speed===0 &&
    (path.stopAt?.(t,flight,ticket) || 0)<distance;
  return update;
}
