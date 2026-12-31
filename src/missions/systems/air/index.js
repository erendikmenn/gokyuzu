// Other aircraft in a mission and the pilots that fly them (interface: src/missions/systems/index.js; how one flies:
// craft.js; brains to give it: pilots.js; how they are drawn: fleet.js).
//
//   mission.fleet = [{ type: 'f16', paint: 'tr', n: 3 }, …]   everything this mission will ever show: its models, paints and
//                                                             programs are loaded and compiled in prepare()
//   air = env.sys.air
//   c = air.spawn({ id, type, paint, x, y, z, hdg, kt, brain })   an aircraft in flight (true airspeed, grid heading)
//   c.pos c.vel c.acc (Vector3) c.quat c.hdg c.pitch c.roll (deg) c.kt c.mach c.g c.burner 0..1 c.alive c.visible c.random()
//   c.brain = (c, dt, s) => { c.want = { x, y, z | hdg, alt | at, av, aa ; kt ; g … } }      (craft.js, once per step)
//   air.player      the player's aircraft in the same words (pos vel acc quat hdg pitch roll kt g T alive): a leader or a target
//   air.crafts      the ones there are (a hit one until it reaches the ground)
//   air.hit(c)      smoke, the pilot leaves it, it falls and is gone      air.remove(c)      just gone
//   air.wind        { x, z } m/s, the mission's steady wind: everybody's air moves with it
// reset() takes everything away and brings the mission's own cast; other systems spawn in their reset(), after this one's.
//
//   mission.air = { cast: [{ id, type, paint?, x, y, z, hdg, kt, crew: 'airliner' | 'unknown' | 'dark', deaf? }        crew.js
//                          { id, type, paint, wing: true, side?: 1 | -1, gap? }],     the player's wingman: beside him, or behind him
//                          on the runway when the mission starts there       of: '<id>', slot: { … }: beside another aircraft
//                   scene: (random, k) => ({ name, cast, steps }), dice?     instead: drawn anew for attempt k (steps.js, air-duty)
//                   refuel: true | id, home?: { x, z, y, name } }        the free flight's tanker (src/refuel/) may be called; home: where he goes
//                                                                   back to (without it: where he started)
//   air.radio(event, d) → true: it is said and written (src/missions/systems/sound/radio-lines.js), false: whoever tells it writes it
//   air.later(s, event, d, text, on)  the same in s seconds; on() false by then: nothing.  air.contact(at): what the control centre sees of it
//   What the player has to do with them: steps.js.
import { Vector3, Quaternion } from 'three';
import { loadCode } from '../../../core/load-code.js';
import { Craft } from './craft.js';
import { TYPES } from './types.js';
import { crew, irregular } from './crew.js';
import { objectives, objectiveMax } from './steps.js';
import { slotOf, takeoff, wing } from './pilots.js';
import { createGaze } from './gaze.js';
import { setContacts } from '../../../avionics/nav.js';
import { DEG, FT, KT, bearing, dirOf } from '../../util.js';
import { $t, LOCALE } from '../../../i18n/index.js';

export { TYPES, objectives, objectiveMax };

const STEP = 1 / 60;

/** The player's aircraft as the other pilots see it, from the flight's view: his acceleration is measured, not asked for. */
function createPlayer(flight, type) {
  const was = new Vector3(), a = new Vector3(), end = new Vector3();
  let seen = false;
  const p = {
    id: 'player', player: true, T: TYPES[type] || TYPES.f16, pos: new Vector3(), vel: new Vector3(), acc: new Vector3(), quat: new Quaternion(),
    hdg: 0, pitch: 0, roll: 0, kt: 0, mach: 0, g: 1, burner: 0, alive: true, visible: true, onGround: false,
    read(dt) {
      const f = flight();
      if (!f || !f.position) return;
      end.copy(f.position); p.vel.copy(f.velocity); p.quat.copy(f.quaternion);
      p.pos.copy(end);
      p.hdg = Number(f.heading) || 0; p.pitch = Number(f.pitch) || 0; p.roll = Number(f.roll) || 0; p.g = f.gForce ?? 1; p.mach = f.mach || 0;
      p.kt = (f.airspeed || 0) / KT; p.onGround = !!f.onGround; p.alive = !f.crashed;
      p.burner = f.engines && f.engines[0] && f.engines[0].afterburner || 0;
      if (!(dt > 0)) { if (!seen) was.copy(p.vel); return; }
      if (!seen) { was.copy(p.vel); p.acc.set(0, 0, 0); seen = true; }
      a.copy(p.vel).sub(was).multiplyScalar(1 / dt); was.copy(p.vel);
      if (a.lengthSq() < 160 * 160) p.acc.lerp(a, 1 - Math.exp(-dt / 0.15));   // (a jump is a reset, not a turn)
    },
    /** Where he was `back` seconds before the end of this frame. */
    at(back) { p.pos.copy(end).addScaledVector(p.vel, -back); },
    clear() { seen = false; p.acc.set(0, 0, 0); },
  };
  return p;
}

