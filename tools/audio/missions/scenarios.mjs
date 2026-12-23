// Whole situations with the missions' own sounds, for tools/audio/offline.mjs --scenarios missions/scenarios.mjs (same shape as
// ../scenarios.mjs; `mission` and `sound`: the sound system runs beside the aircraft). tools/audio/missions/mix.py measures them:
// each is rendered three times, the game alone, the missions alone, both.
import { pilot, around, move } from '../scenarios.mjs';

const QUIET = { voice: 'off', chimes: true };
const mix = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));
const craft = (type, x, y, z, vx, vy, vz, throttle = 0.8, burner = 0) => ({ type, pos: { x, y, z }, vel: { x: vx, y: vy, z: vz }, throttle, burner, alive: true, visible: true });
const fly = (c, dt) => { c.pos.x += c.vel.x * dt; c.pos.y += c.vel.y * dt; c.pos.z += c.vel.z * dt; };
const cockpit = (cam, f) => { cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4); cam.updateMatrixWorld(); return { view: 'cockpit' }; };

/** A flight along a list of steps: [t, fn] each done once; every(t, dt, P) each frame → 'cockpit' or [azimuth, distance]. */
function script(spec, dur, mission, steps, every, segs, init) {
  const P = pilot(spec), { f } = P; let i = 0;
  const sc = { flight: f, dur, segs, mission, sound: null, air: undefined, combat: undefined,
    at(t, dt, cam, audio) {
      if (t === 0) { audio.setAlertPrefs(QUIET); init?.(P, sc); }
      while (i < steps.length && t >= steps[i][0]) steps[i++][1](P, sc.sound, sc);
      move(f, dt); if (sc.air) for (const c of sc.air.crafts) fly(c, dt); if (sc.combat) for (const c of sc.combat.missiles) fly(c, dt);
      const v = every(t, dt, P, sc);
      if (v === 'cockpit') return cockpit(cam, f);
      around(cam, f, v[0], v[1]); return { view: 'exterior' };
    } };
  return sc;
}
const seg = (...rows) => rows.map(([id, t0, t1]) => ({ id, t0, t1 }));
const COMBAT = { systems: ['air', 'combat', 'sound'], fleet: [{ type: 'f16' }] }, ALL = { ...COMBAT, fleet: ['f16', 'f4', 'a320neo', 'cruise', 'uav', 'prop'].map((type) => ({ type })) };

// One sound after the other over a steady bed: how far each stands out. rows: [id, sec, how(sound) , stop?]
function bench(spec, bed, view, rows, mission) {
  let T = 1; const steps = [], segs = [];
  for (const [id, sec, on, off] of rows) { const t0 = T; steps.push([t0, (P, s, sc) => on(s, P, sc)]); segs.push({ id, t0, t1: t0 + sec }); T += sec; if (off) steps.push([T - 0.02, (P, s, sc) => off(s, P, sc)]); T += 0.8; }
  return script(spec, T, mission, steps, () => view, segs, (P) => bed(P));
}
const at = (P, dx, dz, dy = 0) => ({ x: P.f.position.x + dx, y: P.f.position.y + dy, z: P.f.position.z + dz });
const once = (id, sec, dx, dz, dy) => [id, sec, (s, P) => s.play(id, dx === undefined ? undefined : at(P, dx, dz, dy))];
const held = (id, sec, k, dx, dz, dy) => [id, sec, (s, P) => s.loop(id, k, dx === undefined ? undefined : at(P, dx, dz, dy)), (s) => s.loop(id, 0)];
const passing = (type, d) => [`${type} ${d} m`, 4, (s, P, sc) => { sc.air = { crafts: [craft(type, P.f.position.x + d, P.f.position.y, P.f.position.z, P.f.velocity.x, 0, P.f.velocity.z, type === 'uav' ? 0.7 : 0.8)] }; }, (s, P, sc) => { sc.air.crafts.length = 0; }];
const FIGHTER = [once('rwr-new', 1.6), held('rwr-search', 2.4, 1), held('rwr-track', 4, 1), held('rwr-launch', 3, 1), once('rwr-clear', 0.5), held('aim-seek', 2, 0.6), held('aim-lock', 2, 1), once('radar-lock', 0.4), once('radar-lost', 0.5),
  held('lock-hold', 2, 0.5), held('lock-held', 2, 0.5), once('lock-won', 0.8), once('regen', 0.8), once('step-done', 0.5), once('rock-ok', 0.5), once('answer', 0.9), once('false-alarm', 0.7), held('scan', 2, 0.5), held('too-close', 2, 1), once('wake', 1.2), once('chaff', 0.5),
  once('msl-away', 2.6), once('msl-pass', 1.2, 15, -15), once('msl-boom', 3, 15, -15), once('hit-self', 3), passing('f16', 50), passing('f16', 100), passing('f4', 60), passing('a320neo', 120), passing('cruise', 60), passing('uav', 80), passing('prop', 80), ['f16 going by, 80 m', 4, (s, P, sc) => { const p = P.f.position, v = P.f.velocity.z; sc.air = { crafts: [craft('f16', p.x + 80, p.y, p.z + v * 2 - 400, 0, 0, 200, 1, 0.6)] }; }, (s, P, sc) => { sc.air.crafts.length = 0; }], ['breath 7 g', 9, (s, P) => { P.f.gForce = 7; }, (s, P) => { P.f.gForce = 1; }]];
