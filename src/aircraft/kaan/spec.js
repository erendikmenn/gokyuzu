// Fictional game tuning. Reuse the game's established twin-jet handling.
// The bounds and runway contacts refer to the original art built in
// tools/assets/kaan. No real-world KAAN performance data is modelled here.
import twinJet from '../f22/spec.js';

export default {
  ...twinJet,
  id: 'kaan',
  name: 'TUSAŞ KAAN',
  length: 22.44, span: 14.084, height: 5.93,
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -2.35, z: -5.474 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -1.753, y: -2.35, z: 1.089 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 1.753, y: -2.35, z: 1.089 } },
  ],
  structure: {
    ...twinJet.structure,
    tail: { z: 10.05, strikeDeg: 14.9 },
    nose: { z: -12.39, height: 2.27 },
    belly: { z: 0, height: 1.24 },
    wingtip: { x: 7.042, z: 2.8, height: 2.43 },
    top: { z: 6.3, height: 5.93 },
  },
  published: {},
};