/** The sky without pictures: what the tests fly, and what create() draws. */
export function createAir({ groundAt = null, flight = () => null, playerType = 'f16', wind = null, fleet = null } = {}) {
  const crafts = [], player = createPlayer(flight, playerType);
  let made = 0;
  const air = {
    crafts, player, wind, t: 0, fleet,
    spawn(o) {
      const c = new Craft({ wind, id: `ucak-${++made}`, ...o });
      crafts.push(c);
      if (air.fleet) air.fleet.add(c);
      return c;
    },
    remove(c) {
      const i = crafts.indexOf(c);
      if (i >= 0) crafts.splice(i, 1);
      c.alive = false; c.visible = false;
      if (air.fleet) air.fleet.remove(c);
    },
    hit(c) {
      if (!c.alive) return;
      c.alive = false; c.hitT = c.t; c.random0 = c.random() < 0.5 ? -1 : 1;
      c.lights.nav = c.lights.strobe = c.lights.landing = false;
      if (air.fleet) air.fleet.hit(c);
    },
    find: (id) => crafts.find((c) => c.id === id) || null,
    clear() {
      while (crafts.length) air.remove(crafts[crafts.length - 1]);
      made = 0; air.t = 0; player.clear();
    },
    /** dt s of everybody's flying, in steps of at most 1/60 s; s: the runtime's sample, for the brains. */
    step(dt, s = null) {
      player.read(dt);
      if (!(dt > 0)) return;
      const n = Math.max(1, Math.min(12, Math.ceil(dt / STEP - 1e-3))), h = Math.min(dt, 0.4) / n;
      for (let k = 1; k <= n; k++) {
        player.at(h * (n - k));
        air.t += h;
        for (let i = 0; i < crafts.length; i++) { const c = crafts[i]; if (c.alive && c.brain) c.brain(c, h, s); }
        for (let i = 0; i < crafts.length; i++) crafts[i].step(h, groundAt);
      }
      for (let i = crafts.length - 1; i >= 0; i--) if (!crafts[i].visible) air.remove(crafts[i]);   // (fallen)
    },
  };
  return air;
}

/** The sounds of the alert force (src/missions/systems/sound/), each told only when it changes. */
function createTones(env) {
  const on = {};
  return {
    tone(id, k) { const q = Math.round(k * 20) / 20; if (on[id] === q || (on[id] === undefined && !q)) return; on[id] = q; env.sys.sound?.loop?.(id, q); },
    play(id, p) { env.sys.sound?.play?.(id, p); },
    quiet() { for (const id in on) if (on[id] && id !== 'alarm-siren') { on[id] = 0; env.sys.sound?.loop?.(id, 0); } },
  };
}

/** Do they touch? Our middle against its hull (as long as it is), its wings (as wide as they are, swept back) and its fin, each a little wider for our own size. */
export function touches(c, p, d) {
  if (d < 6) return true;
  const h = c.hdg * DEG, sx = Math.sin(h), cx = Math.cos(h), dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, front = dx * sx - dz * cx, along = Math.abs(front), side = Math.abs(dx * cx + dz * sx), up = p.pos.y - c.pos.y, big = c.T.span > 25;
  if (front < c.T.length * -0.32 && along < c.T.length / 2 + 6 && side < 4 && up > 0 && up < c.T.length * 0.22 + 2) return true;
  if (Math.abs(up) > (big ? 5.5 : 3)) return false;
  return (along < c.T.length / 2 + 6 && side < (big ? 7 : 6)) || (Math.abs(front + side * 0.25) < (big ? 9 : 6) && side < c.T.span / 2 + 4);
}

