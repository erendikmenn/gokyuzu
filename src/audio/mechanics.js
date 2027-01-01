// Mechanical motion follows the game's continuous visual state. Samples can
// repeat between worker ticks. A brief tail bridges those gaps without leaving
// a timer that could fire after a reversal, pause or new flight.
import { clamp } from './util.js';
import { newWheels, trimWheels } from '../aircraft/b737/trim-wheels.js';

const STILL = -Infinity;

export function clearMechanics(I) {
  I.gearMoveT = I.flapT = I.canopyT = I.touchT = STILL;
  I.bumpDist = 0;
  I.impactAt = STILL;
  I.vsAir = I.s?.vs ?? 0;
  I.airborne = !I.s?.onGround;
  I.liftAt = STILL;
  I.noseDone = true;
  I.panelOpen = I.groundSpoilers = undefined;
  I.lightsKey = null;
  I.ptuT = STILL;
  I.notch = undefined;
}

/** What the aircraft carries over a pause (its model does, too), but not into a new flight. */
export function newFlight(I) {
  I.slatsOut = false;
  I.wheels = undefined;
  I.slat = undefined;
  I.chute = I.chuteT = I.flown = 0;
}

// All fixed-wing rigs publish the nose first, then the main wheels. A body
// skid or ditching is also onGround in the game, but has no tyre sounds.
export function wheelState(s, compression, ditched) {
  const wheels = s.onGround && !s.dead && !ditched && s.gear > .98;
  if (!compression || compression.length < 2) {
    s.noseContact = null;   // legacy preview without suspension data
    s.mainContact = !!wheels;
  } else {
    s.noseContact = !!wheels && compression[0] > 0;
    s.mainContact = false;
    if (wheels) for (let i = 1; i < compression.length; i++) {
      if (compression[i] > 0) { s.mainContact = true; break; }
    }
  }
  s.rolling = s.mainContact || !!s.noseContact;
}

export function updateContact(I, s, P, shot) {
  const now = s.t;
  if (!s.onGround) {
    if (P.onGround) I.liftAt = now;
    if (now - I.liftAt > 1) I.airborne = true;
    I.vsAir = s.vs;
    I.bumpDist = 0;
    if (now - I.touchT > .8) I.noseDone = true;
    return;
  }
  const rotor = I.profile.mech?.helicopter;
  const impact = now - I.impactAt < .3;
  const landed = rotor ? !P.onGround : s.mainContact && (!P.mainContact || impact);
  if (landed && (impact || I.airborne) && now - I.touchT > .8) {
    I.airborne = false;
    I.impactAt = STILL;
    I.touchT = now;
    const vs = Math.abs(impact ? I.impactSpeed : I.vsAir);
    if (I.profile.shots?.strut) shot(I, 'strut', { ext: .35 * clamp(.3 + vs / 3), int: .7 * clamp(.3 + vs / 3), rate: 1.08 - .12 * clamp(vs / 4), delay: .04 });
    if (rotor) shot(I, 'noseTouch', { ext: .6, int: .8 * clamp(.4 + vs / 2) });
    else if (s.gs > 12) {
      const gain = .6 * clamp(.55 + vs / 3.5, .5, 1.4);      // (a landing is felt more than heard)
      shot(I, vs > 2.3 ? 'touchdownHeavy' : 'touchdownLight', { ext: gain, int: gain * .9, rate: .94 + Math.random() * .12 });
      I.noseDone = false;
    }
  }
  if (rotor) return;
  // Separate simultaneous contacts slightly. A raised nose can stay off
  // the runway much longer than a fixed timer would suggest.
  if (!I.noseDone && now - I.touchT >= .08 && (s.noseContact ?? (s.pitch < 1.2 || now - I.touchT > 4))) {
    I.noseDone = true;
    shot(I, 'noseTouch', { ext: .5, int: .7 });
  }
  if (!s.rolling || s.gs <= 3 || now - I.touchT < .2) return;
  I.bumpDist += s.gs * s.dt;
  if (I.bumpDist >= 15.24) {
    I.bumpDist %= 15.24;
    const g = clamp(s.gs / 45) * (.6 + .4 * Math.random());
    shot(I, 'bump', { ext: .04 * g, int: (I.profile.bumpInt ?? .22) * g, rate: .9 + .2 * Math.random() });
  }
}

