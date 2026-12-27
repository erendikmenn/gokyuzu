// Join the destination great circle from the actual liftoff pose. Transport
// both the normal and the tangent so turns also work at the date line.
import { Vector3 } from 'three';
import { DEG, G0, clamp, lerp, smoothstep } from '../../flight/fixedwing-util.js';
import { greatCircle, readCourse, ROUTE_RADIUS_M, surfaceAxes } from './geo.js';
import { SPEED_MPS } from './journey.js';

export const CRUISE_M = 10668;
export const INBOUND_M = 80000;

export function createDeparture(start, verticalSpeed, destination) {
  const range = greatCircle(start, destination).distanceM;
  const mean = (start.speedMps + SPEED_MPS) / 2;
  const durationS = clamp((range - INBOUND_M) / mean, 200, 720);
  const altitudeM = Math.min(CRUISE_M, start.altitudeM + durationS * 15);
  const speed = t => lerp(start.speedMps, SPEED_MPS, smoothstep(0, durationS, t));
  // Integral of horizontal speed.
  function distance(t) {
    const u = t / durationS;
    return t * lerp(start.speedMps, SPEED_MPS, u * u * (1 - .5 * u));
  }

  // Precompute only the first 180 seconds, in one-second arcs. Steer by
  // coordinated bank, easing to wings level as the course error closes.
  const axes = surfaceAxes(start), h = start.headingDeg * DEG;
  const up = new Vector3().setFromMatrix3Column(axes, 1);
  const forward = new Vector3(Math.sin(h), 0, -Math.cos(h)).applyMatrix3(axes);
  const target = new Vector3().setFromMatrix3Column(surfaceAxes(destination), 1);
  const axis = new Vector3(), nodes = [];
  const join = 180;
  for (let t = 0; t <= join; t++) {
    axis.crossVectors(up, forward).normalize();
    const error = Math.atan2(-target.dot(axis), target.dot(forward));
    const v = speed(t);
    const bank = clamp(-Math.atan(error * v / (8 * G0)), -.37, .37) * smoothstep(3, 12, t);
    nodes.push({ up: up.clone(), forward: forward.clone(), bank });
    const half = .5 * G0 * Math.tan(bank) / v;
    forward.applyAxisAngle(up, half);
    axis.crossVectors(up, forward).normalize();
    up.applyAxisAngle(axis, (distance(t + 1) - distance(t)) / ROUTE_RADIUS_M).normalize();
    forward.crossVectors(axis, up).applyAxisAngle(up, half);
  }

  const arc = greatCircle(readCourse(nodes[join].up, nodes[join].forward, {}), destination);
  const climbM = distance(durationS), joinM = distance(join);
  const cruiseM = Math.max(0, arc.distanceM - (climbM - joinM) - INBOUND_M);

  function sample(t) {
    const alongM = distance(t), u = t / durationS;
    let point, bankRad = 0;
    if (t < join) {
      const i = Math.floor(t), a = nodes[i], b = nodes[i + 1];
      point = readCourse(up.lerpVectors(a.up, b.up, t - i), forward.lerpVectors(a.forward, b.forward, t - i), {});
      bankRad = lerp(a.bank, b.bank, t - i);
    } else point = arc.at(alongM - joinM);
    // Cubic Hermite height matches vertical speed at release and level-off.
    point.altitudeM = lerp(start.altitudeM, altitudeM, smoothstep(0, 1, u)) + verticalSpeed * t * (1 - u) ** 2;
    point.speedMps = speed(t);
    point.pitchRad = lerp(start.pitchRad, 2 * DEG, smoothstep(0, 1, u));
    point.bankRad = bankRad;
    point.gear = 1 - smoothstep(0, 15, t);
    point.flap = start.flap * (1 - smoothstep(20, 60, t));
    return { ...point, alongM };
  }

  function cruise(metres) {
    return { ...arc.at(climbM - joinM + metres), speedMps: SPEED_MPS, altitudeM,
      pitchRad: 2 * DEG, bankRad: 0, gear: 0, flap: 0, alongM: metres };
  }
  return { durationS, climbM, cruiseM, sample, cruise };
}