/** The aircraft a mission's text names, and what they mean to the player. Without pictures: the tests fly this. */
export function createAlert(air, { mission, env, say = null }) {
  const A = mission.air || {}, tones = createTones(env), contacts = [], home = new Vector3();
  let bell = -1, siren = false, lifted = false, tick = 0, wake = 0, runs = 0, told = false; const soon = [];
  const dice = A.dice || Math.random;      // (the daily watch brings its own: the same for everybody, attempt by attempt)
  Object.assign(air, tones, {
    scene: null, crash: false, random: () => dice(),
    /** The bell, then the siren of the base; it fades as the player leaves. */
    look() {},      // (the view turns to an aircraft beside us: gaze.js, only where there is a camera)
    blink() {},     // (our own navigation lights flash while the wings are rocked, t: s: only where there is a picture)
    alarm() {
      tones.play('alarm-bell'); bell = 0.3;
      air.later(1, 'alarm'); air.later(4.5, 'takeoff', null, '', () => air.player.onGround);      // (the tower clears whoever is still there)
    },
    home, heard: null,
    radio(event, d = null) { if (air.heard) air.heard(event, d); return !!env.sys.sound?.radio?.(event, d || undefined); },
    later(t, event, d = null, text = '', on = null) { soon.push({ t, event, d, text, on }); },
    /** Once a flight: where it is, how far and how high, as it is at that moment. at: { x, y, z } */
    contact(at, after = 1.5) { if (told) return; told = true; air.later(after, 'contact-look', at, 'contact'); },
    enter(st) {
      air.scene = A.scene ? A.scene(dice, runs++) : null; air.crash = told = false; soon.length = 0; bell = -1; siren = lifted = false; tick = wake = 0; tones.tone('alarm-siren', 0); tones.quiet();
      home.set(st.x, st.altitude ?? env.groundAt?.(st.x, st.z) ?? 0, st.z);
      if (A.home) home.set(A.home.x, A.home.y, A.home.z);
      contacts.length = 0;
      for (const o of [...(A.cast || []), ...((air.scene && air.scene.cast) || [])]) {
        const c = o.wing ? beside(o, st) : air.spawn({ ...o, brain: crew(o, air, { groundAt: env.groundAt, on: said }) });
        contacts.push({ craft: c, id: o.id, kind: o.wing ? 'fighter' : 'airliner', sym: '', x: 0, z: 0, alt: 0, hdg: 0, gs: 0, vs: 0, sees: false, track: false, at: -99 });
      }
      setContacts(contacts);                 // (nobody, on a false alarm: the displays stay empty)
    },
    watch(dt, s) {
      if (bell > 0 && (bell -= dt) <= 0) siren = true;
      if (siren) {
        const d = Math.hypot(s.x - home.x, s.z - home.z); if (!s.onGround && s.agl > 10) lifted = true;
        tones.tone('alarm-siren', lifted ? 0.5 * Math.max(0, 1 - d / 3000) : 1);
        if (lifted && d > 3000) siren = false;
      }
      const p = air.player; wake -= dt;
      for (let i = 0; i < soon.length; i++) {
        const w = soon[i]; if ((w.t -= dt) > 0) continue;
        soon.splice(i--, 1); if (w.on && !w.on()) continue;
        if (w.text !== 'contact') { if (!air.radio(w.event, w.d) && w.text && say) say(w.text, 'info'); continue; }
        const at = w.d, brg = (bearing(p.pos.x, p.pos.z, at.x, at.z) + 360) % 360, km = Math.hypot(at.x - p.pos.x, at.z - p.pos.z) / 1000, ft = at.y / FT;
        if (!air.radio(w.event, { brg, km, ft, liner: air.crafts.some((c) => c.pos === at && c.T.mass > 20000) }) && say) say($t`BHM: tanımsız uçak, ${String(Math.round(brg / 10) * 10 || 360).padStart(3, '0')}°, ${Math.round(km)} km, ${(Math.round(ft / 1000) * 1000).toLocaleString(LOCALE)} ft`, 'info');
      }
      for (const c of air.crafts) {
        if (!c.alive) continue;
        const d = c.pos.distanceTo(p.pos);
        if (!p.onGround && d < c.T.span + c.T.length && touches(c, p, d)) air.crash = true;
        if (d < 60 && wake <= 0 && c.T.mass > 20000 && p.pos.y < c.pos.y) { wake = 6; tones.play('wake'); }
      }
      if ((tick -= dt) > 0) return;
      tick = 0.1;
      for (const o of contacts) { const c = o.craft; o.x = c.pos.x; o.z = c.pos.z; o.alt = c.pos.y; o.hdg = c.hdg; o.gs = c.kt * KT; o.vs = c.vel.y; }
    },
  });
  function said(what, c, x) {
    if (what === 'answer') tones.play('answer', c.pos);
    if (what === 'turn' && say) say($t`Uçak ${x < 0 ? $t('sola') : $t('sağa')} dönüyor: onunla dön`, 'info');
  }
  /** The wingman: on the runway behind him, or already up. */
  function beside(o, st) {
    const side = o.side || 1, h = st.heading, fx = Math.sin(h), fz = -Math.cos(h), p = air.player;
    const lead = o.of ? air.find(o.of) : p, place = wing(lead, o.slot || slotOf('route', side > 0 ? 1 : 0, p, TYPES[o.type], o.gap ?? 40), { delay: 0.7, close: 95 });      // (he hurries: nobody likes to wait for him)
    if (st.altitude != null) return air.spawn({ ...o, x: o.x ?? st.x - fx * 60 - fz * side * 70, z: o.z ?? st.z - fz * 60 + fx * side * 70, y: o.y ?? st.altitude, hdg: o.hdg ?? h / DEG, kt: o.kt ?? st.speed / KT, brain: place });
    const x = st.x - fx * 27 - fz * side * 14, z = st.z - fz * 27 + fx * side * 14, hdg = h / DEG;
    const off = takeoff((c) => { if (p.onGround || !lifted && p.pos.y - home.y < 8) return false; tones.play('wing-takeoff', c.pos); air.later(2, 'wing-up'); return true; }, place, { hdg });
    const brain = (c, dt, s) => { off(c, dt, s); brain.gap = off.up ? place.gap : c.pos.distanceTo(p.pos); };
    brain.gap = 1e9;
    return air.spawn({ ...o, x, z, hdg, ground: env.groundAt?.(x, z) ?? home.y, brain });
  }
  return air;
}