// What a landing gear does on the way. `G` (profile mech.gearSteps) holds the shares of the travel at which the model's own
// doors and legs start and stop: { open: doors open, lock: legs down and locked, shut: true when doors close again after it,
// bay: the share at which those doors stand open on the way up, when it is not `lock`, stow: where the sound of the wheels in
// their bay starts, when its strike is not at its beginning }.
function gearSteps(I, s, P, G, cabin, shot) {
  const down = s.gear > P.gear, pass = (x) => (down ? P.gear < x && s.gear >= x : P.gear > x && s.gear <= x);
  if (P.gear === 0 || P.gear === 1) shot(I, 'gearUnlock', { ext: .6, int: cabin * .8 });
  if (down && pass(G.open)) shot(I, 'gearDoor', { ext: .45, int: cabin * .55 });
  if (!down && pass(G.stow ?? G.open)) shot(I, 'gearLockUp', { ext: .5, int: cabin * .7 });
  if (down && pass(G.lock)) shot(I, 'gearLockDown', { ext: .7, int: cabin });
  if (!down && G.shut && pass(G.bay ?? G.lock)) shot(I, 'gearDoor', { ext: .45, int: cabin * .55 });
  if (s.gear === 0 || (s.gear === 1 && G.shut)) shot(I, 'gearDoorShut', { ext: .55, int: cabin * .75 });
}

