// Use our existing Airbus recordings for this experimental widebody. Place the
// sound sources at the A350's engine stations and match its flap detents.
import airbus from './a320neo.js';
export default {
  ...airbus, id: 'a350', gpwsLandIdx: 4,
  emitters: {
    ...airbus.emitters,
    eng1: { ...airbus.emitters.eng1, offset: [-9.395, -2.4, -7] },
    eng2: { ...airbus.emitters.eng2, offset: [ 9.395, -2.4, -7] },
    apu: { ...airbus.emitters.apu, offset: [0, 2.5, 32.4] },
  },
};
