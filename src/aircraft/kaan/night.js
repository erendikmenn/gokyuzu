// KAAN's cockpit lighting is not published. Known: one wide display for the whole panel (tusas.com, "Large Area Display"), fit for night
// vision goggles (its maker on the LAD-208: yuzde100yerli.com, 19 March 2023). So the rest follows the standard for such a cockpit, MIL-STD-3009:
// lettering lit from behind and shaded lamps, both in NVIS Green A. Where the lamps hang and how bright they burn: estimates.
import { NVIS_GREEN } from '../cockpit-night.js';

/** Metres from the pilot's eye: x right, y up, z aft. Boxes: u0, v0, u1, v1 of the placards' texture. */
export const NIGHT = {
  id: 'kaan', print: 'placards',
  lamps: [
    { from: [-.33, -.49, -.70], to: [.33, -.25, -.70], down: [0, .12, 1], color: [.62, .86, 1], power: .024, size: .14 },      // the display: on hands, knees and side panels
    { from: [.36, -.172, -.592], to: [.46, -.172, -.592], down: [0, -1, -.2], color: NVIS_GREEN, power: .005, size: .09, both: true },      // under the coaming, over the side panels
    { from: [.42, -.37, -.50], to: [.42, -.31, .15], down: [-.3, -1, 0], color: NVIS_GREEN, power: .012, size: .17, both: true },      // under the rail, over each console
  ],
  ink: {
    color: NVIS_GREEN, power: .42, black: [.12, .42], signal: .6,
    plates: [[-.01, -.01, 1.01, .352], [.85, .355, 1.01, .48], [-.01, .502, .2625, .79], [.267, .502, .4975, .6985], [.517, .592, .975, .717]],
    signals: [[-.01, .7935, .290, .8595]],
  },
  fill: { color: [.5, 1, .85], power: .009, reach: 1.0, at: [0, -.36, -.42] },
};
