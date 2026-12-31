// Rescue and aid with the UH-60 / T-70 (missions 27-31): the forest fire and its water, the hoist, people who come aboard.
// This file is what happens; what it looks like is in view.js (loaded by prepare(), so the Node tests fly without it).
// A mission brings `rescue` in its build():
//   base         kg at the start without water (crew and gear aboard)
//   help         true: the crew trims the hover over the point and its height, 'side': only sideways (levels 2-3)
//   fire         { x, z, up, length, behind?, seed? }      systems/rescue/fire-sim.js
//   full         the bucket starts full
//   scene        what view.js puts there: { kind: 'forest' | 'sea' | 'peak' | 'village' | 'plain', x, y, z }
// The objectives (objectives.js) run the show: each tells this system it is the current one, and what it needs.
import { keySet } from '../../../ui/tutorial-keys.js';
import { clamp, dirOf } from '../../util.js';
import { createFire } from './fire-sim.js';
import { loadCode } from '../../../core/load-code.js';
import { createTank, createFootprint, landing, fallTime, TANK } from './water.js';
import { createBucket, REACH, BUCKET } from './bucket.js';
import { createCrewHover } from './crew.js';
import { objectives, objectiveMax } from './objectives.js';
import { $t } from '../../../i18n/index.js';

export { objectives, objectiveMax };
const PASS = 34;              // m over the ground: the height the rings lead to (the bucket hangs 7 m lower; the pines are 15-18 m tall)
const LINE_UP = 420;          // m before the front: the first ring
const PERSON = 92;            // kg with clothes and harness
const STEP = 240;             // kg: the weight changes in steps (each costs the simulation about 3 ms: src/sim/view.js setMass)