export function create(o) {
  const w = o.mission.weather, { dx, dz } = dirOf(w && w.windKt ? w.windFromDeg : 0), k = w && w.windKt ? -w.windKt * KT : 0;
  const air = createAir({ groundAt: o.env.groundAt, flight: o.flight, playerType: o.mission.aircraft, wind: k ? { x: dx * k, z: dz * k } : null });
  air.flight = o.flight;
  const own = !!o.mission.air; if (own) createAlert(air, o);
  const rig = o.state && o.state.cameraRig, gaze = own && rig && rig.glance ? createGaze(rig, o.camera, o.quality?.deviceClass === 'phone' ? 0.38 : undefined) : null;
  if (gaze) air.look = gaze.on;
  // by hand, at irregular intervals, as the rules of interception ask (ICAO Annex 2, appendix 1, table 2.1): each frame a step asks for it
  let dark = false; const nav = (off) => { const r = o.state && o.state.rig; if (r && r.darkNav) r.darkNav(off); };
  air.blink = (t) => { dark = irregular(t); };
  const list = o.mission.fleet || [], height = () => (globalThis.innerHeight || 1080) * Math.min(globalThis.devicePixelRatio || 1, (o.quality && o.quality.pixelRatio) || 2);
  air.prepare = async () => {
    const jobs = [];
    if (list.length && o.loader && o.scene) jobs.push((async () => {
      const { createFleet } = await loadCode(() => import('./fleet.js'));
      air.fleet = await createFleet({ scene: o.scene, loader: o.loader, quality: o.quality, night: !!o.mission.night, smoke: (o.mission.systems || []).includes('combat'), bare: !!(o.mission.tribute || o.mission.memory), groundAt: o.env.groundAt }, list);
      for (const c of air.crafts) air.fleet.add(c);
      if (o.compile) await o.compile(air.fleet.root);
    })());
    if (own && o.mission.air.refuel && o.loader && o.scene) jobs.push(loadCode(() => import('./tanker.js')).then(async (m) => { air.tanker = await m.createTanker(o); }));
    await Promise.all(jobs);
  };
  air.reset = (st) => { air.clear(); nav(dark = false); if (gaze) gaze.clear(); if (air.fleet) air.fleet.clear(); if (air.tanker) air.tanker.reset(); if (own) air.enter(st || o.plan.start); };
  air.update = (dt, s, phase) => {
    air.step(dt, s);
    if (own && dt > 0 && phase !== 'ending') { air.watch(dt, s); if (air.tanker) air.tanker.watch(dt, air); }
    if (gaze && dt > 0) gaze.update(dt, air.player);
    if (own && dt > 0) { nav(dark); dark = false; }
    if (air.fleet) air.fleet.update(dt, air.crafts, o.camera, air.player.pos, height());
  };
  if (own) air.finish = () => { air.tone('alarm-siren', 0); air.quiet(); nav(dark = false); if (gaze) gaze.clear(); };
  return air;
}
