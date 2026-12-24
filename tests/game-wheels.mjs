// Where the game puts the wheels: at the contact_* nodes of the aircraft's model (rig.contacts, src/app/main.js), not at spec.contacts. For these three
// the two differ, so a test that flies createFixedWingModel(spec, {}) flies another gear than the player. tests/glb-contacts.test.mjs keeps this list true.
const at = (nose, x, y, z) => [['contact_nose', 'nose', 0, y, nose], ['contact_main_L', 'main', -x, y, z], ['contact_main_R', 'main', x, y, z]].map(([name, kind, px, py, pz]) => ({ name, kind, position: { x: px, y: py, z: pz } }));
export const DIFFERENT = { f16: at(-3.481, 1.18, -1.9, 0.513), a320neo: at(-11.4, 3.795, -3.9, 1.24), b737: at(-13.85, 2.86, -2.9, 1.7) };
/** The wheels an aircraft has in the game, for createFixedWingModel(spec, { contacts }). */
export const gameWheels = (spec) => DIFFERENT[spec.id] || spec.contacts;
