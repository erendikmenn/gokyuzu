// Flight summary fields of the gameplay beacons (src/core/flight-stats.js) and the per-owner event extras of
// src/core/telemetry.js (landing.js / assist-hud.js keep theirs next to the flight summary). Run: node tests/flight-stats.test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createFixedWingModel, createHelicopterModel } from './fdm.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import { createInput } from '../src/flight/input.js';
import { landingEnds } from '../src/flight/assist.js';
import { APP_STAGES, createFlightStats, enginesOut, kmBucket, phaseOf } from '../src/core/flight-stats.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const DT = 1 / 60;

const air = (o = {}) => ({ velocity: { x: 0, y: 0, z: -150 }, onGround: false, crashed: false, agl: 900, verticalSpeed: 0, gForce: 1, roll: 0, pitch: 2, gear: 0, flapsIndex: 0, fuel: 2000, warnings: {}, ...o });
const ground = (o = {}) => air({ onGround: true, agl: 0, gear: 1, ...o });
function fly(S, secs, fv, view = 'chase') { for (let t = 0; t < secs; t += DT) S.step(DT, typeof fv === 'function' ? fv(t) : fv, view); }

// 1. before start: nothing; the standard paint, real fuel
{
  const S = createFlightStats();
  check('before the flight starts: no fields', S.fields('crash') === null);
  S.start({ livery: '', fuel: 'real', flares: null, smoke: false });
  const f = S.fields('fly'), l = S.fields('land');
  check('fly: lv std, fu r, no fm; land: no lv / fu (joined by session), no fs / smk', f.lv === 'std' && f.fu === 'r' && !('fm' in f) && !('lv' in l) && !('fs' in l) && !('smk' in l), JSON.stringify([f, l]));
}

// 2. a fighter in a display paint: flares, smoke, cockpit share
{
  const S = createFlightStats();
  S.start({ livery: 'soloturk', fuel: 'unlimited', flares: 'limited', smoke: true });
  fly(S, 30, ground(), 'chase');
  fly(S, 10, air(), 'cockpit');
  S.flare(1); S.flare(2); S.flare(0);
  const before = S.fields('land');
  S.smoke();
  const f = S.fields('fly'), l = S.fields('land'), e = S.fields('end');
  check('display paint: fly lv soloturk, fu u, fm l; land fs 3 (salvos)', f.lv === 'soloturk' && f.fu === 'u' && f.fm === 'l' && l.fs === 3, JSON.stringify([f, l]));
  check('smoke: smk 0 until switched on, then 1; end carries lv / fu and the summary', before.smk === 0 && l.smk === 1 && e.smk === 1 && e.lv === 'soloturk' && e.fs === 3);
  check('cockpit share: 10 of 40 s → 25 %', Math.abs(l.ck - 25) <= 1, l.ck);
  check('unlimited fuel: never fo', !('fo' in S.fields('crash')));
  const P = createFlightStats();
  P.start({ livery: '50yil', fuel: 'real', flares: 'limited', smoke: false });
  check('a paint without smoke (F-4E 2020): its id on fly and end, no smk', P.fields('fly').lv === '50yil' && P.fields('end').lv === '50yil' && !('smk' in P.fields('land')));
  check('takeoff / ffc: no flight fields (fields() of other types are empty)', Object.keys(S.fields('takeoff')).length === 0);
}

// 2b. a flight that never leaves the ground: how long, and whether the throttle was found; the camera used longest
{
  const S = createFlightStats(), step = (secs, fv, cam) => { for (let t = 0; t < secs; t += DT) S.step(DT, fv, 'exterior', false, cam); };
  S.start({ fuel: 'real' });
  step(20, ground({ throttle: 0 }), 'chase'); step(12, ground({ throttle: 0.6 }), 'orbit');
  const e = S.fields('end');
  check('end: never took off → gt 32 s, thr 50 %; cam chase', e.gt === 32 && e.thr === 50 && e.cam === 'chase', JSON.stringify(e));
  check('gt / thr / cam only on end', !('gt' in S.fields('land')) && !('cam' in S.fields('crash')));
  S.takeoff(); step(60, air(), 'orbit');
  const f = S.fields('end');
  check('after a take-off: no gt / thr; cam orbit', !('gt' in f) && !('thr' in f) && f.cam === 'orbit', JSON.stringify(f));
  const A = createFlightStats(); A.start({ fuel: 'real' }); fly(A, 5, air()); fly(A, 5, ground());
  check('an airborne start is no flight that never took off', !('gt' in A.fields('end')));
}

