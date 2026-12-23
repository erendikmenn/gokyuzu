// Every sound the missions have (no DOM, no Web Audio): what it is made of, how loud, from where. src/missions/systems/sound/index.js
// says how to play one.
//
//   file 'missions/x'   assets/audio/missions/x (tools/audio/missions/build.py); any other name: a sound the aircraft have
//   tone 'x'            made in tones.js
//   bus    head   the headset: warning tones (the alerts' volume, none when the player has switched alert tones off)
//          cabin  aboard one's own aircraft          world  out there, at { x, y, z }, late and dull by its distance
//          jets   out there, engines (the engines' volume)
//   db     level where it is loudest (one-shots, tones) or inside `ref` metres; fall: how fast it goes with distance ((ref / d)^fall)
//   loop   goes on while its k > 0; g(k), rate(k): level and speed of the tape by k; tau: seconds it takes to follow
const one = (file, db, o = {}) => ({ parts: [{ file }], db, bus: 'cabin', ...o });
const out = (file, db, ref, o = {}) => ({ parts: [{ file }], db, bus: 'world', ref, fall: 0.85, ...o });
const tone = (name, db, o = {}) => ({ parts: [{ tone: name }], db, bus: 'head', ...o });
const lerp = (a, b, k) => a + (b - a) * k;

