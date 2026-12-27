// Kinematic route demonstrator, independent of the regional flight models and terrain. Move on the
// geodetic unit sphere, then locate the pose at flight height on WGS84. Never integrate in a flat map.
import { Matrix3, Vector3 } from 'three';
import { greatCircle, localFrame, readCourse, rebasePose, ROUTE_RADIUS_M, surfaceAxes } from './geo.js';

const RAD = Math.PI / 180;
export const REBASE_M = 16000;
export const SPEED_MPS = 240;

export function createJourney(start, destination, altitudeM = 10668) {
  const point = { lat: start.lat, lon: start.lon, altitudeM };
  const pose = { position: new Vector3(), forward: new Vector3(), up: new Vector3(), velocity: new Vector3() };
  const axes = new Matrix3(), normal = new Vector3(), heading = new Vector3(), side = new Vector3();
  const target = new Vector3().setFromMatrix3Column(surfaceAxes(destination), 1);
  const flight = { frame: localFrame(point), pose, point, rebases: 0, guided: true, arrived: false,
    route: greatCircle(start, destination), remainingM: 0, step, direct, seek };
  let alongM = 0;

  function publish(climb) {
    const frame = flight.frame;
    frame.toLocal(point, pose.position);
    pose.forward.copy(heading).applyMatrix3(frame.inverse);
    pose.up.copy(normal).applyMatrix3(frame.inverse);
    pose.velocity.copy(pose.forward).multiplyScalar(flight.arrived ? 0 : SPEED_MPS).addScaledVector(pose.up, climb);
    if (pose.position.lengthSq() >= REBASE_M * REBASE_M) {
      flight.frame = localFrame(point);
      rebasePose(pose, frame, flight.frame);
      flight.rebases++;
    }
  }

  function follow(metres, climb) {
    alongM = Math.max(0, Math.min(flight.route.distanceM, metres));
    flight.guided = true;
    flight.remainingM = flight.route.distanceM - alongM;
    flight.arrived = flight.remainingM === 0;
    const height = point.altitudeM;
    flight.route.at(alongM, point);
    point.altitudeM = height;   // fly over the airport, never descend to an assumed surface
    surfaceAxes(point, axes);
    normal.setFromMatrix3Column(axes, 1);
    const h = point.headingDeg * RAD;
    heading.set(Math.sin(h), 0, -Math.cos(h)).applyMatrix3(axes);
    publish(flight.arrived ? 0 : climb);
  }

  function seek(metres) { follow(metres, 0); }
  function direct() {
    flight.route = greatCircle(point, destination);
    seek(0);
  }

  /** Simulated seconds, pilot's turn this step (degrees right) and vertical speed (m/s). */
  function step(dt, turnDeg = 0, climbMps = 0) {
    if (flight.arrived || !(dt > 0)) return;
    const height = point.altitudeM;
    point.altitudeM = Math.min(18000, Math.max(1000, height + climbMps * dt));
    const climb = (point.altitudeM - height) / dt;
    if (flight.guided && !turnDeg) return follow(alongM + SPEED_MPS * dt, climb);

    // A turn releases guidance. Transport the tangent along the new arc, including over a pole.
    flight.guided = false;
    heading.applyAxisAngle(normal, -turnDeg * RAD);
    side.crossVectors(normal, heading).normalize();
    normal.applyAxisAngle(side, SPEED_MPS * dt / ROUTE_RADIUS_M).normalize();
    heading.crossVectors(side, normal);
    readCourse(normal, heading, point);
    flight.remainingM = ROUTE_RADIUS_M * Math.atan2(side.crossVectors(normal, target).length(), normal.dot(target));
    publish(climb);
  }

  seek(0);
  return flight;
}