// 3. crash context: phase ~2 s before the impact, stall warning, max g of the last 15 s, fuel out
{
  const S = createFlightStats();
  S.start({ livery: '', fuel: 'real', flares: null });
  fly(S, 5, ground());
  S.takeoff();
  fly(S, 30, (t) => air({ agl: 100 + t * 30, verticalSpeed: 10 }));           // take-off then climb
  fly(S, 60, air({ agl: 1500, gForce: 1 }));                                  // cruise
  fly(S, 3, air({ agl: 1500, gForce: 6.2, roll: 75 }));                        // hard turn
  fly(S, 4, air({ agl: 1500, warnings: { stall: true }, gForce: 2 }));         // stall warning
  fly(S, 8, (t) => air({ agl: 1200 - t * 140, verticalSpeed: -60, gear: 0 })); // dive without the warning
  const c = S.fields('crash');
  check('crash: ph from before the impact (dive = crz), gx 6.2 (12 s ago), stw 1 (8 s after the warning)', c.ph === 'crz' && c.gx === '6.2' && c.stw === 1, JSON.stringify(c));
  fly(S, 10, air({ agl: 1500 }));
  const c2 = S.fields('crash');
  check('older than 15 s: stw 0, the turn and the 2 g stretch no longer in gx (1.0)', c2.stw === 0 && c2.gx === '1.0', JSON.stringify(c2));
  fly(S, 1, air({ agl: 800, fuel: 0.3 }));
  check('real fuel at ≤ 0.5 kg: fo 1 on crash and land', S.fields('crash').fo === 1 && S.fields('land').fo === 1);
  S.step(DT, air({ crashed: true, gForce: 40 }), 'chase');
  check('the crashed frame does not count (g 40 ignored)', S.fields('crash').gx === '1.0');
  S.segment();
  fly(S, 2, ground());
  const n = S.fields('crash');
  check('after resetFlight: a new segment (no g, no stall, gnd), page totals kept', !n.gx && n.stw === 0 && n.ph === 'gnd' && n.ck === 0, JSON.stringify(n));
}

// 4. take-off from the model's event only: a bounce is no take-off; an airborne start has none
{
  const S = createFlightStats();
  S.start({ livery: '', fuel: 'real' });
  fly(S, 3, air({ agl: 300 }));
  fly(S, 4, air({ agl: 40, gear: 1, verticalSpeed: -3 }));
  check('airborne start, final approach: ldg (not to)', S.fields('crash').ph === 'ldg');
  const B = createFlightStats();
  B.start({ livery: '', fuel: 'real' });
  fly(B, 3, ground()); fly(B, 0.5, air({ agl: 1 })); fly(B, 3, air({ agl: 2, gear: 1, verticalSpeed: -1 }));
  check('a bounce without the model\'s take-off: not to', B.fields('crash').ph !== 'to', B.fields('crash').ph);
}

