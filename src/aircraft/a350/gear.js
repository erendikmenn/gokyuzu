import { Vector3, MathUtils } from 'three';
import spec from './spec.js';
import layout from './layout.json' with { type: 'json' };

const D = MathUtils.DEG2RAD, stroke = spec.gear.staticCompression / .35;
const smooth = MathUtils.smoothstep;

// Two pinned, fixed-length links. All points are in aircraft space except the
// pin, which rides the strut. No world matrix updates, even during retraction.
function brace(find, name, leg, side) {
  const upper = find('brace_' + name + '_upper'), lower = find('brace_' + name + '_lower');
  const pin = find('brace_' + name + '_pin');
  const normal = new Vector3(side, 0, side ? 0 : 1);
  const anchor = upper.position, end = pin.position.clone().add(leg.position);
  const first = lower.position.clone().sub(anchor);
  const second = end.clone().sub(lower.position);
  const l1 = first.length(), l2 = second.length();
  first.normalize();
  second.normalize();
  const line = new Vector3(), perp = new Vector3();
  return () => {
    end.copy(pin.position).applyQuaternion(leg.quaternion).add(leg.position);
    line.subVectors(end, anchor);
    const dist = line.length();
    const along = (dist * dist + l1 * l1 - l2 * l2) / (2 * dist);
    perp.copy(normal).multiplyScalar(-line.y);
    perp.y = line.dot(normal);
    lower.position.copy(anchor).addScaledVector(line, along / dist)
      .addScaledVector(perp, Math.sqrt(Math.max(0, l1 * l1 - along * along)) / dist);
    upper.quaternion.setFromUnitVectors(first, line.subVectors(lower.position, anchor).normalize());
    lower.quaternion.setFromUnitVectors(second, line.subVectors(end, lower.position).normalize());
  };
}

// Pivots live in the upper strut / sliding tube / tilting bogie frames.
// Solve in those frames so retraction and aircraft attitude cancel out.
function suspension(find, name, oleo, truck, main) {
  const top = find('torque_' + name + '_upper'), bottom = find('torque_' + name + '_lower');
  const pin = find('pin_' + name + '_upper').position;
  const length = pin.length(), restAngle = Math.atan2(pin.z, -pin.y);
  const body = main && find('damper_' + name + '_body'), rod = main && find('damper_' + name + '_rod');
  const arm = new Vector3();
  const rest = main && arm.subVectors(rod.position, body.position).clone().normalize();
  let lastY, lastPitch;
  return () => {
    if (lastY !== oleo.position.y) {
      lastY = oleo.position.y;
      const span = top.position.y - bottom.position.y - lastY;
      bottom.rotation.x = Math.acos(MathUtils.clamp(span / (2 * length), 0, 1)) - restAngle;
      top.rotation.x = -bottom.rotation.x;
    }
    if (main && lastPitch !== truck.rotation.x) {
      lastPitch = truck.rotation.x;
      arm.copy(rod.position).applyQuaternion(truck.quaternion).sub(body.position).normalize();
      body.quaternion.setFromUnitVectors(rest, arm);
      rod.rotation.x = body.rotation.x - lastPitch;
    }
  };
}

export function bindGear(find) {
  const legs = ['nose', 'main_L', 'main_R'].map((name, i) => {
    const side = [0, -1, 1][i], index = [0, 1, 3][i];
    const leg = find('gear_' + name), oleo = find('oleo_' + name), truck = find('truck_' + name);
    const rest = oleo.position.y, solve = brace(find, name, leg, side);
    const flex = suspension(find, name, oleo, truck, side);
    const bars = ['upper', 'lower'].map((key) => find('brace_' + name + '_' + key));
    const wheels = (side ? ['_F', '_A'] : ['']).map((suffix) => find('wheel_' + name + suffix));
    const radius = side ? layout.mainRadius : layout.noseRadius;
    let last;
    return (dt, v, raised, load) => {
      if (last === 1 && raised === 1) return;
      if (last !== raised) {
        last = raised;
        if (side) leg.rotation.z = -side * raised * 90 * D;
        else leg.rotation.x = raised * 95 * D;
        leg.visible = raised < 1;
        for (const bar of bars) bar.visible = leg.visible;
        solve();
      }
      const comp = v.gearCompression;
      const a = (comp?.[index] ?? (v.onGround ? .35 : 0)) * load;
      const b = side && comp?.[index + 1] != null ? comp[index + 1] * load : a;
      oleo.position.y = rest + ((a + b) * .5 - .35) * stroke;
      if (side) {
        // A350-900 pitch trimmer holds the unloaded beam 9.3° toe down.
        // Folding about Z turns that pitch into mirrored plan angles in the
        // bay, with the forward axles inboard. No steering of the main axles.
        const tilt = Math.asin((a - b) * stroke / layout.axleSpacing);
        const hang = 1 - smooth(Math.max(a, b), 0, .06);
        truck.rotation.x = MathUtils.lerp(tilt, -9.3 * D, hang);
      } else truck.rotation.y = -(v.steer || 0) * load;
      flex();
      if (v.wheelSpeed) {
        for (const wheel of wheels) wheel.rotation.x = (wheel.rotation.x - v.wheelSpeed * dt / radius) % (Math.PI * 2);
      }
    };
  });
  const doors = ['nose_L', 'nose_R', 'main_L', 'main_R'].map((key) => find('gear_door_' + key));
  let previous, raised, load;
  return (dt, v) => {
    const down = v.gear ?? 1;
    if (previous !== down) {
      // Centre the nose wheels and unload the oleos before leaving downlock.
      load = smooth(down, .87, 1);
      raised = 1 - smooth(down, .16, .87);
      const open = smooth(down, 0, .16) * (1 - load);
      // Outboard nose hinges, inboard main hinges. The curved main leaves
      // must be vertical at the keel before either truck starts inboard.
      const angle = open * 90 * D;
      doors[0].rotation.z = doors[3].rotation.z = -angle;
      doors[1].rotation.z = doors[2].rotation.z = angle;
      previous = down;
    }
    for (const step of legs) step(dt, v, raised, load);
  };
}
