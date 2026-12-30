// The crew's help in the hover. On the rescue versions of this helicopter the hoist operator has a small trim stick of his
// own ("crew hover"): with the hover hold on he moves the helicopter the last metres himself, slowly, because he sees the
// person below and the pilot does not. Here: a slow helicopter close to the point gets its hover hold switched on (with the
// assistance layer on), and while the pilot's hands are still the crew brings it over the point and to the height they need.
// Any stick wins at once; a held forward stick lets the hold go, and so does the pilot's own key: for eight seconds nobody puts it back on. Without the assistance layer nobody engages anything: he is
// told once a task that there is a hold, and one he switched on himself is trimmed all the same. No DOM, no three.js.
import { clamp, DEG } from '../../util.js';

const STILL = 0.06;
/** o: { engage (m), far (m the crew can bring it from), v (m/s), help: true | 'side' (not the height) } */
export function createCrewHover(o = {}) {
  const out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
  let goal = null, mine = false, still = 0, leverStill = 0, push = 0, wait = 0, done = false, slow = 0, held = false, lever = null, jumped = false;
  const c = {
    active: false,          // trimming now
    onEngage: null, onRelease: null, onOffer: null,
    get engaged() { return mine; },
    /** p: { x, y (surface), z, h (wanted height over y), engage?, far?, side? (a landing: down to h, never up again), arm? (m right of its middle: that is what goes over the point) } | null (the job is done: a forward stick lets go). */
    aim(p) { goal = p; done = !p; push = 0; slow = 0; if (p) wait = 0; },
    reset() { goal = null; mine = false; still = 0; leverStill = 0; push = 0; wait = 0; done = false; slow = 0; held = false; lever = null; jumped = false; c.active = false; },
    control(inp, dt, f) {
      c.active = false;
      if (!(dt > 0) || !f || f.crashed) return inp;
      const ap = f.autopilot, on = !!(ap && ap.on), hover = on && ap.mode === 'hover';
      if (wait > 0) wait -= dt;
      // (a swipe of the lever or a number key: the model lets go of the hold by itself, in the same frame or the next; nobody asked for that)
      const jump = lever !== null && Math.abs(inp.throttle - lever) > 0.12; lever = inp.throttle;
      if (held && !on && !f.onGround && !jump && !jumped) wait = 8;      // (O or the button: it came back on in the next frame, under his hand)
      jumped = jump;
      if (!on) mine = false;
      held = hover;
      const p = f.position, v = f.velocity, gs = Math.hypot(v.x, v.z);
      const stick = Math.abs(inp.pitch) > STILL || Math.abs(inp.roll) > STILL;
      still = stick ? 0 : still + dt;
      // (with the hold on the model leaves the lever at its own collective: what differs is the pilot's hand)
      leverStill = Math.abs(inp.throttle - f.collective) > 0.0025 ? 0 : leverStill + dt;
      // the pilot wants away: forward stick held → the hold goes (it would keep him to 20 kt)
      if (hover) {
        push = inp.pitch < -0.45 ? push + dt : 0;
        if (push > (done && mine ? 0.5 : 2.2)) { f.command('autopilot'); mine = held = false; push = 0; wait = 8; if (c.onRelease) c.onRelease(); return inp; }
      }
      if (!goal || f.onGround) return inp;
      const arm = goal.arm || 0, ha = arm ? f.heading * DEG : 0, dx = goal.x - p.x - arm * Math.cos(ha), dz = goal.z - p.z - arm * Math.sin(ha), d = Math.hypot(dx, dz), dh = goal.y + goal.h - p.y;
      if (!on) {
        const near = (goal.engage ?? o.engage ?? 40) + (gs * gs) / 2.6;     // (it stops in about v2 / 2.6 m)
        const closing = gs < 3 || (dx * v.x + dz * v.z) > 0.6 * gs * d || d < 12;
        if (f.assist && f.assist.on && wait <= 0 && d < near && gs < 15 && closing && Math.abs(dh) < 45 && f.agl > 4 && Math.abs(f.verticalSpeed) < 6 && push === 0) {
          f.command('autopilot');
          if (f.autopilot.on) { mine = held = true; still = 0; if (c.onEngage) c.onEngage(); }
        } else if (!(f.assist && f.assist.on) && slow >= 0 && d < near && gs < 12) { if ((slow += dt) > 1) { slow = -1; if (c.onOffer) c.onOffer(); } }
        return inp;
      }
      if (!hover || d > (goal.far ?? o.far ?? 130)) return inp;
      const side = still > 0.35, height = o.help !== 'side' && leverStill > 1.1 && (goal.side ? dh < -3 : Math.abs(dh) > 0.4);
      if (!side && !height) return inp;
      Object.assign(out, inp);
      if (side && d > (goal.slack || 0.8)) {
        const k = clamp(d * (arm ? 0.45 : 0.25), 0.35, d > 25 ? 5 : o.v ?? 3), h = f.heading * DEG, ex = (dx / d) * k, ez = (dz / d) * k;
        out.pitch = -(ex * Math.sin(h) - ez * Math.cos(h)) / 10;            // (the hold's own scale: full stick 10 / 8 m/s)
        out.roll = (ex * Math.cos(h) + ez * Math.sin(h)) / 8;
        c.active = true;
      }
      if (height) {
        // the lever is the hold's height beeper: 30 m a full travel
        const want = f.agl + dh, v = clamp(Math.abs(dh) * 0.22, 0.7, 2.8) * dt, step = clamp(want - ap.altitude, -v, v);
        out.throttle = clamp(inp.throttle + step / 30, 0, 1);
        c.active = true;
      }
      return out;
    },
  };
  return c;
}