export function create(o) {
  const { mission, env, state, say } = o, M = mission.rescue || {}, world = o.world || {};
  const w = mission.weather || {}, wdir = dirOf((w.windFromDeg || 0) + 180), wv = (w.windKt || 0) * 0.514444;
  const wind = { x: wdir.dx * wv, z: wdir.dz * wv, speed: wv };
  const fire = M.fire ? createFire({ behind: 95, ...M.fire, groundAt: env.groundAt, windFromDeg: w.windFromDeg, windKt: w.windKt }) : null;
  const tank = fire ? createTank() : null, foot = fire ? createFootprint() : null, bucket = fire ? createBucket() : null;
  const crew = createCrewHover({ help: M.help ?? true, ...M.crew });
  const P = () => ({ x: 0, y: 0, z: 0 });
  const run = { a: P(), b: P(), mid: P(), share: 0 }, rings = [P(), P(), P()], rdir = { x: 0, z: 0 }, hit = { x: 0, z: 0, t: 0, sig: 5, part: 1 };
  const packets = Array.from({ length: 96 }, () => ({ on: false, t: 0, x: 0, z: 0, sig: 0, l: 0 }));
  let view = null, kg = 0, f = null, held = null, best = 0, seen = 0, gap = 0, passes = 0, packT = 0, before = 0, fanT = 0, runT = 0, flareT = 0, winchWas = '', told = false, ring = 0, left = false, aimed = false, out = false;
  const S = () => env.sys && env.sys.sound;
  const play = (id, at, gain) => { const y = S(); if (y && y.play) y.play(id, at ? { x: at.x, y: at.y, z: at.z, gain } : undefined); };
  const loops = {};                                       // id → { k, x, z } as last told: the sound system hears of changes, not of frames
  const loop = (id, k, at) => {
    const l = loops[id] || (loops[id] = { k: 0, x: 0, z: 0 }); k = Math.round(k * 20) / 20;
    if (l.k === k && !(k > 0 && at && Math.abs(at.x - l.x) + Math.abs(at.z - l.z) > 4)) return;
    l.k = k; if (at) { l.x = at.x; l.z = at.z; } const y = S(); if (y && y.loop) y.loop(id, k, at);
  };
  const swell = P();

  const key = (a) => keySet(o.input && o.input.gamepadConnected ? 'pad' : 'kb', 'helicopter').label(a);
  crew.onOffer = () => say(o.touch ? $t('"Askıda tut"a bas: mürettebat seni üstüne getirir') : $t`"Askıda tut"a bas (${key('autopilot')}): mürettebat seni üstüne getirir`, 'info');
  crew.onEngage = () => say(o.touch ? $t('"Askıda tut" açık: mürettebat ince ayar yapıyor') : $t`"Askıda tut" açık (${key('autopilot')}): mürettebat ince ayar yapıyor`, 'info');
  crew.onRelease = () => say($t('"Askıda tut" kapalı: uçuş sende'), 'info');

  const sys = {
    fire, tank, bucket, wind, run, rings, rdir, packets, crew,
    current: null,          // the objective that runs now (it says so in its update)
    controlled: false,      // the fire is under control
    dropped: null,          // a drop just let go: { T, fall, byHand, gone (after it came down) }
    pumping: 0, overWater: false, aboard: 0, wayToDoor: undefined, wantDrop: false,
    get entry() { return rings[ring]; }, get ring() { return ring; },
    get view() { return view; },
    async prepare() {
      f = o.flight && o.flight();
      if (f && f.setMass && M.base) f.setMass(M.base + (tank ? BUCKET.kg : 0) + (M.full ? TANK.litres : 0));
      if (!o.loader) return;                                                // (Node: no pictures)
      const V = await loadCode(() => import('./view.js'));
      view = await V.createRescueView({ ...o, sys, spec: M, env });
      if (sys.current == null && view) view.reset();
    },
    reset() {
      f = o.flight();
      sys.current = null; sys.controlled = false; sys.dropped = null; sys.pumping = 0; sys.aboard = 0; sys.wayToDoor = undefined; sys.wantDrop = false;
      crew.reset(); held = null; best = 0; seen = 0; gap = 0; passes = 0; packT = 0; fanT = 0; runT = 0; flareT = 0; winchWas = ''; aimed = false; told = false; ring = 0;
      for (const p of packets) p.on = false;
      if (fire) { fire.reset(); tank.reset(M.full ? TANK.litres : 0); bucket.reset(f.velocity.x, f.velocity.z, tank.litres); ovx = f.velocity.x; ovz = f.velocity.z; lineUp(); }
      weigh(true);
      for (const id in loops) loop(id, 0);
      if (view) view.reset();
    },
    /** The pilot's own release (G, the pad's gear button, the touch button). */
    drop() { sys.wantDrop = true; },
    control(inp, dt) { return crew.control(inp, dt, f || o.flight()); },
    update(dt, s, phase) {
      f = o.flight();
      const cur = sys.current && sys.current.status === 'active' ? sys.current : null;
      const hold = cur && cur.hold && dt > 0 ? cur.hold : dt > 0 ? null : held;
      if (hold !== held) { held = hold; crew.aim(hold); }
      if (!(dt > 0)) sys.wantDrop = false;                                  // (the key pressed on the card or in a pause drops nothing)
      if (dt > 0) {
        sys.overWater = !!(world.isWater && world.isWater(s.x, s.z));
        if (fire) burn(dt, s, cur);
        sounds(dt, s, cur);
        weigh(false);
      }
      if (phase === 'result' && M.base && kg !== M.base) { kg = M.base; f.setMass(kg); }   // (behind the result: the water and the people are off)
      // (after the last objective the flight goes on for a moment with the mission's clock standing: the picture keeps moving)
      const now = performance.now(), real = o.state && (o.state.paused || o.state.helpVisible) ? 0 : Math.min(0.05, (now - clock) / 1000); clock = now;
      if (view) view.update(phase === 'ending' && !(dt > 0) ? real : dt, s, phase, cur);
    },
    finish() { for (const id in loops) if (id !== 'fire-roar') loop(id, 0); if (view) view.finish(); },
    /** The hoist or the cabin has another one (the objectives call it). */
    take(n = 1) { sys.aboard += n; weigh(true); play('door-in'); },
    play, loop,
  };
  if (o.input && o.input.on && fire) o.input.on('gear', () => sys.drop());

  /** kg: the weight the model flies with now. */
  function weigh(force) {
    if (!f || !f.setMass || !M.base) return;
    // (the water in the bucket weighs nothing while the bucket is under water: he feels it on the way up)
    const want = M.base + (tank ? BUCKET.kg + tank.litres * (1 - bucket.sub) : 0) + sys.aboard * PERSON, d = Math.abs(want - kg);
    if (force || d >= STEP || (d > 15 && tank && !tank.dropping && !sys.pumping && !(bucket.sub > 0 && bucket.sub < 1))) { kg = want; f.setMass(kg); }
  }

  /** Three rings lead over the strongest part of the front: one to line up, one where it begins, one where it ends. */
  function lineUp(s) {
    fire.run(TANK.swath, run);
    if (s) left = Math.hypot(run.b.x - s.x, run.b.z - s.z) < Math.hypot(run.a.x - s.x, run.a.z - s.z);   // (from the end he is nearer to)
    const a = left ? run.b : run.a, b = left ? run.a : run.b;
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; rdir.x = (b.x - a.x) / L; rdir.z = (b.z - a.z) / L;
    let top = -1e9; for (let k = 0; k <= 8; k++) top = Math.max(top, env.groundAt(a.x + (b.x - a.x) * k / 8, a.z + (b.z - a.z) * k / 8));
    // (the rings stand upwind by what the wind carries the falling sheet aside)
    landing(0, 0, PASS - REACH, 0, 0, wind.x, wind.z, hit); const al = hit.x * rdir.x + hit.z * rdir.z, ox = al * rdir.x - hit.x, oz = al * rdir.z - hit.z;
    const put = (p, q, d, y) => { p.x = q.x + rdir.x * d + ox; p.z = q.z + rdir.z * d + oz; p.y = Math.max(y, env.groundAt(p.x, p.z) + PASS); };
    put(rings[0], a, -LINE_UP, top + PASS + 20); put(rings[1], a, -25, top + PASS); put(rings[2], b, 25, top + PASS);
    if (view) view.setRings(rings, rdir);
  }

  function burn(dt, s, cur) {
    fire.update(dt);
    const dropNow = cur && cur.def.type === 'drop' && !sys.dropped && cur.hit < 0;
    const agl = s.y - env.groundAt(s.x, s.z), vx = f.velocity.x, vz = f.velocity.z, fall = Math.max(2, agl - REACH);   // (the water leaves at the bucket's foot)
    bucket.update(dt, sys.overWater ? agl : null, vx, vz, (vx - ovx) / dt, (vz - ovz) / dt, tank.litres); ovx = vx; ovz = vz;
    if (dropNow && !tank.dropping) {
      if (!aimed) { aimed = true; out = false; ring = 0; runT = 6; lineUp(s); } else if ((runT -= dt) <= 0) { runT = 6; if (!ring) lineUp(); }
      if (!told && ring === 1) { told = true; say(o.touch ? $t('Hat boyunca geç: SU BIRAK\'a bas') : $t`Hat boyunca geç: suyu ${key('gear')} bırakır`, 'info'); }
      let along = (s.x - rings[1].x) * rdir.x + (s.z - rings[1].z) * rdir.z; const L = Math.hypot(rings[2].x - rings[1].x, rings[2].z - rings[1].z), side = Math.abs((s.x - rings[1].x) * rdir.z - (s.z - rings[1].z) * rdir.x);
      if (along > L + 30 && ring === 2) { left = !left; lineUp(); along = L - along; out = true; }      // past it with the water: on to the far ring, turn there, back
      if (out) { ring = 0; if (along < -LINE_UP + 40) { out = false; ring = 1; } } else ring = along > -10 && side < 90 ? 2 : along > -LINE_UP + 60 && side < 220 ? 1 : ring === 2 ? 1 : ring;
      const T = clamp(TANK.swath / Math.max(1, s.gs), TANK.minT, TANK.maxT);
      foot.set(s.x, s.z, fall, vx, vz, wind.x, wind.z, tank.litres, T);
      const now = agl < 95 && agl > 6 ? fire.wouldDouse(foot) : 0, could = Math.max(0.05, run.share * 0.85);
      // the crew opens at the best moment of a good pass (a crossing of the front would wet twenty metres of it: they wait)
      const need = passes >= 2 ? 0.14 : passes ? 0.26 : 0.38;
      if (now > best) best = now;
      if (now > 0.05) { seen += dt; gap = 0; } else if (seen > 0 && (gap += dt) > 2.5) {
        if (best < need * could) { passes++; say(best < 0.12 * could ? $t('Işıklı halkalardan geç: ateş hattı boyunca') : $t('Su boşa gider: hat boyunca, alçak ve yavaş geç'), 'info'); }
        seen = 0; best = 0; gap = 0;
      }
      const ripe = best > need * could && now < best * 0.985 && now > 0.4 * best;
      if (sys.wantDrop && agl > 4) { sys.wantDrop = false; release(s, true, fall); } else if (ripe) release(s, false, fall);
    } else {
      if (sys.wantDrop) { sys.wantDrop = false; if (tank.litres > 50 && !tank.dropping) release(s, true, fall); }
      if (!dropNow) aimed = false;
    }
    if (tank.dropping) {
      const l = tank.update(dt);
      if ((packT -= dt) <= 0 || !tank.dropping) { packT += 0.07; carried += l; packet(s, fall, vx, vz, carried); carried = 0; } else carried += l;
    }
    for (const p of packets) if (p.on && (p.t -= dt) <= 0) { p.on = false; fire.splash(p.x, p.z, p.sig, p.l); if (view) view.steam(p); }
    if (sys.dropped && sys.dropped.landed == null && !tank.dropping && !packets.some(flying)) { sys.dropped.landed = true; sys.dropped.gone = Math.max(0, before - fire.strength); play('fire-hiss', run.mid, 1); }
    fanT -= dt;
    if (fire.fan(s.x, s.z, agl, s.gs, dt) && fanT <= 0) { fanT = 12; say($t('Rotor rüzgârı alevi körüklüyor: daha hızlı ya da yüksek geç'), 'warn'); }
  }
  let carried = 0, clock = 0, ovx = 0, ovz = 0;
  const flying = (p) => p.on;
  function packet(s, h, vx, vz, l) {
    let p = null; for (let i = 0; i < packets.length && !p; i++) if (!packets[i].on) p = packets[i];
    if (!p || l <= 0) return;
    landing(s.x, s.z, h, vx, vz, wind.x, wind.z, hit);
    p.on = true; p.t = Math.min(hit.t, 14); p.x = hit.x; p.z = hit.z; p.sig = hit.sig; p.l = l * hit.part;
    if (view) view.sheet(s, vx, vz, p.t);
  }
  function release(s, byHand, h) {
    const T = tank.open(s.gs); if (!T) return;
    before = fire.strength; packT = 0; carried = 0; best = 0; seen = 0; gap = 0; passes = 0;
    sys.dropped = { T, fall: fallTime(h), byHand, gone: 0, landed: null };
    play('tank-drop'); say(byHand ? $t('Su bırakıldı!') : $t('Mürettebat suyu bıraktı!'), 'go');
  }

  function sounds(dt, s, cur) {
    if (fire) {
      loop('fire-roar', clamp(fire.strength, 0, 1), run.mid);
      if ((flareT -= dt) <= 0) { flareT = 5 + 6 * Math.random(); if (fire.strength > 0.3) play('fire-flare', run.mid, clamp(fire.strength, 0.3, 1)); }
      loop('bucket-fill', sys.pumping > 0 ? 0.5 + 0.5 * tank.litres / TANK.litres : 0);
    }
    const wn = cur && cur.winch, st = wn ? wn.state : '';
    if (wn || (loops.hoist && loops.hoist.k)) loop('hoist', wn ? wn.moving : 0);
    if (st !== winchWas) { if (st === 'work' || st === 'in') play('hoist-stop'); if (st === 'up') play('hook-on'); winchWas = st; }
    if (M.scene && M.scene.kind === 'peak') loop('mountain-wind', s.y > 2800 ? clamp(wv / 12.9, 0.2, 1) : 0);
    if (M.scene && M.scene.kind === 'sea') { swell.x = s.x; swell.z = s.z; loop('sea', sys.overWater ? clamp(1.2 - s.agl / 70, 0, 1) : 0, swell); }
  }
  return sys;
}
