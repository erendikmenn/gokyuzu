// The F-4E's cockpit lighting is red. T.O. 1F-4E-1 (1 February 1979), p. 1-63: instrument lights, "edge lights" in the consoles, the
// pedestal and the armament panels (no colour given for these), "emergency (red) floodlights under the instrument panel glare shield", red
// console floodlights (DIM, MED, BRT); the white "thunderstorm light" above each console stays off. An avionics man of the F-4F remembers
// the instruments' built-in lamps as red, others the lettering too (forum.dcs.world/topic/314581; aviation.watergeek.eu/f4b-panel.html,
// F-4B): so the red of the edge lights rests on memories, not on the book. What the 2020 upgrade made
// of it is not published: its display, threat ring and HUD are green here as by day, the lamps red as before it (an estimate). So are
// the lamps' exact places and every brightness; HOOD_S, the beams and the consoles: blender/aircraft/f4/cockpit_layout.py.
const RED = [1, .055, .016];
/** Metres from the pilot's eye (station 4.61, height 2.985): x right, y up, z aft. Boxes: u0, v0, u1, v1 of the atlas (cockpit_layout.py pack()). */
export const NIGHT = {
  id: 'f4',
  lamps: [
    { from: [-.25, -.222, -.632], to: [.25, -.222, -.632], down: [0, -1, -.25], color: RED, power: .062, size: .11 },      // under the glare shield
    { from: [.415, -.42, -.46], to: [.415, -.37, .30], down: [-.35, -1, 0], color: RED, power: .053, size: .19, both: true },      // under the sill, over each console
    { from: [-.255, -.39, -.655], to: [-.155, -.30, -.655], down: [0, -.15, 1], color: [.12, 1, .28], power: .006, size: .08 },      // the green display
    { from: [.114, .049, -.352], down: [.017, -.027, -.052], color: RED, power: .0011, size: .02 },      // the standby compass has a light of its own
  ],
  ink: {
    color: RED, power: .72, digits: [.85, .2, .02],
    // (the consoles by themselves: seen from the seat their small print is a few pixels high and half paint; frames and screws, .09 to .11, stay dark)
    grey: [.075, .25], sheets: [[.448, 0, .977, .2056, 1.1]],
    plates: [[0, 0, .447, .282], [.4345, .2915, .5445, .451], [.776, .2915, .882, .4195], [.2315, .331, .337, .449], [.546, .3545, .6525, .424]],
    captions: [[.2805, .019, .412, .042], [.884, .3065, .9895, .4075]],      // master caution, fire, the warning lights: dark until something is wrong
  },
  dark: [[.628, .4555, .6932, .4745], [.0283, .5766, .0310, .5855, .3]],      // the mirrors; a bare rod a finger's breadth from the left sill's lamp
  dials: [3.9, .24, .07],      // what the white print of the live dials becomes
  fill: { color: RED, power: .045, reach: 1.1, at: [0, -.33, -.38] },
};
