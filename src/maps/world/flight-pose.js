// Read-only bridge from a JS or WASM FlightView expressed in a WORLD tangent frame. Never modify a
// snapshot (or assume the regional UTM maps already use this frame). Output is reused on each read.
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

export function createFlightPoseReader() {
  const pose = { point: {}, position: new Vector3(), velocity: new Vector3(), quaternion: new Quaternion(),
    forward: new Vector3(), up: new Vector3() };
  const rotation = new Matrix3(), matrix = new Matrix4(), attitude = new Quaternion(), offset = new Vector3();
  let source, target;
  return function read(view, from, to) {
    if (source !== from || target !== to) {
      source = from;
      target = to;
      rotation.multiplyMatrices(to.inverse, from.axes);
      attitude.setFromRotationMatrix(matrix.setFromMatrix3(rotation));
      offset.subVectors(from.origin, to.origin).applyMatrix3(to.inverse);
    }
    from.toGlobal(view.position, pose.point);
    pose.position.copy(view.position).applyMatrix3(rotation).add(offset);
    pose.velocity.copy(view.velocity).applyMatrix3(rotation);
    pose.quaternion.multiplyQuaternions(attitude, view.quaternion);
    pose.forward.set(0, 0, -1).applyQuaternion(pose.quaternion);
    pose.up.set(0, 1, 0).applyQuaternion(pose.quaternion);
    return pose;
  };
}
