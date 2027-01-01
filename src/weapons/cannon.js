import { Vector3 } from 'three';

// One short arcade trace represents a three-round pulse. Sample only the
// local training scene, stopping at terrain, obstacles or a protected area.
const interval = .05;
export function createCannon({ fx, world, holy, hit, sound }) {
  const from = new Vector3(), to = new Vector3(), nose = new Vector3();
  let held = false, wait = 0, flash, voice, tail = 0;
  function stop() {
    held = false;
    tail = 0;
    flash?.end();
    voice?.end();
    flash = voice = null;
  }
  function pulse() {
    for (let d = 4; d <= 1800; d += 4) {
      to.copy(from).addScaledVector(nose,d);
      if (holy?.(to.x,to.z)) return;
      if (hit?.(to,.25)) {
        fx?.airBurst(to,null,.2,0);
        break;
      }
      if (to.y <= world.getGroundHeight(to.x,to.z)) {
        if (world.isWater?.(to.x,to.z)) fx?.waterBurst(to,.14);
        else fx?.groundBurst(to,.12,0);
        break;
      }
      if (world.hitTest?.(to.x,to.y,to.z,.1)) break;
    }
    fx?.tracer(from,to,.11,.12);
  }
  function update(dt,view,stores) {
    if (dt < 0 || (!held && !tail && wait <= 0)) return;
    const p = view.position;
    if (view.onGround || view.crashed || holy?.(p.x,p.z)) return stop();
    nose.set(0,0,-1).applyQuaternion(view.quaternion);
    from.set(-.36,-.35,-7).applyQuaternion(view.quaternion).add(p);
    if (holy?.(from.x,from.z)) return stop();
    wait -= dt;
    tail = Math.max(0,tail-dt);
    while (held && wait <= 0 && stores.fireGun()) {
      pulse();
      wait += interval;
      tail = .075;
      if (!stores.gun) held = false;
    }
    wait = Math.max(0,wait);
    if (!tail) { if (!held) stop(); return; }
    flash ??= fx?.gun();
    voice ??= sound()?.cannon();
    flash?.move(from,nose,1);
    voice?.move(from,view.velocity,1);
  }
  return {
    press(view,stores) {
      if (held || !stores.gun) return;
      held = true;
      // Give a tap its first pulse even between animation frames.
      if (!wait) update(0,view,stores);
    },
    release() { held = false; },
    update, stop,
    reset() { stop(); wait = 0; },
    get active() { return held || tail > 0; },
  };
}
