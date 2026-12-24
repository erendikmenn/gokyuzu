// The A320's flight deck at night, from its Flight Crew Operating Manual (DSC-33-10, "Cockpit lighting") and the maker's training manual (ATA 33):
// all instruments and panels have integral lighting (the lit legends in the panels' emissive maps), four flood lights under the glareshield shine
// on the main panel, one in the middle of the overhead panel on the pedestal, and each pilot has lights over the side console; incandescent. The
// domes are out in flight. Brightness and shade: estimates.

const WARM = [1, .78, .50];      // (dimmed incandescent lamps, as the adapted eye sees them)
const DESK = .53;                // the middle of the deck, right of the captain's eye

/** Metres from the captain's eye: x right, y up, z aft. */
export const NIGHT = {
  id: 'a320neo', print: 'ck_panelA_baked',
  lamps: [
    { from: [-.13, -.41, -.74], to: [1.19, -.41, -.74], down: [0, .1, 1], color: [.72, .86, 1], power: .045, size: .20 },      // the display units: on hands, table and knees
    { from: [-.30, -.295, -.60], to: [1.36, -.295, -.60], down: [0, -1, -.2], color: [1, .69, .38], power: .023, size: .12 },      // FLOOD LT MAIN PNL: under the glareshield
    { from: [DESK, .50, -.05], down: [0, -1, -.08], color: WARM, power: .07, size: .05, spot: [.93, .975] },      // FLOOD LT PED: from the overhead panel on the pedestal
    { from: [1.50, -.36, -.42], to: [1.50, -.36, .15], down: [.25, -1, 0], color: WARM, power: .006, size: .12, both: true, mid: DESK },      // CONSOLE/FLOOR
  ],
  quiet: [[.788, .01, .80, .22], [.870, .01, .880, .22], [.372, .010, .415, .032]],      // a green line on the thrust quadrant, the registration's placard: not lit in the photographs seen
  fill: { color: [1, .84, .66], power: .025, reach: 1.7, at: [DESK, -.34, -.30] },
};
