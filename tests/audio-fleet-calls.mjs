// Alternate scenario book for tools/audio/offline.mjs. See docs/audio/filo-kokpit.md.
import { pilot, move } from '../tools/audio/scenarios.mjs';

function calls(spec, quiet) {
  const P = pilot(spec), { f, heli } = P, jet = spec.category === 'fighter';
  P.air(jet ? 220 : heli ? 25 : 70, jet ? 350 : heli ? 150 : 170);
  P.power(jet ? 1 : heli ? 0.75 : 0.4, jet ? 1 : 0);
  if (jet) {
    f.gear = 0;
    f.gearHandleDown = false;
  } else if (!heli) {
    f.flaps = f.slats = 1;
    f.flapsIndex = spec.flapDetents.length - 1;
    f.verticalSpeed = f.velocity.y = -3.5;
  }
  return {
    flight: f, dur: 12, segs: [{ id: 'all', t0: 0, t1: 12 }],
    at(t, dt, cam, audio) {
      if (t === 0 && quiet) audio.setAlertPrefs({ voice: 'off', chimes: false });
      if (jet) f.warnings.pullUp = t >= 4 && t < 7;
      if (heli) {
        f.rotorRPM = t >= 4 && t < 10 ? 0.91 : 1;
        f.torque = 0.72;
      }
      move(f, dt);
      f.altitude = f.agl = f.position.y;
      cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4);
      cam.updateMatrixWorld();
      return { view: 'cockpit' };
    },
  };
}

export const SCENARIOS = { calls: spec => calls(spec, false), quiet: spec => calls(spec, true) };
