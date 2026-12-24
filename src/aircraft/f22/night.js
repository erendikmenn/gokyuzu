// The F-22's cockpit at night. Known: colour displays, and "extended life, self-balancing, electroluminescent (EL) edge-lit panels" with an
// even light, the whole fit for night vision goggles (globalsecurity.org, "F-22 Raptor Cockpit"). The colour of the panels is not in the open
// sources found, so it follows the standard for such cockpits, MIL-STD-3009: NVIS Green A. Where the lamps hang and how bright they burn: estimates.
import { NVIS_GREEN } from '../cockpit-night.js';

const px = (...b) => b.map((v) => v / 1900);      // (measured on the atlas at 1900 px)

/** Metres from the pilot's eye: x right, y up, z aft. Boxes: u0, v0, u1, v1 of the atlas. */
export const NIGHT = {
  id: 'f22',
  lamps: [
    { from: [-.33, -.47, -.72], to: [.33, -.47, -.72], down: [0, .12, 1], color: [.62, .86, 1], power: .015, size: .14 },      // the displays: on hands, knees and side panels
    { from: [-.34, -.225, -.60], to: [.34, -.225, -.60], down: [0, -1, -.35], color: NVIS_GREEN, power: .006, size: .11 },      // under the hood, down the main panel
    { from: [.47, -.36, -.50], to: [.47, -.36, .30], down: [-.3, -1, 0], color: NVIS_GREEN, power: .013, size: .20, both: true },      // under the rail, over each console
  ],
  ink: {
    color: NVIS_GREEN, power: .62, grey: [.07, .3], keys: [.05, .2],
    // COMM, SENSORS, landing gear, HOOK, ECS, EXT LIGHTS, FUEL, ENGINE, CNI, ELECT, BIT, OXYGEN, INT LIGHTS, throttle, oxygen hose, circuit breakers
    sheets: [px(129, 667, 206, 798), px(207, 667, 281, 798), px(299, 640, 342, 768), px(284, 766, 344, 896), px(533, 633, 606, 762), px(634, 657, 710, 794),
      px(711, 657, 795, 789), px(820, 703, 902, 836), px(1194, 710, 1277, 847), px(1194, 849, 1277, 976), px(1130, 1027, 1212, 1157), px(1139, 1450, 1216, 1582),
      px(1190, 1599, 1260, 1726), px(961, 1183, 1024, 1340), [...px(708, 790, 792, 942), .3], px(0, 983, 78, 1165)],
  },
  fill: { color: [.5, 1, .85], power: .008, reach: 1.0, at: [0, -.36, -.40] },
};