// 6. a crash on the assisted approach: its stage, how far the runway was, the player's own hands; engines that had stopped
{
  const go = (S, secs, fv, hands) => { for (let t = 0; t < secs; t += DT) S.step(DT, typeof fv === 'function' ? fv(t) : fv, 'chase', false, '', typeof hands === 'function' ? hands(t) : hands); };
  const app = (stage, dist, on = true) => air({ assist: { on, app: { stage, dist } } }), still = { pitch: 0.02, roll: 0, throttle: 0.6 };
  const make = (o = {}) => { const S = createFlightStats(); S.start({ fuel: 'real', ...o }); return S; };
  const S = make();
  go(S, 20, air(), still);
  check('no assisted approach in the flight: no aa / rd / hn / eo', ['aa', 'rd', 'hn', 'eo'].every((k) => !(k in S.fields('crash'))), JSON.stringify(S.fields('crash')));
  go(S, 20, app('final', 3200), still);
  let c = S.fields('crash');
  check('hands off on final, 3.2 km out: aa final, rd 2-5, hn 0', c.aa === 'final' && c.rd === '2-5' && c.hn === '0', JSON.stringify(c));
  check('land: the hands only (its aa comes from tutorial.js); end and fly: nothing', S.fields('land').hn === '0' && !('aa' in S.fields('land')) && !('rd' in S.fields('land')) && ['end', 'fly'].every((t) => !('aa' in S.fields(t)) && !('hn' in S.fields(t))));
  go(S, 1, app('final', 1500), { ...still, roll: -0.6 }); go(S, 5, app('final', 1200), still);
  check('stick 5 s ago: hn s', S.fields('crash').hn === 's' && S.fields('crash').rd === '0-2');
  go(S, 6, app('final', 900), still);
  check('stick 11 s ago: hn 0 again', S.fields('crash').hn === '0');
  go(S, 1, app('final', 800), (t) => ({ ...still, throttle: 0.6 + 0.3 * t })); go(S, 1, app('final', 700), { ...still, throttle: 0.9, pitch: 1 });
  check('lever and stick: hn sl', S.fields('crash').hn === 'sl', S.fields('crash').hn);
  go(S, 12, air(), { ...still, throttle: 0.9 });
  check('the approach ended 12 s ago: aa off (a landing then: hn without aa)', S.fields('crash').aa === 'off' && S.fields('land').hn === '0');
  go(S, 20, air(), still);
  check('ended more than 30 s ago: not told', !('aa' in S.fields('crash')) && !('hn' in S.fields('land')));
  go(S, 2, app('in', 9000), still); S.step(DT, air({ crashed: true }), 'chase', false, '', still);
  check('the crashed frame (the approach already gone) does not turn it into off', S.fields('crash').aa === 'in' && S.fields('crash').rd === '5-15');
  // the player ends it (the ✕, or assisted flight switched off): the event is sent a few frames after the approach was last seen
  const D = make(); go(D, 3, app('in', 9000), still); go(D, .1, air(), still); const d0 = D.fields('assist'); go(D, 2, air(), still);
  check('dropped by the player: its stage and distance; 2 s later or before any approach nothing', d0.aa === 'in' && d0.rd === '5-15' && !('aa' in D.fields('assist')) && !('aa' in make().fields('assist')), JSON.stringify(d0));
  // the autopilot on at the impact: its mode, whatever the model does with it in the crashed frame; switched off before, or after a reset: nothing
  const onAp = (mode, extra = {}) => air({ autopilot: { on: true, mode, speed: 100, altitude: 500, ...extra } }), hit = air({ crashed: true, autopilot: { on: false, mode: '' } });
  const ao = (fv, o) => { const M = make(o); go(M, 2, fv, still); M.step(DT, hit, 'chase', false, '', still); return M.fields('crash').ao; };
  const late = make(); go(late, 2, onAp('HDG ALT'), still); go(late, 0.1, air(), still); const reset = make(); go(reset, 2, onAp('HDG ALT'), still); reset.segment();
  check('the autopilot on at the crash: ao with its mode; off before it, after a reset, or on a landing: nothing', ao(onAp('HDG ALT')) === 'hdg' && ao(onAp('NAV ALT', { lnav: true })) === 'nav' && ao(onAp('LOC G/S')) === 'app' && ao(onAp('HOVER'), { helicopter: true }) === 'hov'
    && ao(air()) === undefined && !('ao' in late.fields('crash')) && !('ao' in reset.fields('crash')) && !('ao' in late.fields('land')));
  const DH = make({ helicopter: true }); go(DH, 3, app('slow', 0), still); check('helicopter: the stage only', DH.fields('assist').aa === 'slow' && !('rd' in DH.fields('assist')));
  S.segment();
  check('after a reset: nothing of the flight before', !('aa' in S.fields('assist')) && !('aa' in S.fields('crash')) && !('eo' in S.fields('crash')));
  const A = make(); go(A, 3, app('final', 3000), { ...still, throttle: 0.9 });
  check('where the lever stands when the flight starts is no use of it', A.fields('crash').hn === '0');
  const B = make(); go(B, 3, app('final', 3000, false), still); check('the assisted flight switched off: no approach', !('aa' in B.fields('crash')));
  const H = make({ helicopter: true }); go(H, 4, app('descend', 0), (t) => ({ ...still, throttle: 0.4 + 0.1 * t })); c = H.fields('crash');
  check('helicopter: stage without a runway distance; the lever its hold moves is not the player', c.aa === 'descend' && !('rd' in c) && c.hn === '0', JSON.stringify(c));
  const N = make(); go(N, 3, app('final', 3000)); check('no controls handed over: no hn (not "hands off")', N.fields('crash').aa === 'final' && !('hn' in N.fields('crash')));
  // the game moves the lever too (the assist, the autopilot): input.js counts it in `synced`, and that is not the player
  const L = make(); go(L, 3, app('final', 3000), { ...still, synced: 4 }); go(L, 2, app('rollout', 0), { ...still, throttle: 0, synced: 5 });
  check('the lever moved by the game: hn 0', L.fields('crash').hn === '0', L.fields('crash').hn);
  go(L, 1, app('rollout', 0), (t) => ({ ...still, throttle: 0.5 * t, synced: 5 })); check('… and by the player after it: hn l', L.fields('crash').hn === 'l');
  const T = make(); go(T, 2, app('final', 3000), { ...still, synced: 1 }); go(T, 1, app('final', 2900), { ...still, throttle: 0.65, synced: 1 }); check('a small push of the lever (5 %) is the player\'s', T.fields('crash').hn === 'l');
  const P = make(); go(P, 3, app('final', 3000), { ...still, pitch: 0.06 }); check('a stick the assist gives way to is a use of it (a pad pushed half way)', P.fields('crash').hn === 's');
  const auto = { on: true, mode: 'LOC G/S', speed: 70, altitude: 900 };
  const O = make(); go(O, 3, { ...app('final', 3000), autopilot: auto }, still); check('the autopilot switched on during the approach flies it: hn a', O.fields('crash').hn === 'a' && O.fields('land').hn === 'a');
  const OH = make({ helicopter: true }); go(OH, 3, { ...app('slow', 0), autopilot: auto }, still); check('a helicopter\'s assist flies through its autopilot: not told', OH.fields('crash').hn === '0');
  const G = make(); go(G, 3, air({ assist: { on: true, app: { stage: 'final', dist: 3000, via: 'gear' } } }), still); check('the gear started the approach: av g', G.fields('crash').av === 'g' && G.fields('land').av === 'g' && !('av' in O.fields('crash')));
  const X = make(); go(X, 1, app('someName <b>', NaN), still); check('only the fixed stage codes leave the page', X.fields('crash').aa === 'other');
  check('no distance yet: no rd (not 0-2)', !('rd' in X.fields('crash')));
  const E = make(); go(E, 1, air({ engines: [{ out: true }, { out: false }] }), still);
  const p1 = E.fields('crash').eo; go(E, 1, air({ engines: [{ out: true }, { failed: true }] }), still);
  check('engines: one of two p, both a (crash and land); running again: gone', p1 === 'p' && E.fields('crash').eo === 'a' && E.fields('land').eo === 'a' && (go(E, 1, air({ engines: [{ out: false }] }), still), !('eo' in E.fields('land'))));
  const F = make(), F2 = make({ fuel: 'unlimited' }), dry = air({ fuel: 0, engines: [{ out: false, failed: false }, { out: false, failed: false }] }); go(F, 1, dry, still); go(F2, 1, dry, still);
  check('empty tanks: eo a with fo 1 (the models leave the engines unmarked); unlimited fuel: not', F.fields('crash').eo === 'a' && F.fields('crash').fo === 1 && F.fields('land').eo === 'a' && !('eo' in F2.fields('crash')));
  check('enginesOut: no list, an empty one, all running → nothing', enginesOut(undefined) === '' && enginesOut([]) === '' && enginesOut([{ n1: 90 }]) === '');
  check('kmBucket edges', [0, 1999, 2000, 4999, 5000, 14999, 15000].map(kmBucket).join() === '0-2,0-2,2-5,2-5,5-15,5-15,15+');
  // the real models through the view the game reads: the fields are there under these names (the UH-60 has no `out`)
  const world = { runways: JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')), getGroundHeight: () => 4, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
  for (const id of ['f16', 'a320neo', 'uh60']) {
    const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, helicopter = spec.category === 'helicopter';
    const host = createInThreadHost({ world }), v = host.attach(helicopter ? createHelicopterModel(spec, {}) : createFixedWingModel(spec, {})), M = make({ helicopter });
    v.reset({ x: -9000, z: -12000, heading: 200, altitude: helicopter ? 150 : 900, speed: helicopter ? 30 : 125 }, world, { approach: false, gearDown: false, flapIndex: 0 });
    v.setAssist(true);
    const st = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: v.pendingThrottle ?? 0.5 };
    const run = (secs) => { for (let i = 0; i < secs * 30 && !v.crashed; i++) { host.step(1 / 30, st, world); host.frame(); M.step(1 / 30, v, 'exterior', false, '', st); } return M.fields('crash'); };
    const c0 = run(3), asked = v.assist.requestApproach(world), c1 = run(4);
    if (!helicopter) st.throttle = 1;
    const c2 = run(1); v.failures.inject('engineAll'); const c3 = run(2);
    // the ✕: its event takes the stage and the distance of the approach it ends; a new approach at once does not
    const flying = !v.crashed && !!v.assist.app, stage = flying && v.assist.app.stage, drop = M.fields('assist', { st: 'drop' }); v.assist.cancelApproach(); run(.2);
    const again = M.fields('assist', { st: 'app' }); run(3);
    check(`${id}, real model: the ✕ is told with the stage it ended`, flying && drop.aa === stage && (helicopter ? !('rd' in drop) : !!drop.rd) && !('aa' in again) && !('aa' in M.fields('assist', { st: 'off' })), JSON.stringify([flying, stage, drop, again]));
    check(`${id}, real model: engines and approach seen through the view`, !('aa' in c0) && !('eo' in c0) && asked && APP_STAGES.includes(c1.aa) && (helicopter ? !('rd' in c1) : c1.rd === '5-15') && c1.hn === '0'
      && c2.hn === (helicopter ? '0' : 'l') && !('eo' in c2) && c3.eo === 'a', JSON.stringify([c0, c1, c2, c3]));
  }
  // hands off from the button to the end of the roll-out, with the page's own input module (it adopts the lever the assist
  // moves): never the player's lever; and the autopilot switched on for the last part
  for (const id of ['a320neo', 'f16']) {
    const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, host = createInThreadHost({ world }), v = host.attach(createFixedWingModel(spec, {})), M = make();
    const rw = landingEnds(world.runways, 3000)[0], d = 9000, was = globalThis.__game;
    v.reset({ x: rw.x - rw.dx * d, z: rw.z - rw.dz * d, heading: rw.course, altitude: 450, speed: id === 'f16' ? 90 : 78 }, world, { approach: true, gearDown: true, flapIndex: 3 });
    v.setAssist(true); globalThis.__game = { view: v };
    const input = createInput(new EventTarget()), seen = new Set(); let landed = null, moved = 0;
    v.on('touchdown', () => { landed ??= M.fields('land'); });
    try {
      input.update(1 / 30); host.step(1 / 30, input.state, world); host.frame(); v.assist.requestApproach(world);
      for (let i = 0; i < 300 * 30 && !v.crashed && !(landed && v.groundSpeed < 5); i++) {
        const before = input.state.throttle; input.update(1 / 30); if (input.state.throttle !== before) moved++;
        host.step(1 / 30, input.state, world); host.frame(); M.step(1 / 30, v, 'exterior', false, '', input.state); const c = M.fields('crash'); if (c.hn) seen.add(c.hn);
      }
    } finally { globalThis.__game = was; }
    check(`${id}, hands off to the end of the roll-out: the lever moved (${moved}×), never told as the player's`, landed && moved > 0 && landed.hn === '0' && [...seen].join() === '0', JSON.stringify([landed, moved, [...seen]]));
  }
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), hudSrc = readFileSync(new URL('../src/ui/assist-hud.js', import.meta.url), 'utf8');
  check('main.js adds the flight\'s fields to the assist events; only the ✕ itself sends a drop, before it ends the approach', /for \(const t of \[[^\]]*'assist'[^\]]*\]\) setEventExtras\(t, \(d\) => flightStats\.fields\(t, d\), 'flight'\)/.test(main)
    && hudSrc.split("st: 'drop'").length === 2 && /xBtn\.addEventListener\('click', [^\n]*if \(a && a\.app\) trackEvent\('assist', \{ st: 'drop'[^\n]*a\.cancelApproach\(\)/.test(hudSrc));
  check('main.js hands the controls over', /flightStats\.step\(dt, fv, cameraRig\.view, simHost\.resetting, cameraRig\.mode, input\.state\)/.test(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8')));
  // the codes are those of the module that flies it
  const src = readFileSync(new URL('../src/flight/assist.js', import.meta.url), 'utf8');
  const used = new Set([...src.matchAll(/\bstage(?: = |: | === | !== )'(\w+)'/g)].map((m) => m[1]));
  check('every stage of src/flight/assist.js is in APP_STAGES', used.size > 6 && [...used].every((k) => APP_STAGES.includes(k)), [...used].join());
}

// 5. helicopters: no stw, hover instead of gear / flaps; phases
{
  const S = createFlightStats();
  S.start({ livery: '', fuel: 'real', helicopter: true });
  fly(S, 4, air({ agl: 10, velocity: { x: 2, y: 0, z: 0 }, gear: 1, verticalSpeed: -2, warnings: { stall: true } }));
  const c = S.fields('crash');
  check('helicopter: no stw; low and slow = hov (its gear is always down)', !('stw' in c) && c.ph === 'hov', JSON.stringify(c));
  const s = { sinceTakeoff: -1, sinceMan: 1e9 };
  const P = (fv, o = {}) => phaseOf(fv, { ...s, ...o });
  check('phases: gnd, to, man, ldg, app, clb, crz, ldg after a take-off on the ground', P(ground()) === 'gnd' && P(air({ agl: 80 }), { sinceTakeoff: 6 }) === 'to'
    && P(air(), { sinceMan: 1 }) === 'man' && P(air({ agl: 40, gear: 1, verticalSpeed: -3 })) === 'ldg'
    && P(air({ agl: 400, gear: 1, verticalSpeed: -4 })) === 'app' && P(air({ verticalSpeed: 8 })) === 'clb' && P(air()) === 'crz'
    && P(ground(), { sinceTakeoff: 30 }) === 'ldg');
}

// 6. Codex (aday-44): resets of the view, the worker's answer, helicopter ground speed, airborne start, resumed flights
{
  // every FlightView reset starts a segment (R, mission retry, "Son yaklaşmaya git" all go through view.reset)
  const S = createFlightStats();
  S.start({ livery: '', fuel: 'real' });
  const v = air({ resets: 3, gForce: 7, warnings: { stall: true } });
  fly(S, 2, v);
  check('first step: the reset count is only noted (no segment), the hard turn counts', S.fields('crash').gx === '7.0');
  const after = air({ resets: 4, agl: 300 });
  S.step(DT, { ...v }, 'chase', true);           // worker: reset sent, its answer not yet in (old state)
  S.step(DT, { ...v, resets: 4 }, 'chase', true);
  check('settling (reset not answered): old state not sampled after the new segment', !S.fields('crash').gx && S.fields('crash').stw === 0, JSON.stringify(S.fields('crash')));
  fly(S, 3, after);
  const c = S.fields('crash');
  check('after the reset: new segment, airborne start → no gnd / to', c.gx === '1.0' && c.stw === 0 && c.ph === 'crz', JSON.stringify(c));
  fly(S, 4, { ...after, onGround: true, agl: 0, gear: 1 });
  check('airborne start, then on the runway: ldg (not gnd)', S.fields('crash').ph === 'ldg', S.fields('crash').ph);
  // helicopter: fast and low is not a hover (no groundSpeed field: from the velocity)
  const H = createFlightStats();
  H.start({ livery: '', fuel: 'real', helicopter: true });
  fly(H, 4, air({ agl: 20, groundSpeed: undefined, velocity: { x: 40, y: 0, z: -10 } }));
  check('helicopter fast below 30 m: crz, not hov', H.fields('crash').ph === 'crz', H.fields('crash').ph);
  const R = createFlightStats();
  R.start({ livery: 'soloturk', fuel: 'real', resumed: true });
  const N = createFlightStats(); N.start({ livery: '', fuel: 'real' });
  check('resumed flight: fly says rs=1 (a new one does not)', R.fields('fly').rs === 1 && !('rs' in N.fields('fly')));
  const G = createFlightStats(); G.start({ livery: '', fuel: 'real', night: true });
  check('night flight: fly and end say ni=1, a flight by day nothing, the other events nothing; main.js hands it over', G.fields('fly').ni === 1 && G.fields('end').ni === 1 && !('ni' in N.fields('fly')) && !('ni' in N.fields('end'))
    && !('ni' in (G.fields('crash') || {})) && /flightStats\.start\([^;]*night: !!state\.night/.test(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8')));
}

// 8. Codex (second round): end carries the fallback flags; hooks before start() (statistics off) keep nothing;
//    a resumed flight binds its outcome beacons (tutorial.js track) and the statistics-off page never starts
{
  const E = createFlightStats();
  E.start({ livery: 'soloturk', fuel: 'real', flares: 'unlimited', resumed: true, mission: true });
  const e = E.fields('end');
  check('end: lv, fu, fm, rs, mi (the report\'s fallback for a lost fly); a resumed mission\'s fly says mi=1', e.lv === 'soloturk' && e.fu === 'r' && e.fm === 'u' && e.rs === 1 && e.mi === 1
    && E.fields('fly').mi === 1, JSON.stringify(e));
  const Z = createFlightStats();
  Z.flare(3); Z.smoke(); Z.takeoff(); Z.step(DT, air(), 'cockpit');
  Z.start({ livery: '', fuel: 'real', flares: 'limited', smoke: true });
  const z = Z.fields('land');
  check('hooks before start(): nothing kept (fs 0, smk 0)', z.fs === 0 && z.smk === 0, JSON.stringify(z));
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), tut = readFileSync(new URL('../src/ui/tutorial.js', import.meta.url), 'utf8');
  check('resumed flight: onboarding.track binds its take-off / landing / crash beacons; statistics off: start() skipped',
    /if \(resumed\) \{[^]*?onboarding\.track\(\{ flight: state\.view/.test(main) && /track\(\{ flight, def: d, spawn: sp \} = \{\}\) \{[^]*?bindFlight\(flight\);/.test(tut)
    && /if \(telemetryOn\) flightStats\.start\(/.test(main));
}

// 7. telemetry.js: extras per owner, merged; a second registration of an owner replaces it; null removes it
{
  const mod = new URL('../src/core/telemetry.js', import.meta.url).href;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    const urls = [];
    globalThis.location = { search: '', hostname: 'game.example', origin: 'https://game.example', pathname: '/' };
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'tr', doNotTrack: null, userAgent: '' }, configurable: true });
    globalThis.document = { referrer: '', hidden: false }; globalThis.window = globalThis; globalThis.addEventListener = () => {};
    globalThis.innerWidth = 800; globalThis.innerHeight = 600; globalThis.devicePixelRatio = 1; globalThis.setInterval = () => 0;
    globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
    globalThis.fetch = (u) => { urls.push(String(u)); return Promise.resolve({ ok: true }); };
    const T = await import(${JSON.stringify(mod)});
    try { T.startTelemetry({ build: { version: 't' }, renderer: null, quality: 'low', state: () => null }); } catch { /* ignore */ }
    T.setEventExtras('land', () => ({ fpm: 120 }));
    T.setEventExtras('land', (d) => ({ lv: 'std', fs: 2, ac: 'forged', saw: d.ac }), 'flight');
    T.setEventExtras('land', () => ({ fpm: 130 }));
    T.setEventExtras('land', () => { throw new Error('x'); }, 'broken');
    T.trackEvent('land', { ac: 'f16', t: 'bad' });
    T.setEventExtras('fly', () => ({ mi: 1 }), 'flight');
    T.trackEvent('fly', { ac: 'f16', mi: undefined });
    T.trackEvent('fly', { ac: 'f16', mi: 'm7' });
    T.setEventExtras('land', null, 'flight');
    T.trackEvent('land', { ac: 'f16' });
    console.log(JSON.stringify(urls.filter((u) => u.includes('t=land') || u.includes('t=fly')).map((u) => Object.fromEntries(new URLSearchParams(u.split('?')[1])))));`], { encoding: 'utf8' }).trim();
  const all = JSON.parse(out), [a, b] = all.filter((q) => q.t === 'land'), [f1, f2] = all.filter((q) => q.t === 'fly');
  check('event extras: an undefined base key does not hide an extra (fly mi=1 sent); a real base value still wins', f1 && f1.mi === '1' && f2 && f2.mi === 'm7', out);
  check('event extras: landing (default owner, replaced) and flight summary side by side; a throwing one is skipped', a && a.fpm === '130' && a.lv === 'std' && a.fs === '2' && a.t === 'land', out);
  check('event extras: each gets the event\'s own data, and never replaces its keys', a && a.saw === 'f16' && a.ac === 'f16', out);
  check('event extras: null removes an owner', b && b.fpm === '130' && !('lv' in b), out);
}

// ---- the autopilot's engagements
{
  const { apMode } = await import('../src/core/flight-stats.js');
  const A = (o = {}) => ({ on: true, mode: 'HDG ALT', altitude: 1000, speed: 128.6, lnav: false, ...o });
  const S = createFlightStats(); S.start({ fuel: 'real' });
  check('ap: nothing to report before it was ever engaged', S.apOff('pilot') === null);
  fly(S, 30, air({ ias: 180, altitude: 2000, autopilot: A() }));
  let e = S.apOff('pilot');
  check('ap: let go far too fast and far too high', e && e.st === 'off' && e.why === 'pilot' && e.md === 'hdg' && e.sec === 30 && e.dv === '2' && e.dh === '2', JSON.stringify(e));
  check('ap: one engagement is reported once', S.apOff('pilot') === null);
  fly(S, 10, air({ ias: 129, altitude: 1010, autopilot: A({ mode: 'NAV ALT', lnav: true }) }));
  e = S.apOff('');
  check('ap: at its targets, route mode, no reason given', e && e.why === 'other' && e.md === 'nav' && e.dv === '0' && e.dh === '0' && e.sec === 10, JSON.stringify(e));
  fly(S, 5, air({ ias: 110, altitude: 300, autopilot: A({ mode: 'LOC G/S' }) }));
  e = S.apOff('touchdown');
  check('ap: an approach has no selected height; slower than selected = b', e && e.md === 'app' && !('dh' in e) && e.dv === 'b', JSON.stringify(e));
  fly(S, 5, air({ ias: 129, altitude: 1000, autopilot: A() })); fly(S, 1, air({ resets: 1 }));
  check('ap: a flight reset drops the engagement', S.apOff('pilot') === null);
  S.apOff(''); fly(S, 5, air({ ias: 30, altitude: 900, agl: 100, autopilot: A({ speed: 30, altitude: 100, radar: true }) }));
  check('ap: a radar height is compared with the height over the ground', S.apOff('').dh === '0');
  check('ap: hover mode code', apMode({ mode: 'HOVER' }) === 'hov' && apMode({ mode: '', navHover: true }) === 'hov');
}

// 9. how a flight came down, in coarse steps; the same for a dogfight round lost in a crash
{
  const make = () => { const S = createFlightStats(); S.start({ livery: '', fuel: 'real' }); return S; };
  const go = (S, secs, fv, hands) => { for (let t = 0; t < secs - 1e-6; t += DT) S.step(DT, typeof fv === 'function' ? fv(t) : fv, 'chase', false, 'chase', hands); };
  const off = { pitch: 0, roll: 0, throttle: 0.8, synced: 0 }, back = { ...off, pitch: 0.6 }, hit = air({ crashed: true });
  // 20 s of a dive from 2,000 m at 100 m/s, the nose 40° down, 70° of bank, 250 m/s; PULL UP in the last 3 s, the stick back in the last 2
  const dive = (S) => { const at = (t0) => (t) => air({ agl: 2000 - 100 * (t0 + t), pitch: -40, roll: -70, ias: 250, warnings: { pullUp: t0 + t >= 17 } }); go(S, 18, at(0), off); go(S, 2, at(18), back); S.step(DT, hit, 'chase', false, 'chase', off); return S; };
  const S = dive(make()), c = S.fields('crash'), pick = (o) => ['h10', 'nd', 'bk', 'kt', 'pu', 'pl'].map((k) => o[k]).join(' ');
  check('a dive: 1,000 m ten seconds before, nose -60 … -30, bank 60 … 90, 400 … 500 kt, PULL UP for 2 … 4 s, stick back', pick(c) === '600-1200 -60 60 400 2-4 1', pick(c));
  const d = S.fields('duel', { st: 'lose', why: 'crash' });
  check('the round of a dogfight lost that way says the same, with the phase, the g, the stall warning and the cockpit share', pick(d) === pick(c) && d.ph === c.ph && d.gx === c.gx && d.stw === 0 && d.ck === 0 && !('ao' in d), JSON.stringify(d));
  check('every other event of a dogfight says nothing of it', [{ st: 'start' }, { st: 'win', why: 'points' }, { st: 'lose', why: 'time' }, { st: 'quit', why: 'page' }].every((e) => !Object.keys(S.fields('duel', e)).length) && !('h10' in S.fields('land')) && !('h10' in S.fields('end')));
  const L = make(); go(L, 30, air({ agl: 100, pitch: 5, roll: 0, ias: 80 }), off);
  check('level and low, no warning, hands off', pick(L.fields('crash')) === '0-150 0 0 100 0 0', pick(L.fields('crash')));
  const K = make(); go(K, 2, air({ agl: 900, ias: 80 }), off);
  check('two seconds after the start: only what is known', pick(K.fields('crash')) === '    0 0', JSON.stringify(K.fields('crash')));
  const blink = make(); go(blink, 20, (t) => air({ warnings: { pullUp: t > 10 && t % 2 > 0.6 } }), off); const long = blink.fields('crash').pu;
  go(blink, 3, air(), off); const gone = blink.fields('crash').pu; dive(S); S.segment(); go(S, 1, air(), off);
  check('PULL UP that blinks is one warning; three seconds of silence end it; a reset forgets the flight before', long === '4-8' && gone === '0' && S.fields('crash').pu === '0' && !('h10' in S.fields('crash')), `${long} ${gone}`);
}

for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail !== '' && !r.ok ? `  ${r.detail}` : ''}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`flight-stats: ${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
