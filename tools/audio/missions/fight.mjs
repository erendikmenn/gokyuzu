// A whole mission as it sounds in the cockpit. The first half flies it in Node (the real mission runtime, the real F-16, the common test
// pilot: tools/missions/rig.mjs) and writes down what the sound is told; the second half plays that back for tools/audio/offline.mjs.
//
//   node tools/audio/missions/fight.mjs [mission] [--seed 1] [--skill good]      → .cache/ses/ucus.json
//   node tools/audio/offline.mjs --scenarios missions/fight.mjs --sc fight --ac f16 --out DIR      → f16_fight.wav, .json (with the captions)
import { pilot } from '../scenarios.mjs';

const FILE = '.cache/ses/ucus.json', HZ = 20;
const NUM = ['airspeed', 'ias', 'mach', 'verticalSpeed', 'agl', 'altitude', 'aoa', 'roll', 'gForce', 'heading', 'gear', 'flaps', 'slats', 'speedbrake', 'spoilers', 'brakes', 'canopy', 'throttle', 'fuel'];
const BOOL = ['onGround', 'gearHandleDown', 'stalled'];

async function record(id, seed, skill) {
  const nodeModule = await import('node:module'), fs = await import('node:fs');
  const log = { id, hz: HZ, rows: [], crafts: [], calls: [], warn: [], end: 0 }; let frame = 0, was = '';
  globalThis.__tap = (s) => { const out = Object.create(s);
    const note = (op, ...a) => log.calls.push([+(frame / 60).toFixed(3), op, ...a.map((x) => (x && typeof x === 'object' ? { ...x } : x))]);
    for (const op of ['play', 'loop', 'quiet', 'breath', 'radio', 'reset', 'finish']) out[op] = (...a) => { note(op, ...a); return s[op](...a); };
    out.update = (dt, o, phase) => { const g = globalThis.__game; if (dt > 0) { frame++; if (g) watch(g.flight, g.mission); } return s.update(dt, o, phase); };
    return out; };
  nodeModule.registerHooks({ load(url, context, next) {
    if (url.endsWith('/systems/sound/index.js')) return { format: 'module', shortCircuit: true, source: `import * as M from '${url}?real'; export * from '${url}?real'; export function create(o) { return globalThis.__tap(M.create(o)); }` };
    return next(url.replace(/\?real$/, ''), context);
  } });
  const { flyNode } = await import('../../missions/rig.mjs');
  let n = 0; const n3 = (v) => +(+v || 0).toFixed(3);
  const watch = (f, rt) => {
    if (n++ % (60 / HZ)) return;
    const p = f.position, q = f.quaternion, v = f.velocity, vis = f.getVisualState(), e = vis.engines[0];
    log.rows.push([p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, ...NUM.map((k) => f[k]), e.n1, e.afterburner, e.nozzle, vis.buffet, vis.slats, ...vis.gearCompression.slice(0, 3)].map(n3).concat(BOOL.map((k) => (f[k] ? 1 : 0)), [frame / 60]));
    const w = Object.keys(f.warnings || {}).filter((k) => f.warnings[k] === true).join(); if (w !== was) log.warn.push([frame / 60, was = w]);
    const air = rt.systems.air; log.crafts.push((air && air.crafts || []).map((c) => [c.type, ...[c.pos.x, c.pos.y, c.pos.z, c.vel.x, c.vel.y, c.vel.z, c.throttle, c.burner].map(n3), c.alive === false ? 0 : 1, c.visible === false ? 0 : 1]));
  };
  const r = await flyNode(id, { seed, skill, log: () => {} });
  log.end = frame / 60; log.mission = { systems: r.plan.mission.systems, combat: r.plan.mission.combat, fleet: r.plan.mission.fleet, params: r.plan.mission.params, radio: r.plan.mission.radio, sounds: r.plan.mission.sounds, air: r.plan.mission.air && { refuel: r.plan.mission.air.refuel, cast: r.plan.mission.air.cast && r.plan.mission.air.cast.map((c) => ({ id: c.id, wing: c.wing, crew: c.crew })) } };
  fs.mkdirSync('.cache/ses', { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(log));
  console.log(`${id}: ${r.result.ok ? `${r.result.stars} stars` : r.result.reason}, ${log.end.toFixed(0)} s, ${log.rows.length} rows, ${log.calls.length} calls; radio: ${log.calls.filter((c) => c[1] === 'radio').map((c) => `${c[0].toFixed(0)}s ${c[2]}`).join(', ')}`);
}

const L = typeof window === 'undefined' ? null : await fetch(`/${FILE}`).then((r) => (r.ok ? r.json() : null));
export const SCENARIOS = {
  /** The same without a voice on the radio: what the words have to be heard over (gen_radio.py --bed). */
  fight_bed: (spec) => Object.assign(SCENARIOS.fight(spec), { voiced: false }),
  fight(spec) {
    const P = pilot(spec), { f, vis } = P, air = { crafts: [] }, M = 10, E = M + NUM.length, dur = Math.ceil(L.end + 1); let ci = 0, wi = 0, k = 0, time = 0;
    const sc = { flight: f, dur, segs: [], mission: L.mission, sound: null, air, combat: {}, voiced: true, captions: [], say: (text, how) => sc.captions.push([+time.toFixed(2), text, how]),
      at(t, dt, cam, audio) {
        time = t; if (t === 0) audio.setAlertPrefs({ voice: 'critical', chimes: true });
        const R = L.rows; while (k < R.length - 2 && R[k + 1].at(-1) <= t) k++;
        const a = R[k], b = R[k + 1] || a, u = Math.min(1, Math.max(0, (t - a.at(-1)) / ((b.at(-1) - a.at(-1)) || 1))), m = (i) => a[i] + (b[i] - a[i]) * u;
        f.position.x = m(0); f.position.y = m(1); f.position.z = m(2);
        const s = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1, q = [3, 4, 5, 6].map((i) => a[i] * (1 - u) + s * b[i] * u), h = Math.hypot(...q) || 1; [f.quaternion.x, f.quaternion.y, f.quaternion.z, f.quaternion.w] = q.map((x) => x / h);
        f.velocity.x = m(7); f.velocity.y = m(8); f.velocity.z = m(9);
        NUM.forEach((n, i) => { f[n] = m(M + i); }); BOOL.forEach((n, i) => { f[n] = !!a[E + 8 + i]; });
        const e = f.engines[0]; e.n1 = m(E); e.afterburner = m(E + 1); e.nozzle = m(E + 2); vis.engines = f.engines; vis.buffet = m(E + 3); vis.slats = m(E + 4); vis.canopy = f.canopy; for (let i = 0; i < 3; i++) vis.gearCompression[i] = m(E + 5 + i);
        while (wi < L.warn.length && L.warn[wi][0] <= t) { f.warnings = Object.fromEntries(L.warn[wi++][1].split(',').filter(Boolean).map((n) => [n, true])); }
        const A = L.crafts[k] || [], B = L.crafts[k + 1] || A; air.crafts.length = A.length;
        A.forEach((c, i) => { const d = B[i] || c, o = air.crafts[i] ||= { pos: {}, vel: {} }, g = (j) => c[j] + (d[j] - c[j]) * u; o.type = c[0]; o.pos.x = g(1); o.pos.y = g(2); o.pos.z = g(3); o.vel.x = g(4); o.vel.y = g(5); o.vel.z = g(6); o.throttle = g(7); o.burner = g(8); o.alive = !!c[9]; o.visible = !!c[10]; });
        while (ci < L.calls.length && L.calls[ci][0] <= t) { const [, op, ...x] = L.calls[ci++]; sc.sound[op]?.(...x); }
        cam.quaternion.set(f.quaternion.x, f.quaternion.y, f.quaternion.z, f.quaternion.w); cam.position.set(0, 1, -4).applyQuaternion(cam.quaternion); cam.position.x += f.position.x; cam.position.y += f.position.y; cam.position.z += f.position.z; cam.updateMatrixWorld();
        return { view: 'cockpit' };
      } };
    return sc;
  },
};

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('missions/fight.mjs')) {
  const v = process.argv.slice(2), opt = (n, d) => { const i = v.indexOf(`--${n}`); return i < 0 ? d : v[i + 1]; };
  await record(v[0] && !v[0].startsWith('--') ? v[0] : 'tr-ege-it-dalasi', +opt('seed', 1), opt('skill', 'good')); process.exit(0);
}