export const SOUNDS = {
  // ---- threat warning receiver, own weapons (cues.js puts the rwr-* loops together) ----
  'rwr-new': tone('rwr-air', -13), 'rwr-ground': tone('rwr-ground', -10), 'rwr-launch-beeps': tone('rwr-launch', -7), 'rwr-guide-beeps': tone('rwr-guide', -8),
  'rwr-clear': tone('clear', -9),
  'rwr-buzz': tone('rwr-track', -26, { loop: true, tau: 0.03 }), 'rwr-buzz-missile': tone('rwr-missile', -19, { loop: true, tau: 0.02 }), 'rwr-search': tone('rwr-search', -22, { loop: true, tau: 0.05 }),
  'aim-seek': tone('growl', -14, { loop: true, tau: 0.12, g: (k) => 0.35 + 0.65 * k, rate: (k) => lerp(0.86, 1.18, k) }),
  'aim-lock': tone('sing', -13, { loop: true, tau: 0.05 }),
  'radar-lock': tone('lock', -9), 'radar-lost': tone('lost', -10), beep: tone('beep', -13), rasp: tone('rasp', -13),
  'lock-won': tone('won', -8), regen: tone('regen', -9), 'job-done': tone('done', -9),
  'step-done': tone('step', -10), 'rock-ok': tone('nod', -12), answer: tone('answer', -9), 'false-alarm': tone('off', -10), tick: tone('tick', -14), low: tone('low', -10),
  // ---- combat ----
  chaff: one('missions/chaff', -8, { ext: -10 }),
  'msl-away': one('missions/missile_away', -4, { ext: -2, bus: 'jets' }),
  'msl-pass': out('missions/missile_pass', 3, 60, { inside: 9 }),
  'jet-boom': out('common/sonic_boom', 3, 150, { inside: 6 }),
  'msl-boom': out('missions/air_blast', 2, 260, { fall: 0.75, inside: 5 }),
  'hit-other': { parts: [{ file: 'missions/air_blast', rate: 1.12 }, { file: 'common/bump', at: 0.09, db: -4, rate: 0.7 }], db: 3, bus: 'world', ref: 260, fall: 0.75, inside: 5 },
  'hit-self': { parts: [{ file: 'missions/air_blast', rate: 1.3 }, { file: 'missions/chaff', at: 0.012, rate: 0.62, db: 2 }, { file: 'common/bump', at: 0.05, rate: 0.8 }], db: 0, bus: 'cabin', ext: 0 },
  wake: { parts: [{ file: 'common/buffet', sec: 1.1 }, { file: 'common/bump', at: 0.05, db: -6, rate: 0.7 }], db: -6, bus: 'cabin', ext: -12 },
  // ---- the alert base, the city at 09.05, a ship (cues.js: spinning up, running down, echoes) ----
  siren: { parts: [{ file: 'missions/siren' }], loop: true, bus: 'world', db: 4, ref: 120, fall: 0.8, tau: 0.25, inside: 6, g: (k) => k * k * k, rate: (k) => 0.22 + 0.78 * k },
  bell: { parts: [{ file: 'missions/bell' }], loop: true, bus: 'world', db: 0, ref: 30, fall: 0.9, tau: 0.02, inside: 5 },
  'siren-far': { parts: [{ file: 'missions/siren' }], loop: true, bus: 'world', db: 5, ref: 900, fall: 0.8, tau: 0.3, top: 1100, inside: 11, g: (k) => k * k * k, rate: (k) => 0.22 + 0.78 * k },
  'horns-far': { parts: [{ file: 'missions/horns' }], loop: true, bus: 'world', db: -2, ref: 900, fall: 0.8, tau: 0.9, top: 1500, inside: 11 },
  'ship-horn': out('missions/ship_horn', 6, 700, { fall: 0.8, top: 2400, inside: 11 }),
  // ---- forest fire and its water ----
  'fire-roar': { parts: [{ file: 'missions/forest_fire' }], loop: true, bus: 'world', db: 3, ref: 130, fall: 0.85, tau: 0.5, g: (k) => k, rate: (k) => 0.94 + 0.08 * k, wide: 160 },
  'fire-flare': out('missions/tree_ignite', 3, 90),
  'fire-hiss': out('missions/steam', 4, 130),
  'snorkel-pump': { parts: [{ file: 'missions/water_fill' }, { file: 'missions/snorkel_pump', db: -3 }], loop: true, bus: 'cabin', db: -3, ext: -8, tau: 0.25, g: (k) => Math.min(1, k * 2.5), rate: (k) => lerp(0.9, 1.08, k) },
  'snorkel-stow': one('missions/reel', -2, { ext: -9 }),
  'tank-drop': one('missions/water_drop', 0, { ext: 0 }),
  // ---- hoist, sea, mountain ----
  hoist: { parts: [{ file: 'missions/hoist' }], loop: true, bus: 'cabin', db: -3, ext: -8, tau: 0.1, g: (k) => Math.min(1, 0.55 + 0.45 * k), rate: (k) => (k < 0.7 ? 1.1 : 1.1 - 0.5 * (k - 0.7)) },
  'hoist-stop': one('missions/brake', -4, { ext: -14 }),
  'hook-on': out('missions/hook', -3, 12, { inside: 6 }),
  'door-in': one('missions/cabin_in', 0, { ext: -16 }),
  'stretcher-in': one('missions/stretcher', 0, { ext: -14 }),
  whistle: out('missions/whistle', -2, 60, { inside: 4 }),
  sea: { parts: [{ file: 'missions/sea' }], loop: true, bus: 'world', db: -4, ref: 14, fall: 1, tau: 0.6, wide: 60 },
  'smoke-hiss': { parts: [{ file: 'missions/smoke_hiss' }], loop: true, bus: 'world', db: -4, ref: 14, fall: 1.1, tau: 0.3 },
  'mountain-wind': { parts: [{ file: 'missions/peak_wind' }], loop: true, bus: 'cabin', db: -9, ext: 3, tau: 1.2, g: (k) => k, rate: (k) => 0.9 + 0.18 * k },
  // ---- people on the ground ----
  'snow-steps': { parts: [{ file: 'missions/steps_snow' }], loop: true, bus: 'world', db: -2, ref: 10, fall: 1.1, tau: 0.15 },
  'run-steps': { parts: [{ file: 'missions/steps_dirt' }], loop: true, bus: 'world', db: -2, ref: 10, fall: 1.1, tau: 0.1 },
  'chute-flap': { parts: [{ file: 'missions/chute_flap' }], loop: true, bus: 'world', db: -2, ref: 14, fall: 1.1, tau: 0.3, g: (k) => k, rate: (k) => 0.85 + 0.3 * k },
};
for (const kind of ['calm', 'work', 'hard']) for (const way of ['in', 'out']) for (const n of [1, 2, 3]) SOUNDS[`${kind}_${way}_${n}`] = one(`missions/${kind}_${way}_${n}`, 0, { bus: 'mask' });

// Names that are played in several steps (cues.js) → the sounds they are made of. Everything else in SOUNDS plays by its own name.
const BREATHS = Object.keys(SOUNDS).filter((k) => /^(calm|work|hard)_/.test(k));
export const CUES = {
  'rwr-track': ['rwr-new', 'rwr-buzz'], 'rwr-launch': ['rwr-launch-beeps', 'rwr-guide-beeps', 'rwr-buzz-missile'],
  'lock-hold': ['beep'], 'lock-held': ['rasp'],
  scan: ['tick'], 'too-close': ['low'], scramble: ['siren', 'bell'], 'alarm-siren': ['siren'], 'alarm-bell': ['bell'], 'siren-0905': ['siren-far', 'horns-far'], breath: BREATHS,
};
/** Everything one can ask for by name. */
export const NAMES = [...Object.keys(SOUNDS), ...Object.keys(CUES)];

