// Air refuelling in free flight: GÖK-01, a KC-135R, flies its own flight (tanker-flight.js); the player joins it, first
// with the virtual pilot (assist-pilot.js), by himself whenever he touches stick or lever. main.js calls, in this order:
//
//   inp = refuel.control(inp, dt)     before the simulation step: the virtual pilot's inputs, or the player's own
//   refuel.fly(dt)                    after it: tankers, boom, contact, fuel, collisions, all on the view's exact clock
//   refuel.film(dt)                   after the camera rig: true while the film's camera is used
//   refuel.update()                   with the instruments: panel, marker, cues
import { Vector3 } from 'three';
import { createTankerFlight } from './tanker-flight.js';
import { placeTanker } from './track.js';
import { REFUEL_IAS } from './kc135-spec.js';
import { createApproach, createFrame } from './station.js';
import { NOMINAL, createBoom } from './boom.js';
import { createHull } from './hull.js';
import { createAssistPilot } from './assist-pilot.js';
import { createFormation } from './formation.js';
import { createTransfer } from './transfer.js';
import { createPanel, formatDistance } from './panel.js';
import { createCinema } from './cinema.js';
import { createSpray } from './spray.js';
import { loadTanker } from './kc135-rig.js';
import { receiverFor } from './receivers.js';
import { setColliderOff } from '../world-sf/colliders.js';
import { trackEvent } from '../core/telemetry.js';
import { storedSettings } from '../core/settings.js';
import { $t, LOCALE } from '../i18n/index.js';

const KT = 0.514444, KG = new Intl.NumberFormat(LOCALE);
const KEYS = { call: 'F2', pilot: 'F3', film: 'F4' };
const TAKE = { stick: 0.32, lever: 0.035 };  // how far a hand has to move a control to take over from the virtual pilot
const FLOOD = new Vector3(0, 0, 25);          // where the light of the fin's floodlight comes from (rig frame)
const EDGE = {
  low: $t('Alçakta kaldın'), high: $t('Fazla yükseldin'), left: $t('Sola kaydın'), right: $t('Sağa kaydın'), far: $t('Geride kaldın'), close: $t('Fazla yaklaştın'),
  speed: $t('Kapanma hızı yüksek'), touch: $t('Bomaya dokundun'),
};
const HOME = { leaving: $t('Rotada', 'tanker'), return: $t('Üsse dönüyor'), approach: $t('İnişte'), landing: $t('Pistte'), taxi: $t('Taksi'), parked: $t('Park etti'), track: $t('Rotada', 'tanker') };
const INBOUND = new Set(['approach', 'landing', 'taxi']);
const YOURS = $t('Kumanda sende · 310 kt koru, işaretleri izle');
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const tens = (share) => clamp(Math.floor(share * 10 + 1e-6) * 10, 0, 100);      // statistics: 0 · 10 … 100 %, rounded down
export const nearBucket = (m) => (m < 5 ? '0-5' : m < 20 ? '5-20' : m < 100 ? '20-100' : m < 500 ? '100-500' : m < 2000 ? '500-2000' : '2000+');
export const ktBucket = (kt) => (kt < 10 ? '0-10' : kt < 30 ? '10-30' : kt < 60 ? '30-60' : '60+');
export const kmBucket = (m) => (m < 2000 ? '0-2' : m < 5000 ? '2-5' : m < 10000 ? '5-10' : m < 20000 ? '10-20' : '20+');

function mark(ctx, X, Y, w, h, p, heading, name, live) {
  const x = X(p.x,p.z), y = Y(p.z,p.x);
  if (X.heading) heading = X.heading(heading);
  if (!Number.isFinite(x + y) || (w && (x < 0 || x > w || y < 0 || y > h))) return;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(heading);
  ctx.fillStyle = live ? '#6fe7ff' : '#b7c8d3'; ctx.strokeStyle = '#062231'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (const [a, b] of [[0, -11], [2, -4], [11, 2], [11, 4], [2, 2], [1.6, 7], [5, 10], [-5, 10], [-1.6, 7], [-2, 2], [-11, 4], [-11, 2], [-2, -4]]) ctx.lineTo(a, b);
  ctx.closePath(); ctx.stroke(); ctx.fill();
  if (w) {
    ctx.rotate(-heading);
    ctx.font = 'bold 12px system-ui';
    const right = x < w - 150;
    ctx.textAlign = right ? 'left' : 'right'; ctx.lineWidth = 3;
    ctx.strokeText(name, right ? 15 : -15, 4); ctx.fillText(name, right ? 15 : -15, 4);
  }
  ctx.restore();
}

