// The F-35's cockpit at night. Known: one wide display and no head-up display; the consoles dim, and its test pilots called it "some of the
// best internal cockpit lighting they've flown" (Air Force Materiel Command, 21 February 2012). The colour of its lamps is not in the open
// sources found, so it follows the standard for cockpits for night vision goggles, MIL-STD-3009: lettering lit from behind and shaded lamps
// in NVIS Green A. Where the lamps hang and how bright they burn: estimates.
import { NVIS_GREEN } from '../cockpit-night.js';

/** Metres from the pilot's eye: x right, y up, z aft. Boxes: u0, v0, u1, v1 of the atlas. */
export const NIGHT = {
  id: 'f35', print: 'atlas',
  lamps: [
    { from: [-.39, -.56, -.79], to: [.39, -.22, -.79], down: [0, .12, 1], color: [.62, .86, 1], power: .024, size: .14 },      // the display: on hands, knees and side panels
    { from: [.49, -.40, -.58], to: [.49, -.40, .25], down: [-.3, -1, 0], color: NVIS_GREEN, power: .014, size: .17, both: true },      // under the rail, over each console
  ],
  ink: {
    color: NVIS_GREEN, power: .5, black: [.05, .2],
    plates: [[-.01, -.01, .3435, 1.01], [.353, .159, .983, .2545], [.353, .526, .710, .743], [.726, .271, .944, .590]],
  },
  own: { glow: NVIS_GREEN.map((c) => c * .03) },      // the light strips in the keys and the throttle's slot: cyan by day; which colour they have, or whether it has them: estimate
  fill: { color: [.5, 1, .85], power: .009, reach: 1.0, at: [0, -.38, -.46] },
};
