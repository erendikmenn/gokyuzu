// What the pilot sees (pilot.js step(w)): read from the flight (the model in Node, the FlightView in the page), the mission's runtime and the world.
// Attitude rates and the forward acceleration come from what it saw a moment ago, as a player reads them. No imports.
const D = Math.PI / 180, KT = 0.514444;
const wrap = (d) => ((d % 360) + 540) % 360 - 180;
export function createLook({ world, ends, spec, lever = () => null }) {
  let was = null, q = 0, p = 0, ax = 0, ay = 0, t = 0, start, begun = false;
  const top = (x, z) => { const h = world.getGroundHeight(x, z); return Math.max(h, world.region ? 0 : h); };
  return (f, rt, dt) => {
    const P = f.position, V = f.velocity, v = Math.hypot(V.x, V.y, V.z); t += dt;
    if (was && dt > 1e-4) {
      const k = 1 - Math.exp(-dt / 0.06), a = 1 - Math.exp(-dt / 0.3);
      q += ((f.pitch - was.pitch) / dt - q) * k; p += (wrap(f.roll - was.roll) / dt - p) * k; ax += ((v - was.v) / dt - ax) * a; ay += ((V.y - was.vy) / dt - ay) * a;
    }
    was = { pitch: f.pitch, roll: f.roll, v, vy: V.y };
    const kt = f.ias / KT, obj = rt ? rt.objective : null;
    if (!begun) { begun = true; if (!f.onGround) start = kt; }   // (from the runway: no speed is given)
    const len = f.runwayLength ?? null;
    return { t, x: P.x, y: P.y, z: P.z, vx: V.x, vy: V.y, vz: V.z, hdg: f.heading, pitch: f.pitch, roll: f.roll, q, p, kt, gs: f.groundSpeed ?? Math.hypot(V.x, V.z), agl: f.agl, ax, ay,
      onGround: !!f.onGround, gear: f.gear, gearDown: !!f.gearHandleDown, flapIndex: f.flapsIndex ?? 0, speedbrake: f.speedbrake || 0, ap: !!(f.autopilot && f.autopilot.on), assist: !!(f.assist && f.assist.on), lever: lever() ?? f.throttle ?? 0, vapp: f.vSpeeds?.vapp, vr: f.vSpeeds?.vr,
      startKt: start, short: len != null && len < 1800, obj, sys: rt ? rt.systems : null, ends, rt, world, tail: f.tailStrikeDeg, spec, crashed: !!f.crashed, ground: top };
  };
}
void D;
