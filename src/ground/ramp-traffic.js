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

// Stage the whole train lengthwise in the equipment lane. Parking across
// the back of the stand puts the last dolly in the path of an oblique exit
// and the tractor in the returning tug's turn. Follow two tangent arcs,
// leaving both dollies on the straight before the belt can unfold.
function trainRoad(start, end) {
  const straight = 8.1, corner = station(end, -straight);
  // The dollies have a 2.2 m wheelbase and .55 rad steering lock.
  const turn = yardRoad(start, corner, 3.7);
  const length = turn.length + straight;
  function at(s) {
    if (s <= 0) return station(start, s);
    if (s >= turn.length) return station(end, s - length);
    return turn.at(s);
  }
  return { at, length };
}

export function serviceRoads(stop, id) {
  const wide = id === 'a350', layout = serviceLayout(id);
  const { door, hold } = layout;
  const spacing = 3.85, d = hold[0] + spacing, lane = wide ? 24 : 18;
  const bays = {
    tug: station(stop, 11.6, 12, -90),
    stairs: station(stop, 2.4, -18, -65),
    tanker: station(stop, .4, lane, 46),
    // Use the outer half of the lane to fit both arcs at the stop limits.
    train: station(stop, d - 5, lane + .9, -180),
  };
  function approach(p) {
    const stairs = drive(bays.stairs, station(p, door[0], door[1] - 4.34, -90), -3, -4);
    const tanker = drive(bays.tanker, station(p, wide ? -13.8 : -6.7, wide ? 15.9 : 10.65),
      wide ? -7 : -4.2, wide ? -6 : -4);
    const train = trainRoad(bays.train, station(p, d, wide ? 8 : 6.6));
    return {
      stairs: k => stairs.at(ease(k) * stairs.length),
      tanker: k => tanker.at(ease(k / .76) * tanker.length),
      train(k) {
        const s = ease(k / .78) * train.length;
        return [train.at(s), train.at(s - spacing), train.at(s - 2 * spacing)];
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
    const clear = station(axis, 16, side * 12, 180 + side * 90);
    const escape = drive(clear, pose, 6.4, 5.9);
    const home = yardRoad(bay, clear);
    const limit = Math.min(40, home.length / 2);
    let points, hold;
    return {
      length: escape.length + home.length, clearance: escape.length,
      at: s => s > home.length ? escape.at(s - home.length) : home.at(s),
      stopAt(t) {
        if (!t || t.aborting || t.manual || t.phase === 'done') return 0;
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
  return function update(t, dt) {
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
      const stop = Math.min(distance, path.stopAt?.(t) || 0);
      speed = Math.min(3.3, speed + 1.05 * dt, Math.sqrt(2.1 * (distance - stop)));
      distance = Math.max(stop, distance - dt * speed);
      pose = path.at(distance);
    }
    // The ramp can cache a stationary fleet until taxi starts. Once it
    // does, keep checking route progress even during a taxi stop.
    const idle = speed === 0 && (starting(t) || t?.phase === 'route');
    return { pose, axis, bar: ease((k - .84) / .16), driving: linked || (distance > 0 && !idle) };
  };
}
