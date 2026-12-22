// Original game art with the simulator's existing single-jet controls.
// Geometry, ground contacts and clearances are those of the Ayaz mesh.
import singleJet from '../f16/spec.js';

export default {
  ...singleJet,
  id: 'f35',
  name: 'F-35A Lightning II',
  length: 15.67, span: 10.692, height: 4.38,
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -1.91, z: -4.62 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -1.384, y: -1.91, z: 1.245 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 1.384, y: -1.91, z: 1.245 } },
  ],
  structure: {
    ...singleJet.structure,
    tail: { z: 6.2, strikeDeg: 16.2 },
    nose: { z: -8.02, height: 2.03 },
    belly: { z: 0, height: .98 },
    wingtip: { x: 5.346, z: 2.7, height: 1.99 },
    top: { z: 6.2, height: 4.38 },
  },
  published: {},
};
