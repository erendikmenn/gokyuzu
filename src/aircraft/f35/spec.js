// Original game art with the simulator's existing single-jet controls.
// Geometry, ground contacts and clearances are those of the Ayaz mesh.
import singleJet from '../f16/spec.js';

export default {
  ...singleJet,
  id: 'f35',
  name: 'F-35A Lightning II',
  length: 15.8, span: 10.692, height: 4.63,
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -2.08, z: -4.62 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -1.384, y: -2.08, z: 1.245 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 1.384, y: -2.08, z: 1.245 } },
  ],
  structure: {
    ...singleJet.structure,
    tail: { z: 7.655, strikeDeg: 16.3 },
    nose: { z: -8.14, height: 2.44 },
    belly: { z: 0, height: 1.09 },
    wingtip: { x: 5.346, z: 2.98, height: 2.16 },
    top: { z: 6.7, height: 4.63 },
  },
  published: {},
};