// Other aircraft from outside: layers of the sounds the game's own aircraft have. db at 42 m with the engine as loud as it gets;
// g(c), rate(c): by the craft's lever (c.throttle) and burner; beam: louder behind (jet) or ahead (fan); cockpit: heard through one's own canopy.
const jet = (dir, trim, ab = `${dir}/ab`) => [
  { file: `${dir}/roar_hi`, db: 2.5 + trim, beam: 'jet', g: (c) => 0.12 + 0.88 * c.throttle * c.throttle, rate: (c) => 0.9 + 0.1 * c.throttle },
  { file: ab, db: trim, beam: 'jet', g: (c) => (c.burner > 0.02 ? 0.4 + 0.6 * c.burner : 0), rate: (c) => 0.95 + 0.07 * c.burner },
  { file: `${dir}/whine_mid`, db: -7 + trim, beam: 'fan', g: () => 1, rate: (c) => 0.85 + 0.2 * c.throttle },
];
const liner = (dir) => [
  { file: `${dir}/jet_hi`, db: 1, beam: 'jet', g: (c) => 0.12 + 0.88 * c.throttle, rate: (c) => 0.88 + 0.14 * c.throttle },
  { file: `${dir}/fan_mid`, db: -2, beam: 'fan', g: () => 1, rate: (c) => 0.8 + 0.3 * c.throttle },
];
export const CRAFT = {
  f16: jet('f16', 0), f4: jet('f4', 3), a320neo: liner('a320neo'), b737: liner('b737'),
  prop: [{ file: 'missions/prop', db: 0, g: (c) => 0.5 + 0.5 * c.throttle, rate: (c) => 0.96 + 0.06 * c.throttle }],
  uav: [{ file: 'missions/uav', db: -5, g: (c) => 0.5 + 0.5 * c.throttle, rate: (c) => 0.8 + 0.25 * c.throttle }],
  // (a small turbojet: a high whistle, little roar)
  cruise: [{ file: 'nf5/whine_hi', db: -3, beam: 'fan', g: () => 1, rate: () => 1.12 }, { file: 'nf5/roar_hi', db: -5, beam: 'jet', g: () => 1, rate: () => 1.15 }],
  missile: [{ file: 'f16/ab', db: 3, beam: 'jet', g: (c) => (c.burning === false || c.burn === 0 ? 0 : 1), rate: () => 1.35 }],
};

/** The files behind sounds, cues and craft types → a list without doubles. */
export function filesOf(names, crafts = []) {
  const all = new Set();
  for (const name of names) for (const id of CUES[name] || [name]) for (const p of SOUNDS[id]?.parts || []) if (p.file) all.add(p.file);
  for (const type of crafts) { for (const l of CRAFT[type] || []) all.add(l.file); if (/^f\d/.test(type)) all.add('common/sonic_boom'); }
  return [...all];
}
export const tonesOf = (names) => [...new Set(names.flatMap((n) => CUES[n] || [n]).flatMap((id) => (SOUNDS[id]?.parts || []).map((p) => p.tone)).filter(Boolean))];

const CALM = ['step-done', 'scan', 'rock-ok', 'answer', 'too-close', 'false-alarm'];
const COMBAT = ['rwr-new', 'rwr-ground', 'rwr-search', 'rwr-track', 'rwr-launch', 'rwr-clear', 'aim-seek', 'aim-lock', 'radar-lock', 'radar-lost', 'lock-hold', 'lock-held', 'lock-won', 'regen', 'chaff', 'msl-away', 'msl-pass', 'msl-boom', 'hit-self', 'hit-other'];
const FIRE = ['fire-roar', 'fire-flare', 'fire-hiss', 'snorkel-pump', 'snorkel-stow', 'tank-drop', 'job-done'];
const LIFT = ['hoist', 'hoist-stop', 'hook-on', 'door-in', 'job-done'];
/** A mission that does not say what it plays (`sounds: ['scramble', …]` in its definition) gets what its systems may ask for. */
export function soundsOf(mission) {
  const has = (s) => (mission.systems || []).includes(s), names = new Set(mission.sounds || []);
  if (!mission.sounds) { if (has('air') || has('combat')) CALM.forEach((n) => names.add(n)); if (has('combat')) COMBAT.forEach((n) => names.add(n)); if (has('rescue')) [...FIRE, ...LIFT].forEach((n) => names.add(n)); }
  return [...names].filter((n) => SOUNDS[n] || CUES[n]);
}
