// What can hang under the aircraft, in numbers: sizes, weights and drag for mounting the models and for the flight model.
// Pure data, runs in Node. The models are nodes of the same name in models/stores.glb (blender/weapons/), each with a coarse
// copy `<id>_lod`; where every number comes from, and what is only an estimate, is in blender/weapons/ref.json under `source`.
//
// Places are in the model's own frame, metres: x right, y up, nose toward −z, y = 0 on the body's axis.
//   length, diameter   nose to tail, and the body alone (makers' "diameter" of a kit is over its fins: that is `width`)
//   width, height      the box around the model as it hangs, wings folded, hooks included
//   noseZ              z of the nose tip. A store's zero is the middle of its length; mk82 and gbu12 have it between their lugs
//   hookY              from the axis to the top of the hangers (missiles: what slides in the rail) or lugs (bombs)
//   hookZ              middle between the lugs of a bomb; of a missile, its middle hanger
//   pads               height over the axis where a pylon's front and aft sway braces press on it, 10 cm to each side (measured on the model);
//                      [left, right] where the sides differ; flat: where the back is level, front and aft, and the pads too
//   dragArea           m², CD × area at low speed. No open source gives these: all are estimates from frontal area and fins
//   aircraft           ids of src/aircraft/registry.js whose real aircraft carried it; planned: announced, not yet carried
export const STORES = [
  { id: 'aim9x', name: 'AIM-9X Sidewinder', length: 3.02, diameter: 0.127, width: 0.32, height: 0.32, massKg: 85, dragArea: 0.009, noseZ: -1.51, hookY: 0.0835, hookZ: 0.35, aircraft: ['f16', 'f22', 'f35'], planned: [], source: 'aim9x' },
  { id: 'aim9m', name: 'AIM-9M Sidewinder', length: 2.85, diameter: 0.127, width: 0.448, height: 0.448, massKg: 86, dragArea: 0.012, noseZ: -1.425, hookY: 0.0835, hookZ: 0.4475, aircraft: ['f16', 'f22', 'f4'], planned: [], source: 'aim9m' },
  { id: 'aim120c', name: 'AIM-120C AMRAAM', length: 3.66, diameter: 0.178, width: 0.318, height: 0.318, massKg: 161, dragArea: 0.014, noseZ: -1.83, hookY: 0.109, hookZ: 0.31, aircraft: ['f16', 'f22', 'f35'], planned: [], source: 'aim120c' },
  { id: 'aim7', name: 'AIM-7E Sparrow', length: 3.66, diameter: 0.203, width: 0.722, height: 0.722, massKg: 197, dragArea: 0.02, noseZ: -1.83, hookY: 0.1015, hookZ: 0, aircraft: ['f4'], planned: [], source: 'aim7' },
  { id: 'bozdogan', name: 'Bozdoğan', length: 3.3, diameter: 0.16, width: 0.356, height: 0.356, massKg: 140, dragArea: 0.013, noseZ: -1.65, hookY: 0.1, hookZ: 0.3175, aircraft: ['f16'], planned: ['kaan'], source: 'bozdogan' },
  { id: 'gokdogan', name: 'Gökdoğan', length: 3.7, diameter: 0.178, width: 0.426, height: 0.426, massKg: 160, dragArea: 0.015, noseZ: -1.85, hookY: 0.109, hookZ: 0.52, aircraft: ['f16'], planned: ['kaan'], source: 'gokdogan' },
  { id: 'mk82', name: 'Mk 82', length: 2.21, diameter: 0.273, width: 0.274, height: 0.308, massKg: 241, dragArea: 0.012, noseZ: -0.925, hookY: 0.171, hookZ: 0, pads: [0.089, 0.086], aircraft: ['f16', 'f4'], planned: [], source: 'mk82' },
  { id: 'mk84', name: 'Mk 84', length: 3.28, diameter: 0.458, width: 0.642, height: 0.642, massKg: 925, dragArea: 0.028, noseZ: -1.64, hookY: 0.276, hookZ: -0.122, pads: [0.2, 0.204], aircraft: ['f16', 'f4'], planned: [], source: 'mk84' },
  { id: 'gbu12', name: 'GBU-12 Paveway II', length: 3.33, diameter: 0.273, width: 0.322, height: 0.332, massKg: 277, dragArea: 0.025, noseZ: -1.978, hookY: 0.171, hookZ: 0, pads: [0.089, 0.086], aircraft: ['f16', 'f35', 'f4'], planned: [], source: 'gbu12' },
  { id: 'lgk82', name: 'LGK-82', length: 3.338, diameter: 0.273, width: 0.322, height: 0.332, massKg: 280, dragArea: 0.025, noseZ: -1.669, hookY: 0.171, hookZ: 0.309, pads: [0.089, 0.086], aircraft: ['f16', 'f4'], planned: [], source: 'lgk82' },
  { id: 'hgk82', name: 'HGK-82', length: 2.587, diameter: 0.273, width: 0.312, height: 0.327, massKg: 262, dragArea: 0.018, noseZ: -1.2935, hookY: 0.171, hookZ: -0.2605, pads: [0.089, 0.086], aircraft: ['f16', 'f4'], planned: ['kaan'], source: 'hgk82' },
  { id: 'hgk84', name: 'HGK-84', length: 3.816, diameter: 0.458, width: 0.505, height: 0.511, massKg: 969, dragArea: 0.036, noseZ: -1.908, hookY: 0.276, hookZ: -0.237, pads: [0.208, 0.212], aircraft: ['f16', 'f4'], planned: ['kaan'], source: 'hgk84' },
  { id: 'kgk82', name: 'KGK-82', length: 2.58, diameter: 0.273, width: 0.496, height: 0.533, massKg: 345, dragArea: 0.035, noseZ: -1.29, hookY: 0.285, hookZ: -0.092, pads: [0.209, [0.213, 0.237]], flat: [false, true], aircraft: ['f16', 'f4'], planned: ['kaan'], source: 'kgk82' },
  { id: 'teber82', name: 'TEBER-82', length: 2.7, diameter: 0.273, width: 0.448, height: 0.448, massKg: 260, dragArea: 0.019, noseZ: -1.35, hookY: 0.171, hookZ: -0.302, pads: [0.084, 0.089], aircraft: ['f16', 'f4'], planned: ['kaan'], source: 'teber82' },
  { id: 'som', name: 'SOM', length: 4.0, diameter: 0.4, width: 0.632, height: 0.62, massKg: 620, dragArea: 0.035, noseZ: -2.0, hookY: 0.318, hookZ: 0.001, pads: [0.261, 0.263], aircraft: ['f16', 'f4'], planned: ['kaan'], source: 'som' },
  { id: 'somj', name: 'SOM-J', length: 3.9, diameter: 0.4, width: 0.588, height: 0.517, massKg: 540, dragArea: 0.032, noseZ: -1.95, hookY: 0.245, hookZ: 0.051, pads: [0.191, 0.193], flat: [true, true], aircraft: ['f16'], planned: ['kaan'], source: 'somj' },
];

/** What carries them: weight and drag are estimates throughout (ref.json: 'carriers'); empty tanks, their fuel in `fuelKg`. */
export const CARRIERS = [
  { id: 'launcher', name: 'LAU-129 rail', massKg: 39, dragArea: 0.008 },
  { id: 'adapter', name: 'Wing adapter', massKg: 20, dragArea: 0.004 },
  { id: 'pylon', name: 'Weapon pylon', massKg: 120, dragArea: 0.012 },
  { id: 'ter', name: 'Triple ejector rack', massKg: 95, dragArea: 0.03 },
  { id: 'ter_f4', name: 'Triple ejector rack', massKg: 95, dragArea: 0.03 },      // (the same with a blunt end, no fairing)
  { id: 'tank370', name: '370 gal tank', massKg: 200, dragArea: 0.04, fuelKg: 1125 },
];

/** One store or carrier by its id, or null. */