export function createRefuel({ state, scene, loader, hud, camera, input, navMap, track = trackEvent, refused = () => {} }) {
  const host = state.renderer?.isWebGLRenderer ? { renderer: state.renderer, scene, camera } : null;      // (who draws: first use is prepared for it)
  const receiver = receiverFor(state.def.id, host), box = state.world.bounds || state.world.region.local;
  const panel = createPanel(hud, { call: toggle, pilot: swap, film }, KEYS), cinema = createCinema(hud, film, KEYS.film);
  let fleet = [], trip = null, flight = state.view, resets = flight.resets, loading = 0, generation = 0, last = flight.simTime;
  let filming = false, wire = null, spray = null, scolded = 0, owed = false;
  const port = receiver && new Vector3(...receiver.port), at = new Vector3(), v = new Vector3(), away = new Vector3(), mid = new Vector3();
  const out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, airbrake: false };
  const goal = { position: new Vector3(), velocity: new Vector3(), acceleration: null, close: 0, brake: 0, tight: false };

  const say = (text, ms = 2800) => hud.showFlightStatus(text, ms);
  const blocked = () => state.mission || state.duel || state.paused || state.helpVisible || state.warming || state.halted || state.leaving || navMap.isOpen || state.simHost.resetting;
  /** One he chose himself. The others start by themselves (the climb at every take-off, the landing series after a good landing):
   *  they do not stand in the way, a refuelling only ends their clocks (missions/ff-runtime.js). */
  const challenge = () => state.ffc?.tracked || state.ffc?.entries?.some((e) => e.status === 'run' && e.def?.kind === 'emergency');
  const airborne = () => !flight.onGround && !flight.crashed && flight.agl > 80;

  // ------------------------------------------------------------------------------------------------ the tankers
  const overlay = (ctx, X, Y, w, h) => {
    for (const u of fleet) mark(ctx, X, Y, w, h, u.flight.position, u.flight.heading, trip?.unit === u ? 'GÖK-01' : `GÖK-01 · ${HOME[u.flight.phase]}`, trip?.unit === u);
  };
  function charted() { navMap.setRefuelOverlay(fleet.length ? overlay : null); hud.invalidateMinimap(); }
  function remove(u) { fleet = fleet.filter((x) => x !== u); u.rig.dispose(); charted(); }

  /** Ahead of the player on his own heading, a little above him, on a straight leg of the map. */
  function position() {
    const p = flight.position, w = flight.velocity, speed = Math.hypot(w.x, w.z), track = speed > 30 ? Math.atan2(w.x, -w.z) : flight.heading * Math.PI / 180;
    const s = placeTanker({ x: p.x, z: p.z, track, lead: clamp(5200 + (speed - 190) * 14, 5000, 10000) }, box);      // (5 to 10 km: it was up here already)
    let top = 0;
    for (let d = 0; d < 30000; d += 1000) { const g = state.world.getGroundHeight(s.x + Math.sin(s.heading) * d, s.z - Math.cos(s.heading) * d); if (g > top) top = g; }
    s.altitude = clamp(Math.max(p.y + 150, top + 1500, 3000), 0, 8500);
    return s;
  }
  function launch(rig) {
    const f = createTankerFlight({ world: state.world, runways: state.world.runways, box, start: position() });
    f.step(1 / 60);                             // (the first step only sets its interpolation going)
    rig.setBoom({ pitch: NOMINAL.pitch, yaw: 0, extend: 0, stowed: 0 }); rig.root.updateMatrixWorld(true);
    const pivot = rig.root.worldToLocal(rig.anchors.boomPivot.getWorldPosition(new Vector3())), reach = pivot.distanceTo(rig.root.worldToLocal(rig.anchors.boomTip.getWorldPosition(new Vector3())));
    const u = { flight: f, rig, frame: createFrame(), boom: createBoom({ pivot, reach }), hull: createHull(rig.hull, state.def.spec), roll: 0, lights: '', near: Infinity };
    u.frame.update(f, 0);
    rig.setLights(true);
    pose(u, 0);
    scene.add(rig.root);
    fleet.push(u); charted();
    return u;
  }
  /** The drawn tanker follows the flown one. */
  function pose(u, dt) {
    const f = u.flight, m = f.model, r = u.rig, s = m.getVisualState(), b = u.boom;
    r.root.position.copy(u.frame.position); r.root.quaternion.copy(u.frame.quaternion);
    const seen = camera.position.distanceTo(u.frame.position);
    r.setLod(seen);
    f.setDetailed(seen < 3000);
    r.setBoom({ pitch: b.pitch, yaw: b.yaw, extend: b.extend, stowed: b.stowed });
    if (seen > 6000) return;
    r.setGear(s.gear); r.setFlaps(s.flaps); r.setSpoilers(s.spoilers);
    r.setSurfaces(s); r.setFans(28 * f.fan);
    if (f.model.onGround) u.roll = (u.roll + s.wheelSpeed * dt / 0.62) % (Math.PI * 2);
    r.setWheels(u.roll, s.steer);
    const link = b.stage === 'contact', live = b.stowed < 0.5, a = b.aim;
    const L = !live ? null : b.stage === 'clear' ? { vertical: 0, fore: 0, state: 'disconnect' }
      : { vertical: clamp((a.pitch - NOMINAL.pitch) / 0.17, -1, 1), fore: clamp((a.extend - NOMINAL.extend) / (link ? 1.9 : 14), -1, 1), state: link ? 'contact' : 'ready' };
    const key = L ? `${L.state}${Math.round(L.vertical * 6)}${Math.round(L.fore * 6)}` : '';
    if (key !== u.lights) { u.lights = key; r.setDirectorLights(L || { vertical: 0, fore: 0, state: 'off' }); }
  }

  // ------------------------------------------------------------------------------------------------ asking for it
  /** Statistics: he asked and could not have it (refusals.js). */
  const refuse = (why) => { if (!flight.crashed) refused(why); };
  const grounded = () => (flight.onGround ? 'ground' : 'low');
  function toggle() {
    if (blocked() || !state.readyAt) return;
    if (loading) { loading = 0; generation++; return say($t('İkmal iptal edildi'), 1200); }
    if (trip) return trip.full ? finish(null, 'full') : finish($t('İkmal bitti · GÖK-01 rotasında devam ediyor'), 'quit');
    if (!receiver) { refuse('ac'); return say($t`${state.def.shortName || state.def.name || $t('Bu uçak')} bomdan yakıt alamaz · Alıcı yuvası yok`, 3600); }
    if (!airborne()) { refuse(grounded()); return say($t('Havada ikmal için önce yüksel')); }
    if (challenge()) { refuse('mission'); return say($t('İkmal için önce takip ettiğin görevi bitir veya bırak')); }
    // one that is still flying nearby takes the call; else a new one, and the old one goes on to its stand
    const old = fleet.find((u) => u.flight.position.distanceTo(flight.position) < 20000 && u.flight.recall());
    if (old) return begin(old);
    const id = ++generation;
    loading = id;
    loadTanker(loader, { night: !!state.night, host }).then((rig) => {
      if (loading !== id || flight !== state.view || flight.resets !== resets) return rig.dispose();
      loading = 0;
      if (!airborne() || challenge()) { refuse(airborne() ? 'mission' : grounded()); rig.dispose(); return say($t('İkmal için serbest uçuşta yüksel')); }
      while (fleet.length > 1) remove(fleet.reduce((a, b) => (a.near > b.near ? a : b)));
      begin(launch(rig));
    }).catch((e) => {
      if (loading !== id) return;
      loading = 0;
      console.warn('[refuel]', e);
      refuse('load');
      say($t('Tanker yüklenemedi. Bağlantıyı kontrol edip tekrar dene.'));
    });
  }
  /** A call from before this was loaded. Who has paused since, or looks at the map, gets his answer when he is back. */
  function answer() { if (blocked()) owed = true; else toggle(); }
  function begin(unit) {
    const mine = () => trip?.unit === unit && flight === state.view && flight.resets === resets;
    trip = {
      unit, way: createApproach(unit.boom.contact), pilot: createAssistPilot(state.def.spec), place: createFormation(unit.boom.contact),
      assisted: false, layer: false, hand: null, push: 0, air: false,
      full: false, time: 0, lost: 0, contacts: 0, touched: false, near: Infinity, took: -1, why: '', hit: '', hitKt: 0,      // (from near on: statistics)
      note: '', noteT: 0, turn: null, range: flight.position.distanceTo(unit.frame.position), door: 0, port: new Vector3(), speed: new Vector3(),
      transfer: createTransfer({ state, flight, current: mine, failed() { if (mine()) { unit.boom.disconnect('fault'); note($t('Yakıt akışı durdu')); } } }),
    };
    unit.frame.local(at.copy(port).applyQuaternion(flight.quaternion).add(flight.position), trip.port);
    unit.boom.lower(true); unit.boom.allow(true);
    unit.hull.reset();
    goal.acceleration = unit.frame.acceleration;
    if (!spray) { spray = createSpray(!!state.night); spray.tip = new Vector3(); unit.rig.warm?.(spray.object); }
    track('refuel', { st: 'start', ac: state.def.id, dk: kmBucket(trip.range), fu: state.fuelUnlimited ? 'u' : 'r', fl: state.fuelUnlimited ? undefined : tens((flight.fuel || 0) / trip.transfer.capacity) });
    engage();
    charted();
    say($t`GÖK-01 ${formatDistance(trip.range)} ileride · 310 kt · Otomatik yaklaşma${state.fuelUnlimited ? $t(' · Prova') : ''}`, 4600);
  }
  /** Statistics: how a refuelling ended (CONTRACTS-SF.md §11). */
  function tell(why) {
    const t = trip;
    track('refuel', { st: 'end', ac: state.def.id, why, as: t.touched ? 0 : 1, sec: Math.round(t.time), cn: t.contacts, lo: t.lost, tk: state.fuelUnlimited ? undefined : tens(t.transfer.delivered / t.transfer.capacity),
      nr: nearBucket(t.near), hr: t.took >= 0 ? nearBucket(t.took) : undefined, lr: t.why || undefined, hit: why === 'crash' && t.hit || undefined, vr: why === 'crash' && t.hit ? ktBucket(t.hitKt) : undefined });
  }
  /** The refuelling is over; the tanker flies on. */
  function finish(text, why) {
    if (!trip) return;
    const t = trip;
    tell(why);
    handBack();
    receiver.openDoor(state.rig?.object, 0);
    t.unit.boom.disconnect('done'); t.unit.boom.lower(false);
    t.unit.home = 75;                          // seconds it keeps its track with somebody behind it
    trip = null; state.audio?.refuel?.(false);
    charted();
    if (text) say(text, 3600);
  }
  function note(text, s = 3) { if (trip) { trip.note = text; trip.noteT = s; } }

  // ------------------------------------------------------------------------------------------------ who flies
  /** The virtual pilot takes the controls from where they stand (the way in, or beside the tanker for the player). */
  function grab() {
    const t = trip;
    if (flight.autopilot?.on) flight.command('autopilot');
    t.layer = !!flight.assist?.on;
    if (t.layer) flight.setAssist(false);      // the assisted-flight layer reads the stick its own way
    // the lever where the engines are: an autopilot or the landing aid that worked them left the player's own elsewhere
    out.throttle = clamp(flight.throttle ?? input.state.throttle, 0, 1);
    input.setThrottle(out.throttle);
    t.settle = 1.5;
    t.pilot.engage(out.throttle);
  }
  function letGo() {
    const t = trip;
    if (t.air) { t.air = false; flight.command('speedbrakeRelease'); }
    if (t.layer && storedSettings().assist) flight.setAssist(true);      // (not if he switched it off meanwhile)
    input.setThrottle(out.throttle);
  }
  function engage() {
    const t = trip;
    if (!t || t.assisted) return;
    if (t.place.on) { t.place.release(); letGo(); }
    t.assisted = true; t.hand = null;
    grab();
    if (flight.gearHandleDown) flight.command('gear');
    for (let i = flight.flapsIndex || 0; i > 0; i--) flight.command('flapsUp');
    if (t.way.stage === 'back' && !t.full) t.way.restart();
  }
  function handBack() {
    if (trip.assisted) { if (!trip.touched) trip.took = trip.range; trip.touched = true; filming = false; }      // (whoever flies sees his instruments)
    if (trip.assisted || trip.place.on) letGo();
    trip.assisted = false; trip.place.release();
  }
  /** The button and its key: the other one flies. */
  function swap() {
    if (!trip || blocked()) return;
    if (trip.assisted) { handBack(); say(YOURS, 3400); }
    else { engage(); say($t('Otomatik ikmal uçuyor'), 1800); }
  }
  /** A deliberate movement of the stick, the pedals or the lever. */
  function touched(inp, dt) {
    const t = trip, h = t.hand ||= { pitch: inp.pitch, roll: inp.roll, yaw: inp.yaw };
    let moved = false;
    for (const k of ['pitch', 'roll', 'yaw']) {
      if (Math.abs(inp[k] - h[k]) > TAKE.stick) moved = true;
      if (Math.abs(inp[k]) < Math.abs(h[k]) || inp[k] * h[k] < 0) h[k] = inp[k];      // letting go is not taking over
    }
    // input.state.throttle holds what the virtual pilot set last, plus what a hand moved it since: one frame's worth of a
    // held key, so the movements of the last half second count together
    t.push = t.settle > 0 ? 0 : t.push * Math.exp(-dt / 0.5) + inp.throttle - out.throttle;
    return moved || Math.abs(t.push) > TAKE.lever;
  }
  function control(inp, dt) {
    const t = trip;
    if (!t || !(dt > 0) || flight.crashed) return inp;
    const f = t.unit.frame;
    // the autopilot switched on meanwhile (O, "Rotayı uç" on the map): it has the controls, not both at once; F3 gives them back
    if (t.settle > 0) t.settle -= dt;
    else if ((t.assisted || t.place.on) && flight.autopilot?.on) { handBack(); say($t('Kumanda sende · Otopilot açık'), 3400); return inp; }
    if (t.assisted) {
      if (touched(inp, dt)) { handBack(); say(YOURS, 3400); return inp; }
      const w = t.way;
      f.world(w.point, goal.position); f.pointVelocity(w.point, goal.velocity);
      goal.close = w.close; goal.brake = w.brake; goal.tight = w.tight;
    } else {
      // with "Destekli uçuş" on, stick and lever move the place in the formation once he is alongside
      if (!t.place.on) {
        if (!flight.assist?.on || flight.autopilot?.on || !t.time || !t.place.ready(t.port, t.speed)) return inp;
        grab(); t.place.take(t.port, t.speed);
        if (!t.told) { t.told = true; say($t('Çubukla kay, gazla yaklaş'), 4200); }
        return inp;
      }
      if (!t.place.step(dt, inp, inp.throttle - out.throttle, t.port, f, goal)) { letGo(); return inp; }
    }
    if (flight.assist?.on) { flight.setAssist(false); t.layer = true; }      // switched on meanwhile: it starts when he flies himself
    // where the receptacle was when the tanker was last moved: a worker's view may be a frame further by now
    t.pilot.step(dt, flight, f.world(t.port, at), goal, out);
    if (out.airbrake !== t.air) { t.air = out.airbrake; flight.command(t.air ? 'speedbrakeHold' : 'speedbrakeRelease'); }
    return out;
  }

  // ------------------------------------------------------------------------------------------------ every frame
  /** Fatal contact: the world's own obstacle test ends the flight, in whichever host it runs (sim/world-query.js). */
  function crash() {
    if (wire || flight.crashed) return;
    const store = state.world.layers?.find((l) => l.query?.kind === 'colliders')?.colliders, p = flight.position;
    if (!store) return;
    store.addCircle(p.x, p.z, 60, p.y - 60, p.y + 60, 'ikmal uçağı');
    wire = { item: store.items[store.items.length - 1], left: 1.5 };
  }
  function unwire() { if (wire) { setColliderOff(wire.item, true); wire = null; } }

  function fly() {
    if (state.view !== flight || flight.resets !== resets) { reset(); return; }
    const now = flight.simTime, dt = state.paused || state.warming ? 0 : clamp(now - last, 0, 0.5);
    last = now;
    if (!fleet.length) return;
    if (wire && (flight.crashed || (wire.left -= dt) < 0)) unwire();
    if (trip && (flight.crashed || flight.onGround || state.mission || state.duel)) finish(null, flight.crashed ? 'crash' : flight.onGround ? 'ground' : 'other');
    else if (trip && challenge()) finish($t`Görev takibi başladı · İkmal bitti${trip.assisted ? $t(' · Kumanda sende') : ''}`, 'other');
    for (const u of fleet) {
      u.flight.step(dt); u.frame.update(u.flight, dt);
      u.near = u.frame.position.distanceTo(flight.position);
      if (trip?.unit === u) serve(dt); else {
        u.boom.step(dt, null, v.set(0, 0, 0));
        if (u.home > 0 && dt && ((u.home -= dt) <= 0 || u.near > 1500)) { u.home = 0; u.flight.release(); }
      }
      if (dt && !flight.crashed) {
        const hit = u.hull.test(u.frame, flight, u.boom, dt);
        if (hit === 'hull' || hit === 'boom-hard') { if (trip?.unit === u && !trip.hit) { trip.hit = hit === 'hull' ? 'hull' : 'boom'; trip.hitKt = trip.speed.length() / KT; } crash(); }
        else if (hit === 'boom') { if (!u.boom.disconnect('touch')) u.boom.shove(); else if (trip?.unit === u) { trip.lost++; trip.why = 'touch'; } if (scolded <= 0) { scolded = 4; say($t('Bomaya dokundun · Biraz geri çekil'), 2600); } }
      }
      pose(u, dt);
    }
    if (fleet.length > 1) {                      // the stand is free for the one that comes in to land
      const left = fleet.find((u) => u.flight.phase === 'parked' && fleet.some((o) => INBOUND.has(o.flight.phase) && o.flight.base.icao === u.flight.base.icao));
      if (left) remove(left);
    }
    scolded -= dt;
    if (spray) spray.update(trip ? trip.unit.boom.spray : 0, trip ? spray.tip : at);
  }

  /** Boom, contact, fuel and the way in, for the tanker the player called. */
  function serve(dt) {
    const t = trip, u = t.unit, b = u.boom, w = t.way, p = t.port, s = t.speed;
    at.copy(port).applyQuaternion(flight.quaternion).add(flight.position);
    u.frame.local(at, p); u.frame.relative(p, flight.velocity, s);
    t.range = at.distanceTo(u.frame.world(b.contact, mid)); t.near = Math.min(t.near, t.range); t.time += dt; t.noteT -= dt;
    w.update(dt, p, s, b);
    const before = b.stage;
    b.easy = !t.assisted;
    b.allow(!t.full);
    b.step(dt, p, s);
    if (b.stage === 'contact' && before !== 'contact') {
      if (!t.contacts++) track('refuel', { st: 'contact', ac: state.def.id, as: t.assisted ? 1 : 0, sec: Math.round(t.time) });
      t.transfer.start(); t.note = '';
      u.rig.root.add(spray.object);
    }
    t.transfer.advance(dt, b.stage === 'contact');
    state.audio?.refuel?.(b.stage === 'contact', !t.full);          // latch, fuel in the pipe, release
    if (b.stage === 'contact') {
      spray?.tip.copy(b.tip);
      if (t.transfer.full) {
        t.full = true; b.disconnect('full'); w.leave();
        const kg = t.transfer.delivered;
        say(state.fuelUnlimited ? $t('İkmal provası tamam') : $t`Depo doldu${kg ? ` · +${KG.format(kg)} kg` : ''}`, 3200);
      }
    }
    if (before === 'contact' && b.stage === 'clear' && EDGE[b.reason]) { t.lost++; t.why = b.reason; note($t`${EDGE[b.reason]} · Bom ayrıldı`, 4); }
    // the receptacle's door opens on the last few hundred metres
    const door = clamp(t.door + (t.range < 400 && !(t.full && t.range > 25) ? dt : -dt) / 1.6, 0, 1);
    if (door !== t.door) receiver.openDoor(state.rig?.object, t.door = door);
    // a turn is announced to whoever is close enough to have to follow it
    const turn = u.flight.turn;
    if (turn && turn !== t.turn && t.range < 4000) say($t`GÖK-01 ${Math.max(1, Math.round(turn.in))} sn sonra ${turn.angle > 0 ? $t('sağa') : $t('sola')} dönüyor · 25° yatış`, 3600);
    t.turn = turn;
    if (t.full && (w.done || t.range > 90)) return finish(t.assisted ? $t('İkmal tamam · Kumanda sende') : $t('İkmal tamam · GÖK-01 rotasında'), 'full');
    if (!t.assisted && t.range > 25000) finish($t('GÖK-01\'den uzaklaştın · Tekrar isteyebilirsin'), 'far');
  }

  // ------------------------------------------------------------------------------------------------ the film
  const company = () => trip?.unit || fleet.find((u) => u.near < 5000) || null;
  /** On a touch screen the film hides stick and lever: there it runs only while nobody needs them. */
  const needed = () => !trip?.assisted && !flight.autopilot?.on && document.documentElement.classList.contains('gk-touch') === true;
  function film() {
    if (filming) { filming = false; return; }
    if (blocked() || !company() || flight.crashed) return;
    if (needed()) return say($t('Sinematik için uçağı otomatiğe ver'), 2600);
    filming = true;
  }
  const shot = { stage: '', dt: 0, camera, frame: null, rig: null, boom: null, tip: at, port: away, port0: port, view: null, near: false, sun: null, ground: (x, z) => state.world.getGroundHeight(x, z) };
  function filmFrame(dt) {
    const u = filming ? company() : null;
    if (filming && (!u || flight.crashed || needed())) filming = false;
    const on = filming && !blocked();
    cinema.show(on);
    if (fleet.length) for (const x of fleet) x.rig.setOperatorView(false);
    if (!on) return false;
    const t = trip;
    shot.stage = !t ? 'home' : t.full ? 'leave' : u.boom.stage === 'contact' ? 'link' : t.range < 260 ? 'near' : 'join';
    shot.dt = dt; shot.frame = u.frame; shot.rig = u.rig; shot.boom = u.boom; shot.view = flight; shot.near = !!t && t.range < 200;
    shot.sun = state.night ? null : state.world.sunDirection;
    u.frame.world(u.boom.tip, at);
    if (t) away.copy(port).applyQuaternion(flight.quaternion).add(flight.position); else away.copy(u.frame.position);
    u.rig.root.updateMatrixWorld(true);
    cinema.frame(shot, caption(u));
    u.rig.setOperatorView(cinema.shot === 'operator');
    return true;
  }
  function caption(u) {
    const kt = `${Math.round(u.flight.ias / KT)} kt`, t = trip;
    if (!t) return `${HOME[u.flight.phase]} · ${kt}`;
    if (u.boom.stage === 'contact') return $t`Temas · %${Math.floor(t.transfer.level * 100)} · ${kt}`;
    return t.full ? $t`Ayrılma · ${kt}` : `${formatDistance(t.range)} · ${kt}`;
  }

  // ------------------------------------------------------------------------------------------------ night
  // The tanker's tail floodlight on the boom and the receiver. It is the cockpit's own fill light, which is dark in every
  // outside view, moved there: the number of lights (and with it every shader) stays as it is.
  const lamp = { light: null, position: new Vector3(), distance: 0, color: 0 };
  function flood() {
    const L = state.cockpitFill, u = company(), k = state.night && L && u && u.boom.stowed < 1 && u.near < 160 && (cinema.shot || state.cameraRig?.view === 'exterior') ? 1 - u.boom.stowed : 0;
    if (k <= 0) {
      if (lamp.light) { lamp.light.position.copy(lamp.position); lamp.light.distance = lamp.distance; lamp.light.color.setHex(lamp.color); lamp.light = null; }
      return;
    }
    if (lamp.light !== L) { lamp.light = L; lamp.position.copy(L.position); lamp.distance = L.distance; lamp.color = L.color.getHex(); L.color.setHex(0xfff4e2); }
    L.parent.worldToLocal(L.position.copy(u.frame.world(FLOOD, mid)));
    L.distance = 60; L.intensity = 330 * k;
  }

  // ------------------------------------------------------------------------------------------------ the instruments
  const guide = { up: 0, right: 0, forward: 0, kt: 0, hold: 310, closing: 0, near: false }, pin = { at: new Vector3(), text: '' };
  function update() {
    if (state.view !== flight) return;
    if (owed && !blocked()) { owed = false; toggle(); }
    flood();
    const visible = receiver && !blocked() && !state.ffc?.panel?.isOpen && hud.mode !== 'off' && !cinema.shot && (!!trip || !!loading || airborne());
    panel.update(visible ? card() : null, !!visible, camera, state.fuelUnlimited);
  }
  function card() {
    if (loading) return { title: 'GÖK-01', text: $t('Çağrı iletiliyor…'), short: [$t('İPTAL'), '···'], pilot: '', film: false };
    const t = trip;
    if (!t) return null;
    const u = t.unit, b = u.boom, w = t.way, link = b.stage === 'contact', pct = $t`%${Math.floor(t.transfer.level * 100)}`, kg = t.transfer.delivered;
    const far = formatDistance(t.range);
    const text = link ? $t`Yakıt akıyor · ${pct}${kg ? ` · +${KG.format(kg)} kg` : ''}`
      : t.full ? (t.assisted ? $t('Depo dolu · Geri çekiliyor') : $t('Depo dolu · Yavaşça geri çekil'))
        : t.noteT > 0 && t.note ? t.note
          : !t.assisted ? (t.range > 600 ? $t('Arkasına geç · 310 kt koru') : w.stage === 'contact' || t.range < 14 ? $t('Yavaşça öne · Boma sen dokunma') : $t('Bom arkasında ön temas noktası'))
            : w.stage === 'join' ? $t('Otomatik yaklaşma') : w.stage === 'pre' ? $t('Ön temas noktasına') : b.stage === 'track' ? $t('Bom yaklaşıyor') : $t('Bom hazırlanıyor');
    let cue = null, mark = null;
    if (!t.assisted) {
      const p = t.full ? w.point : t.range < 45 ? b.contact : w.point, close = t.range < 45;
      const me = t.place.on ? t.place.place : t.port;
      guide.up = p.y - me.y; guide.right = p.x - me.x; guide.forward = me.z - p.z;
      guide.kt = flight.ias / KT; guide.hold = Math.round(REFUEL_IAS / KT); guide.closing = -t.speed.z; guide.near = close;
      cue = t.range < 6000 ? guide : null;
      u.frame.world(t.range > 900 ? mid.set(0, 0, 0) : p, pin.at);
      pin.text = t.range > 900 ? `GÖK-01 · ${far}` : t.full ? $t('Geri çekil') : close ? $t('Temas noktası') : $t('Ön temas');
      mark = link ? null : pin;
    } else if (t.range > 250) { pin.at.copy(u.frame.position); pin.text = `GÖK-01 · ${far}`; mark = pin; }
    return {
      title: link || t.full ? 'GÖK-01' : `GÖK-01 · ${far}`, text, short: [link || t.full ? pct : $t('İPTAL'), link ? `+${kg}` : far], level: t.transfer.level,
      latched: link, manual: !t.assisted, pilot: t.assisted ? $t('Elle dene') : $t('Otomatik'), film: true, pin: mark, guide: cue,
    };
  }

  /** A new flight: nothing of the old one stays (main.js resetFlight, or a replaced view). */
  function reset() {
    generation++; loading = 0; owed = false;
    if (trip) { tell('restart'); receiver?.openDoor(state.rig?.object, 0); if ((trip.assisted || trip.place.on) && trip.layer && storedSettings().assist) state.view.setAssist(true); }
    trip = null; state.audio?.refuel?.(false);
    unwire();
    filming = false; cinema.show(false);
    for (const u of fleet) u.rig.dispose();
    fleet = [];
    charted();
    state.refuelUsed = state.view === flight ? false : state.refuelUsed;      // (a restored flight keeps its unranked mark)
    flight = state.view; resets = flight.resets; last = flight.simTime;
  }

  return {
    control,
    shortcuts: !receiver ? [] : [      // (without a receptacle there is nothing to offer; F2 says why)
      { keys: KEYS.call, touch: $t('İKMAL'), label: $t('Tanker çağır, ikmali bitir') },
      { keys: KEYS.pilot, touch: $t('ELLE'), label: $t('İkmalde kumandayı al veya otomatiğe ver') },
      { keys: KEYS.film, touch: $t('FİLM'), label: $t('İkmali sinematik izle (C: sonraki açı)') },
    ], fly, film: filmFrame, update, toggle, answer, swap, reset,
    toggleFilm: film,
    /** The camera keys cut to the next angle while the film runs (true: taken). */
    nextShot() { if (!cinema.shot) return false; cinema.next(); return true; },
    get active() { return !!trip || !!loading; },
    get filming() { return !!cinema.shot; },
    get practice() { return !!trip || !!state.refuelUsed; },
    get trip() { return trip; },
    get fleet() { return fleet; },
  };
}
