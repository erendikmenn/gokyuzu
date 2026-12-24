// The 737-800's flight deck at night, from its Flight Crew Operations Manual (chapter 1, "Flight Deck Lighting"): each panel and instrument has
// its own integral lights, the glareshield gives the background light for the main panels (BACKGROUND, incandescent), flood lights shine on the
// mode control panel (AFDS FLOOD) and from overhead on the thrust levers (FLOOD). The domes are out in flight. Brightness and shade: estimates.

const WARM = [1, .78, .50];      // (dimmed incandescent lamps, as the adapted eye sees them)
const DESK = .53;                // the middle of the deck, right of the captain's eye

/** Metres from the captain's eye: x right, y up, z aft. Boxes: u0, v0, u1, v1 of the panel atlas (blender/aircraft/b737/fdlayout.py). */
export const NIGHT = {
  id: 'b737', print: 'fd_panel',
  lamps: [
    { from: [-.13, -.58, -.70], to: [1.19, -.58, -.70], down: [0, .1, 1], color: [.72, .86, 1], power: .05, size: .20 },      // the display units: on hands, wheel and knees
    { from: [-.25, -.365, -.565], to: [1.31, -.365, -.565], color: WARM, power: .042, size: .12 },      // BACKGROUND: under the glareshield, down the main panel
    { from: [.10, -.215, -.535], to: [.96, -.215, -.535], down: [0, -.8, -.6], color: WARM, power: .018, size: .07 },      // AFDS FLOOD: on the mode control panel
    { from: [DESK, .33, .02], down: [0, -1, -.16], color: WARM, power: .11, size: .05, spot: [.955, .985] },      // FLOOD: from the overhead panel on the thrust levers
  ],
  ink: {
    color: WARM, power: .8, grey: [.015, .05], share: .005,
    // main panel, glareshield, forward electronic panel, control stand, aft electronic panel, overhead forward and aft, side consoles, side walls
    sheets: [[-.01, .0684, .7705, .2775, 1.6], [-.01, -.01, .8206, .0655, .6], [-.01, .281, .3009, .4292, .5], [-.01, .4314, .1127, .701], [.7723, .0684, .968, .3769], [.3841, .281, .7067, .6601],
      [.7088, .3807, .9826, .5041], [.303, .281, .3449, .4963], [.1148, .4314, .1567, .6467], [.8814, .6521, .9814, .7336, .4], [.7266, .6678, .8266, .7492, .4]],
  },
  fill: { color: [1, .84, .66], power: .035, reach: 1.7, at: [DESK, -.36, -.30] },
};
