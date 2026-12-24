// The F-5's cockpit lighting is white. T.O. 1F-5E-1 (section I, "Lighting equipment"): flight and engine instruments "white-lighted by
// internal lamps", "integral backlighting" in consoles, pedestal and panels, floodlights with white light on the instrument panel and on
// each console. Its older sister says the same: T.O. 1T-38A-1 (1 November 1967), "white floodlights", two of them over the instrument
// panel. The F-5A's and the NF-5A's own books were not at hand: that they agree with both is an estimate. So are the lamps' places, every
// brightness and the touch of blue (aviation white is filtered so that a dimmed lamp does not turn yellow).
const WHITE = [.80, .92, 1];
/** Metres from the pilot's eye (cockpit_layout.py: station 5.72, height 2.30): x right, y up, z aft. Boxes: u0, v0, u1, v1 of the atlas. */
export const NIGHT = {
  id: 'nf5',
  lamps: [
    { from: [-.20, -.182, -.727], to: [.20, -.182, -.727], down: [0, -1, -.25], color: WHITE, power: .013, size: .11 },      // under the glare shield
    { from: [.42, -.32, -.67], to: [.42, -.32, -.10], down: [-.35, -1, 0], color: WHITE, power: .015, size: .09, both: true },      // under the canopy rail, over each console
  ],
  ink: {
    color: WHITE, power: .40, black: [.03, .16], within: 1.8, arcs: .3,
    plates: [[.5275, .2495, .6475, .2935, .7], [.646, .231, .806, .2845, .7], [.850, .2355, .9765, .2925, .7], [.6575, .2905, .8405, .3370, .7], [.750, .3775, .9995, .9550, .5], [.2675, .7870, .4225, .9405, .5]],      // (lower panels, then the consoles: as bright as the figures of the dials; the consoles' letters are larger)
    sheets: [[.005, .02, .490, .3405]],
    rim: { region: [.527, .229, .977, .338], inner: [[1087, 519, 1313, 592], [1327, 480, 1644, 576], [1747, 489, 1994, 591], [1349, 598, 1707, 677]].map((d) => d.map((v) => v / 2048)) },
    // the round dials that are painted, not live: Mach, clock, fuel, hydraulics, oxygen; rpm, EGT, fuel flow and oil of both engines
    dials: [[164, 139, 31], [580, 130, 35], [582, 245, 33], [580, 328, 33], [580, 403, 30], ...[661, 741].flatMap((x) => [[x, 143, 34], [x, 221, 34], [x, 299, 33], [x, 377, 31]])].map((d) => d.map((v) => v / 1800)),
  },
  dark: [[.4250, .8330, .7340, .8670]],
  dials: [1.62, 1.96, 2.28],      // what the white print of the live dials becomes
  fill: { color: WHITE, power: .016, reach: 1.1, at: [0, -.33, -.44] },
};