const HELI = [held('fire-roar', 4, 1, 200, 0), held('snorkel-pump', 4, 0.7), once('snorkel-stow', 2.4), once('tank-drop', 4.5), once('fire-hiss', 3.5, 20, 0), once('fire-flare', 3, 20, 0), held('hoist', 3, 0.6), held('hoist', 3, 1), once('hoist-stop', 0.4), once('hook-on', 0.6, 3, 0, -14),
  once('door-in', 1.3), once('stretcher-in', 2), once('whistle', 1.4, 0, 0, -20), held('smoke-hiss', 3, 1, 15, 0, -15), held('sea', 5, 1, 0, 0, -15), held('mountain-wind', 5, 0.8), held('snow-steps', 4, 1, 12, 0, -2), held('run-steps', 3, 1, 12, 0, -2), held('chute-flap', 3, 1, 15, 0, -2), once('job-done', 0.9), passing('f16', 100)];
const cruise = (P) => { P.air(230, 4500, 0.8); P.power(0.72); }, combatBed = (P) => { P.air(260, 4500, 0.8); P.power(1, 0.4); };
const hover = (P) => { P.air(0, 20); P.power(0.6); P.f.torque = 0.7; P.f.collective = 0.55; P.f.agl = 20; };

export const SCENARIOS = {
  bench_in: (spec) => bench(spec, cruise, 'cockpit', FIGHTER, ALL),
  bench_burner: (spec) => bench(spec, combatBed, 'cockpit', FIGHTER.filter((r) => /rwr|aim|lock|msl|hit/.test(r[0])), COMBAT),
  bench_out: (spec) => bench(spec, cruise, [150, 30], FIGHTER.slice(0, -1), ALL),
  heli_in: (spec) => bench(spec, hover, 'cockpit', HELI, { systems: ['rescue', 'air', 'sound'], sounds: HELI.map((r) => r[0]).filter((n) => !/ /.test(n)) }),
  heli_out: (spec) => bench(spec, hover, [150, 25], HELI, { systems: ['rescue', 'air', 'sound'], sounds: HELI.map((r) => r[0]).filter((n) => !/ /.test(n)) }),

  // engine idling on the pad with the canopy open, the siren; it closes; from outside; the take-off run; away
  scramble: (spec) => script(spec, 46, { systems: ['air', 'sound'], fleet: [{ type: 'f16' }], sounds: ['scramble'] }, [
    [1, (P, s) => s.play('scramble')], [24, (P) => P.power(1, 1)],
  ], (t, dt, P) => { P.vis.canopy = P.f.canopy = 1 - Math.min(1, Math.max(0, (t - 9) / 6)); if (t > 25 && t < 40) { const v = P.f.velocity.z = -Math.min(90, (t - 25) * 8.5); P.f.ias = P.f.airspeed = -v; P.f.mach = -v / 340; } if (t >= 36) { P.air(100 + (t - 36) * 6, 10 + (t - 36) * 25); }
    return t < 17 || t > 24 ? 'cockpit' : [140, 26]; },
  seg(['canopy open, siren', 4, 9], ['canopy closed, siren', 15.5, 17], ['outside', 18, 23.5], ['take-off run', 28, 35], ['away', 40, 46]), (P) => { P.ground(); P.power(0.05); }),

  // calm at 15,000 ft; a radar finds us, locks, fires; seven g; the missile passes and bursts; the other one goes by
  evasion: (spec) => script(spec, 44, COMBAT, [
    [5, (P, s) => s.play('rwr-new')], [9, (P, s) => s.loop('rwr-track', 1)], [13, (P, s) => { s.loop('rwr-track', 0); s.loop('rwr-launch', 1); P.power(1, 0.8); }],
    [15, (P, s) => s.play('chaff')], [17, (P, s) => s.play('chaff')], [19, (P, s) => s.play('chaff')],
    [26, (P, s) => { s.loop('rwr-launch', 0); s.play('msl-pass', at(P, 70, 40)); s.play('rwr-clear'); }], [26.4, (P, s) => s.play('msl-boom', at(P, 160, 180))],
    [31, (P, s, sc) => { const p = P.f.position; sc.air = { crafts: [craft('f16', p.x + 90, p.y + 20, p.z - 1500, 0, 0, 250, 1, 1)] }; }],
    [36, (P, s) => s.loop('aim-seek', 0.4)], [38, (P, s) => { s.loop('aim-seek', 0); s.loop('aim-lock', 1); }], [40, (P, s) => { s.loop('aim-lock', 0); s.play('msl-away'); }], [42.5, (P, s) => s.play('hit-other', at(P, 0, -400))],
  ], (t, dt, P) => { const g = t < 13.6 ? 1 : t < 15 ? mix(1, 7, (t - 13.6) / 1.4) : t < 26 ? 7 : mix(7, 1.2, (t - 26) / 2); P.f.gForce = g; P.f.aoa = g * 2; P.f.roll = t > 13.4 && t < 26 ? 80 : 0; return 'cockpit'; },
  seg(['calm', 1, 5], ['new radar', 5, 6.6], ['locked', 10, 13], ['launch', 13, 14.6], ['7 g, guided', 16, 26], ['pass and burst', 26, 28.5], ['recovering', 28.5, 32], ['merge at 90 m', 33, 36], ['growl', 36.2, 38], ['lock', 38.2, 40], ['own missile', 40, 42.4]), (P) => { P.air(240, 4500, 0.8); P.power(0.8); }),

  // towards a forest fire, the tank filled over the sea, the drop
  fire: (spec) => script(spec, 52, { systems: ['rescue', 'sound'], sounds: ['fire-roar', 'fire-flare', 'fire-hiss', 'snorkel-pump', 'snorkel-stow', 'tank-drop', 'sea', 'job-done'] }, [
    [0.5, (P, s) => s.loop('fire-roar', 1, { x: 0, y: 5, z: -1700 })], [1, (P, s) => { s.loop('snorkel-pump', 0.5); s.loop('sea', 1, at(P, 0, 0, -6)); }], [6, (P, s) => s.loop('snorkel-pump', 0.75)], [11, (P, s) => { s.loop('snorkel-pump', 0); s.loop('sea', 0); s.play('snorkel-stow'); }],
    [15, (P) => { P.f.velocity.z = -55; P.f.airspeed = P.f.ias = 55; }], [38, (P, s) => s.play('fire-flare', { x: 40, y: 10, z: -1750 })],
    [43, (P, s) => s.play('tank-drop')], [44.5, (P, s) => { s.play('fire-hiss', { x: 0, y: 5, z: -1700 }); s.loop('fire-roar', 0.4, { x: 0, y: 5, z: -1700 }); }], [50, (P, s) => s.play('job-done')],
  ], (t) => (t > 30 && t < 37 ? [150, 25] : 'cockpit'),
  seg(['filling', 3, 10], ['reel', 11, 13.3], ['1,500 m away', 16, 19], ['outside, 700 m', 31, 36.5], ['fire below', 40, 43], ['drop', 43, 47], ['steam', 46, 49]), (P) => { P.air(0, 60); P.power(0.6); P.f.torque = 0.75; P.f.collective = 0.6; P.f.velocity.z = 0; }),

  // near the monument: three wingmen, the city's sirens at 09.05, everything else falls silent
  tribute: (spec) => script(spec, 40, { systems: ['air', 'show', 'sound'], fleet: [{ type: 'f16' }], sounds: ['siren-0905', 'ship-horn'] }, [
    [6, (P, s) => s.quiet(1)], [10, (P, s) => s.play('siren-0905', at(P, 1500, -5200, -600))], [30, (P, s) => s.play('ship-horn', at(P, 300, -900, -500))],
  ], () => 'cockpit', seg(['before', 2, 6], ['quiet', 8, 10], ['sirens', 27, 31], ['whistle', 33, 38]), (P, sc) => { P.air(130, 700, 0.95); P.power(0.5); const p = P.f.position; sc.air = { crafts: [[-45, 0, 40], [45, 0, 40], [-90, 0, 80]].map(([x, y, z]) => craft('f16', p.x + x, p.y + y, p.z + z, 0, 0, -130, 0.5)) }; }),
};
