// Flight summary fields of the gameplay beacons (src/core/flight-stats.js) and the per-owner event extras of
// src/core/telemetry.js (landing.js / assist-hud.js keep theirs next to the flight summary). Run: node tests/flight-stats.test.mjs
import { execFileSync } from 'node:child_process';
import { createFlightStats, phaseOf } from '../src/core/flight-stats.js';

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

for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail !== '' && !r.ok ? `  ${r.detail}` : ''}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`flight-stats: ${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
