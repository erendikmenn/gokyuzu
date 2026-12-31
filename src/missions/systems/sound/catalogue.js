// Every sound the missions have (no DOM, no Web Audio): what it is made of, how loud, from where. src/missions/systems/sound/index.js
// says how to play one.
//
//   file 'missions/x'   assets/audio/missions/x (tools/audio/missions/build.py); any other name: a sound the aircraft have
//   tone 'x'            made in tones.js
//   bus    head   the headset: warning tones (the alerts' volume, none when the player has switched alert tones off)
//          cabin  aboard one's own aircraft          world  out there, at { x, y, z }, late and dull by its distance
//          jets   out there, engines (the engines' volume)
//   db     level where it is loudest (one-shots, tones) or inside `ref` metres; fall: how fast it goes with distance ((ref / d)^fall)
//   top    no higher than this (Hz): behind a floor, over a city; inside: dB let through one's own canopy more than it would; ext: dB of a
//          cabin sound from the camera outside; wide: metres across (it does not jump from ear to ear)
//   loop   goes on while its k > 0; g(k), rate(k): level and speed of the tape by k; tau: seconds it takes to follow
const one = (file, db, o = {}) => ({ parts: [{ file }], db, bus: 'cabin', ...o });
const out = (file, db, ref, o = {}) => ({ parts: [{ file }], db, bus: 'world', ref, fall: 0.85, ...o });
const tone = (name, db, o = {}) => ({ parts: [{ tone: name }], db, bus: 'head', ...o });
const lerp = (a, b, k) => a + (b - a) * k;

export const SOUNDS = {
  // ---- threat warning receiver, own weapons (cues.js puts the rwr-* loops together). Bursts −25 LUFS, the steady sound −28, a voice −19 ----
  'rwr-new': tone('rwr-new-fighter', -8), 'rwr-ground': tone('rwr-new-sam-track', -8),
  'rwr-clear': tone('clear', 2),
  'rwr-buzz': tone('rwr-fighter', -11, { loop: true, tau: 0.004 }), 'rwr-search': tone('rwr-sam-search', -7, { loop: true, tau: 0.004 }),
  'radar-lock': tone('lock', -4), 'radar-lost': tone('lost', -2), beep: tone('beep', -6), rasp: tone('rasp', 0),
  'lock-won': tone('won', -2), 'hit-self': tone('hit', -1), 'hit-other': tone('score', -2), regen: tone('regen', 1), 'job-done': tone('done', -3),
  'step-done': tone('step', 0), 'rock-ok': tone('nod', 1), answer: tone('answer', 1), 'false-alarm': tone('off', 2), tick: tone('tick', 6), low: tone('low', -4),
  // ---- combat ----
  chaff: one('missions/chaff', -4, { ext: -10 }),
  'jet-boom': out('common/sonic_boom', 3, 150, { inside: 6 }),
  wake: { parts: [{ file: 'common/buffet', sec: 1.1 }, { file: 'common/bump', at: 0.05, db: -6, rate: 0.7 }], db: -1, bus: 'cabin', ext: -14 },
  // ---- the alert base, the city at 09.05, a ship (cues.js: spinning up, running down, echoes) ----
  siren: { parts: [{ file: 'missions/siren' }], loop: true, bus: 'world', db: 0, ref: 120, fall: 0.8, tau: 0.25, inside: 6, g: (k) => k * k * k, rate: (k) => 0.22 + 0.78 * k },
  bell: { parts: [{ file: 'missions/bell' }], loop: true, bus: 'world', db: 0, ref: 30, fall: 0.9, tau: 0.02, inside: 5 },
  'siren-far': { parts: [{ file: 'missions/siren' }], loop: true, bus: 'world', db: 0, ref: 900, fall: 0.8, tau: 0.3, top: 1100, inside: 12, g: (k) => k * k * k, rate: (k) => 0.22 + 0.78 * k },
  'horns-far': { parts: [{ file: 'missions/horns' }], loop: true, bus: 'world', db: -5, ref: 900, fall: 0.8, tau: 0.9, top: 1500, inside: 11 },
  'ship-horn': out('missions/ship_horn', 0, 700, { fall: 0.8, top: 2400, inside: 11 }),
  // ---- forest fire and its water ----
  'fire-roar': { parts: [{ file: 'missions/forest_fire' }], loop: true, bus: 'world', db: 3, ref: 130, fall: 0.85, tau: 0.5, g: (k) => k, rate: (k) => 0.94 + 0.08 * k, wide: 160, inside: 7 },
  'fire-flare': out('missions/tree_ignite', 3, 90),
  'fire-hiss': out('missions/steam', 4, 130),
  'bucket-fill': { parts: [{ file: 'missions/water_fill' }], loop: true, bus: 'cabin', db: -8, ext: -3, top: 5000, tau: 0.25, g: (k) => Math.min(1, k * 2.5), rate: (k) => lerp(0.9, 1.08, k) },
  'tank-drop': one('missions/water_drop', -3, { ext: 3, top: 2400 }),
  // ---- hoist, sea, mountain ----
  hoist: { parts: [{ file: 'missions/hoist' }], loop: true, bus: 'cabin', db: -5, ext: -5, top: 5500, tau: 0.1, g: (k) => Math.min(1, 0.55 + 0.45 * k), rate: (k) => (k < 0.7 ? 1.1 : 1.1 - 0.5 * (k - 0.7)) },
  'hoist-stop': one('missions/brake', -4, { ext: -14 }),
  'hook-on': out('missions/hook', -3, 12, { inside: 6 }),
  'door-in': one('missions/cabin_in', 0, { ext: -16 }),
  'stretcher-in': one('missions/stretcher', 0, { ext: -14 }),
  whistle: out('missions/whistle', -7, 60, { inside: 3 }),
  sea: { parts: [{ file: 'missions/sea' }], loop: true, bus: 'world', db: 1, ref: 18, fall: 1, tau: 0.6, wide: 60, inside: 3 },
  'smoke-hiss': { parts: [{ file: 'missions/smoke_hiss' }], loop: true, bus: 'world', db: -2, ref: 14, fall: 1.1, tau: 0.3, inside: 7 },
  'mountain-wind': { parts: [{ file: 'missions/peak_wind' }], loop: true, bus: 'cabin', db: -11, ext: 3, tau: 1.2, g: (k) => k, rate: (k) => 0.9 + 0.18 * k },
  // ---- people on the ground ----
  'snow-steps': { parts: [{ file: 'missions/steps_snow' }], loop: true, bus: 'world', db: -2, ref: 10, fall: 1.1, tau: 0.15 },
  'run-steps': { parts: [{ file: 'missions/steps_dirt' }], loop: true, bus: 'world', db: -2, ref: 10, fall: 1.1, tau: 0.1 },
  'chute-flap': { parts: [{ file: 'missions/chute_flap' }], loop: true, bus: 'world', db: -2, ref: 14, fall: 1.1, tau: 0.3, g: (k) => k, rate: (k) => 0.85 + 0.3 * k },
};
for (const kind of ['calm', 'work', 'hard']) for (const way of ['in', 'out']) for (const n of [1, 2, 3]) SOUNDS[`${kind}_${way}_${n}`] = one(`missions/${kind}_${way}_${n}`, { calm: 6, work: -1, hard: -5 }[kind], { bus: 'mask' });

