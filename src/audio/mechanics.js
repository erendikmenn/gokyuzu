// Mechanical motion follows the game's continuous visual state. Samples can
// repeat between worker ticks. A brief tail bridges those gaps without leaving
// a timer that could fire after a reversal, pause or new flight.
const STILL = -Infinity;

export function clearMechanics(I) {
  I.gearMoveT = I.flapT = I.canopyT = I.touchT = STILL;
  I.canopySimEnd = I.bumpDist = I.vsAir = 0;
  I.noseDone = true;
  I.lightsKey = null;
  I.timers.length = 0;
}

/** Called before loop gains so both the latch and the motor use this sample. */
export function updateMotion(I, s, P, shot) {
  const mech = I.profile.mech;
  if (mech?.gear !== false) {
    const delta = s.gear - P.gear;
    if (delta !== 0) {
      const cabin = mech?.gearClunkInt ?? .8;
      if (s.gear === 0 || s.gear === 1) {
        I.gearMoveT = STILL;
        shot(I, s.gear ? 'gearLockDown' : 'gearLockUp', { ext: .7, int: cabin });
      } else {
        if (P.gear === 0 || P.gear === 1) shot(I, 'gearUnlock', { ext: .6, int: cabin * .8 });
        I.gearMoveT = s.t;
      }
    }
  }
  s.gearMoving = s.t - I.gearMoveT < .15 ? 1 : 0;

  // A320 detent 1 only moves the slats. The 737's first detents move
  // much more slowly than the threshold used to ignore automatic trim.
  const change = Math.abs(s.flaps - P.flaps);
  if (mech?.flapLever) {
    if (s.flapsIndex !== P.flapsIndex) shot(I, 'flapLever', { ext: 0, int: .8 });
    if (change > 1e-6 || Math.abs(s.slats - P.slats) > 1e-6) I.flapT = s.t;
  } else if (change > .03 * s.dt) I.flapT = s.t;
  s.flapMoving = s.t - I.flapT < .15 ? 1 : 0;
}