/** Called before loop gains so both the latch and the motor use this sample. */
export function updateMotion(I, s, P, shot) {
  const mech = I.profile.mech;
  if (mech?.gear !== false) {
    const delta = s.gear - P.gear;
    if (mech?.gearSteps && s.gearHandle !== P.gearHandle) shot(I, 'gearLever', { ext: 0, int: .7 });
    if (delta !== 0) {
      const cabin = mech?.gearClunkInt ?? .8;
      if (mech?.gearSteps) {
        gearSteps(I, s, P, mech.gearSteps, cabin, shot);
        I.gearMoveT = s.gear === 0 || s.gear === 1 ? STILL : s.t;
      } else if (s.gear === 0 || s.gear === 1) {
        I.gearMoveT = STILL;
        shot(I, s.gear ? 'gearLockDown' : 'gearLockUp', { ext: .7, int: cabin });
      } else {
        if (P.gear === 0 || P.gear === 1) shot(I, 'gearUnlock', { ext: .6, int: cabin * .8 });
        I.gearMoveT = s.t;
      }
    }
  }
  s.gearMoving = s.t - I.gearMoveT < .15 ? 1 : 0;

  if (mech?.canopy && s.canopy !== P.canopy) {
    if (P.canopy === 0) shot(I, 'canopyUnlock', { ext: .5, int: .8 });
    if (s.canopy === 0) {
      shot(I, 'canopyLock', { ext: .5, int: .9 });
      if (!mech.doors) shot(I, 'canopySeal', { ext: .1, int: .5, delay: .25 });
    } else if (s.canopy === 1 && I.profile.shots?.canopyStop) shot(I, 'canopyStop', { ext: .5, int: .8 });
    I.canopyT = s.canopy === 0 || s.canopy === 1 ? STILL : s.t;
  }
  s.canopyMoving = s.t - I.canopyT < .15 ? 1 : 0;

  // A320 detent 1 only moves the slats. The 737's first detents move
  // much more slowly than the threshold used to ignore automatic trim.
  const change = Math.abs(s.flaps - P.flaps);
  if (mech?.flapLever) {
    if (s.flapsIndex !== P.flapsIndex) shot(I, 'flapLever', { ext: 0, int: .8 });
    if (change > 1e-6 || Math.abs(s.slats - P.slats) > 1e-6) I.flapT = s.t;
  } else if (change > .03 * s.dt) I.flapT = s.t;
  s.flapMoving = s.t - I.flapT < .15 ? 1 : 0;

  // (mech.panel false: F-22, F-35 and KAAN brake with their rudders and flaperons, no panel strikes a stop.)
  // Airliners can arm their lever on the ground with panels still stowed.
  // The automatic extension can also start with flight spoilers already out.
  I.panelOpen ??= P.brakePanel > .05;
  I.groundSpoilers ??= P.onGround && P.brakePanel > .5;
  // (737: the lever runs back by itself at touchdown, driven by its own motor; the A320's stays where it is.)
  if (!I.panelOpen && s.brakePanel > .05) {
    if (mech?.spoilers && s.onGround) {
      shot(I, 'spoiler', { ext: .6, int: .7 });
      if (I.profile.shots?.brakeLever) shot(I, 'brakeLever', { ext: 0, int: .8 });
      I.groundSpoilers = true;
    } else if (mech?.panel !== false) shot(I, 'speedbrake', { ext: .5, int: .7 });
    I.panelOpen = true;
  } else if (I.panelOpen && s.brakePanel < .015) {
    if (mech?.panel !== false) shot(I, 'speedbrake', { ext: .5, int: .45 });
    I.panelOpen = I.groundSpoilers = false;
  } else if (mech?.spoilers && !I.groundSpoilers && s.onGround && s.brakePanel > .5) {
    shot(I, 'spoiler', { ext: .6, int: .7 });
    if (I.profile.shots?.brakeLever) shot(I, 'brakeLever', { ext: 0, int: .8 });
    I.groundSpoilers = true;
  }

  // the burner gate of the throttle quadrant, in both directions
  if (mech?.gate && (s.thr > mech.gate) !== (P.thr > mech.gate)) shot(I, 'throttleGate', { ext: 0, int: .6 });

  // A320: the thrust levers fall into notches, IDLE, CL, FLX/MCT and TO/GA (the marks of its model, leverAngle()). Between idle
  // and CL they are free, and so they are behind idle, in reverse. With the autothrust flying they stay at CL while the thrust
  // changes; what alpha floor and the assisted approach do to the thrust is no lever pulled by a hand, so it is silent, too. A
  // lever that rests on the edge of a notch does not rattle: it has to leave by half a hundredth of its travel. (The click waits
  // a moment for the lever of the model, which glides after the hand.)
  if (mech?.notches) {
    const N = mech.notches, x = s.rev > .05 ? -1 : s.athr && !s.onGround ? (N[1][0] + N[1][1]) / 2 : s.thr, was = I.notch;
    const inside = (n, m) => x >= n[0] - m && x <= n[1] + m;
    const now = was >= 0 && inside(N[was], .005) ? was : N.findIndex((n) => inside(n, 0));
    if (now !== was && now >= 0 && was !== undefined && !s.athrMode && !s.assistThr) shot(I, 'thrustNotch', { ext: 0, int: .6, delay: .06 });
    I.notch = now;
  }

  // F-4: the slats go out and in at a fixed angle of attack, by themselves, and stay out with the flaps down. The rule and
  // the travel are its model's (src/aircraft/f4/model.js); the strike of the sample falls on the end of the travel.
  if (mech?.slats) {
    const S = mech.slats, out = s.flaps > .05 || (!s.onGround && s.aoa > (I.slatsOut ? S.close : S.open));
    const was = I.slat ?? +out, left = Math.abs(out - was), lead = S.lead / S.time;
    I.slatsOut = out;
    I.slat = was + clamp(out - was, -s.dt / S.time, s.dt / S.time);
    if (left > lead && Math.abs(out - I.slat) <= lead) shot(I, 'slats', { ext: .35, int: .45 });
  }

  // F-4: brake parachute, again by its model's rule (chutePose): out by itself on the landing roll with the nose wheel down
  // and the throttles back, let go at the end of the roll or when the power comes up again.
  if (mech?.chute) {
    const C = mech.chute;
    if (!s.onGround) { I.chute = 0; I.flown = Math.min(10, (I.flown || 0) + s.dt); }
    else {
      if (s.gs < C.slowest) I.flown = 0;
      if (!I.chute && I.flown > 4 && s.noseContact && s.gs > C.slowest + 8 && s.gs < C.fastest && s.thr < .3) {
        I.chute = 1; I.chuteT = s.t; I.flown = 0;
        shot(I, 'chute', { ext: .9, int: .75 });
      } else if (I.chute === 1 && (s.gs < C.slowest || s.thr > .7)) { I.chute = 2; shot(I, 'chuteDrop', { ext: .6, int: .6 }); }
    }
    s.chute = I.chute === 1 ? clamp((s.t - I.chuteT - .8) / .8) : 0;
  }

  // 737: the big stabilizer trim wheels beside the thrust levers, for as long as those of its model turn
  if (mech?.trimWheel) s.trimMoving = trimWheels(I.wheels ??= newWheels(), s.trim, s.dt, s.onGround).on ? 1 : 0;

  // A320 power transfer unit: one engine's hydraulics carry the other's. It barks while something moves or, on the ground,
  // for as long as one engine is stopped.
  if (mech?.ptu) {
    const one = s.eng?.length === 2 && s.eng[0].burning !== s.eng[1].burning;
    if (one && ((s.onGround && s.gs < 40) || s.gearMoving || s.flapMoving)) I.ptuT = s.t;
    s.ptu = one && s.t - I.ptuT < 2 ? 1 : 0;
  }
}