// Names that are played in several steps (cues.js) → the sounds they are made of. Everything else in SOUNDS plays by its own name.
const BREATHS = Object.keys(SOUNDS).filter((k) => /^(calm|work|hard)_/.test(k));
export const CUES = {
  'rwr-track': ['rwr-new', 'rwr-buzz'], 'rwr-scan': ['rwr-buzz'],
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
};

/** The files behind sounds, cues and craft types → a list without doubles. */
export function filesOf(names, crafts = []) {
  const all = new Set();
  for (const name of names) for (const id of CUES[name] || [name]) for (const p of SOUNDS[id]?.parts || []) if (p.file) all.add(p.file);
  for (const type of crafts) { for (const l of CRAFT[type] || []) all.add(l.file); if (/^f\d/.test(type)) all.add('common/sonic_boom'); }
  return [...all];
}
export const tonesOf = (names) => [...new Set(names.flatMap((n) => CUES[n] || [n]).flatMap((id) => (SOUNDS[id]?.parts || []).map((p) => p.tone)).filter(Boolean))];

const CALM = ['step-done', 'scan', 'rock-ok', 'answer', 'too-close', 'false-alarm', 'wake'];
// ('rwr-ground' and 'rwr-search' join when a mission has a radar on the ground: until then nothing plays them)
const COMBAT = ['rwr-new', 'rwr-scan', 'rwr-track', 'rwr-clear', 'radar-lock', 'radar-lost', 'lock-hold', 'lock-held', 'lock-won', 'regen', 'chaff', 'hit-self', 'hit-other'];
const FIRE = ['fire-roar', 'fire-flare', 'fire-hiss', 'bucket-fill', 'tank-drop', 'job-done'];
const LIFT = ['hoist', 'hoist-stop', 'hook-on', 'door-in', 'job-done'], ABOARD = ['door-in', 'job-done'];
const SCENE = { forest: [], sea: ['sea', 'whistle', 'smoke-hiss'], peak: ['mountain-wind'], village: ['snow-steps', 'stretcher-in'], plain: ['run-steps', 'stretcher-in', 'chute-flap', 'smoke-hiss'] };
/**
 * What a mission may play. What its definition shows by itself is always in: the alarm of a scramble, the sirens of 09.05, a ship's answer, a
 * rescue's fire, hoist and place. Beside it `sounds: [...]` if there is one, else what its systems may ask for.
 */
export function soundsOf(mission) {
  const has = (s) => (mission.systems || []).includes(s), names = new Set(mission.sounds || []), add = (l) => { for (const n of l) names.add(n); };
  const does = new Set((mission.objectives || []).map((o) => o.type)), show = mission.show || {}, R = mission.rescue || {};
  if (does.has('air-scramble') || does.has('air-duty')) add(['alarm-siren', 'alarm-bell']);
  if (show.siren) add(['siren-0905']);
  if (show.horn) add(['ship-horn']);
  if (has('rescue')) {
    const fire = R.fire || does.has('drop') || does.has('fill'), hoist = does.has('hoist');
    if (fire) add(FIRE);
    if (hoist) add(LIFT);
    if (does.has('board') || does.has('deliver')) add(ABOARD);
    add((R.scene && SCENE[R.scene.kind]) || []);
    if (!mission.sounds && !does.size) add([...FIRE, ...LIFT]);
  }
  if (!mission.sounds) { if (has('air') || has('combat')) add(CALM); if (has('combat')) add(COMBAT); }
  return [...names].filter((n) => SOUNDS[n] || CUES[n]);
}
