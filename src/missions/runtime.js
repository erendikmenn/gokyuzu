// Mission runtime (CONTRACTS-SF.md §12): runs one mission on the live game — start state, briefing, timer, objectives,
// scheduled failures, fail conditions (crash, out of bounds, time), score / stars, results, restart, telemetry,
// progress. Lazily imported by src/app/main.js only when a mission is started (menu "Görevler" or ?mission=<id>), so
// free flight pays nothing for it (its own chunk in the production bundle, with the markers and the mission UI).
//
//   const plan = await planMission({ id, daily }, runways, map)   // → { mission, spawn, aircraft, livery?, paint?, catalog } | null (map: src/maps/index.js id)
//   const rt = createMissionRuntime(plan, ctx)                // after the flight model exists
//   rt.resetFlight()                                           // main.js resetFlight(): the mission's start state
//   rt.begin()                                                 // briefing (flight held until "Başla")
//   rt.update(dt, { paused, view })                            // every frame, after flight.step
//   rt.hold                                                    // true: main.js does not step the flight
//   rt.claimCrash(flight)                                      // a water contact the ditching mission rates itself
// ctx = { state, scene, camera, hud, input, audio, navRoute, landing, touch, via, resetFlight(), goToMenu(), leave(url), snapshot(), map (src/maps/index.js entry),
// loader, compile(object), quality, earlyDepth }
// Telemetry `mission` (CONTRACTS-SF.md §11): brief (via = menu | daily | link | ff), start, done, fail, quit, and the
// players' choices on the cards: retry, next (to), menu (ph = brief | result).
import { loadMissionCatalog, AIRCRAFT_SHORT } from './catalog.js';
import { createObjective } from './objectives.js';
import { DEG, KT, FPM, clamp, dirOf, resolveStart, setMissionRoute, startFlight, propsArmed, resetMarkers } from './util.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { landingTarget } from './wanted.js';
import { LANDING_BANDS } from './landing-score.js';
import { createMarkers } from '../world-sf/markers.js';
import { createMissionUI } from '../ui/missions-hud.js';
import { loadSystems, objectiveTypes } from './systems/index.js';
import { trackEvent } from '../core/telemetry.js';
import { loadCode } from '../core/load-code.js';
import { createMissionRetention } from '../retention/mission-hooks.js';   // retention hook: challenge links, weekly board, streak
import { $t } from '../i18n/index.js';
import { crashText } from '../i18n/crash.js';

export { resolveStart };   // (src/missions/util.js: Node-testable)

/** Mission request ({ id, daily }) → { mission, spawn (main.js spawn object), aircraft, catalog } or null for an unknown id. */
export async function planMission(req, runways, map = 'sf') {
  if (!req || !req.id) return null;
  const catalog = await loadMissionCatalog(map, runways);   // (another map: its missions from these runways' thresholds)
  const mission = catalog && catalog.buildMission(req.id, req.daily || null);
  if (!mission) return null;
  const s = resolveStart(mission.start, runwayEnds(runways));
  const spawn = { id: `M-${mission.id}`, name: mission.title, x: s.x, z: s.z, heading: s.heading, altitude: s.altitude, airborne: s.altitude != null, mission: true };
  const systems = await loadSystems(mission.systems);   // (other aircraft, warnings, fire …: only what this mission names)
  return { mission, spawn, start: s, aircraft: mission.aircraft, livery: mission.livery, paint: mission.paint, catalog, systems };
}

export function createMissionRuntime(plan, ctx) {
  const { mission } = plan;
  const { MISSIONS, BRIDGES, recordResult, loadProgress, isUnlocked } = plan.catalog;
  const { state } = ctx;
  const world = state.world;
  const ends = runwayEnds(world.runways);
  const bounds = (world.region && world.region.local) || { minX: -16467, maxX: 20799, minZ: -28016, maxZ: 7745 };
  const cat = (state.def && state.def.spec && state.def.spec.category) || 'airliner';
  const spanScratch = { bottom: -Infinity, top: -Infinity };
  // missions around the Golden Gate / the Bay need the targets in sight: the drifting fog bank can swallow the bridge
  if (world.environment && world.environment.setFogBank) world.environment.setFogBank(mission.def.fogBank !== false);
  const env = {
    ends, bounds, bridges: BRIDGES, score: mission.score || {}, cat, touch: () => !!ctx.touch && !ctx.input?.gamepadConnected,
    spanAt: world.getObstacleSpan ? (x, z, out) => world.getObstacleSpan(x, z, out || spanScratch) : null,
  };
  const extraTypes = objectiveTypes(plan.systems);
  const groundAt = (x, z) => { const h = world.getGroundHeight(x, z); return Number.isFinite(h) ? h : 0; };
  // the mission's systems (src/missions/systems/index.js), then the objectives: theirs read env.sys
  env.groundAt = groundAt; env.sys = {};
  const markers = createMarkers(ctx.scene);
  const ui = createMissionUI(ctx.hud, { touch: !!ctx.touch, input: ctx.input, category: cat, missions: MISSIONS, paused: () => !!state.paused, distance: ctx.map?.distance });
  const systems = (plan.systems || []).map(({ id, mod }) => {
    const sys = mod.create({ mission, plan, env, state, scene: ctx.scene, camera: ctx.camera, hud: ctx.hud, input: ctx.input, audio: ctx.audio, world, loader: ctx.loader, compile: ctx.compile, quality: ctx.quality || {}, earlyDepth: !!ctx.earlyDepth, touch: !!ctx.touch, flight: () => state.view || state.flight, say: (text, kind) => ui.flash(text, kind) }) || {};
    env.sys[id] = sys;
    return sys;
  });
  const each = (name, ...a) => { for (const y of systems) if (y[name]) y[name](...a); };
  const objectives = mission.objectives.map((d) => createObjective(d, env, extraTypes));
  const ret = createMissionRetention({ mission, touch: !!ctx.touch, flight: () => state.view || state.flight });   // (sim split: the FlightView)
  const idx = MISSIONS.findIndex((m) => m.id === mission.id);
  /** The next mission: the definition's `next` (a training chain) when unlocked, else the next unlocked one in the list. */
  function nextMission() {
    const prog = loadProgress();
    const chained = mission.def && mission.def.next ? MISSIONS.find((m) => m.id === mission.def.next) : null;
    if (chained && isUnlocked(chained, prog)) return chained;
    for (let k = 1; k < MISSIONS.length; k++) { const m = MISSIONS[(idx + k) % MISSIONS.length]; if (isUnlocked(m, prog)) return m; }
    return null;
  }

  // per-frame flight sample (reused; objectives read it)
  const s = { t: 0, dt: 0, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, agl: 0, ias: 0, gs: 0, vs: 0, hdg: 0, pitch: 0, roll: 0, onGround: true, first: true };
  const lastAir = { vs: 0, pitch: 0, roll: 0, ias: 0, gear: 0, flaps: 0 };
  let phase = 'brief';        // brief | run | ending | result
  let cur = 0, endT = 0, result = null, failures = [], started = false, holdAudio = false, uiT = 0, runs = 0, gearT = 0, gearHinted = false;
  let assistRun = false;      // the assisted-flight layer was on at some moment of this run (its result goes to the "Destekli" lists)
  const flight = () => state.view || state.flight;   // sim split: the FlightView (reset / failures / commands go to the host; a plain model in tests)

  function applyStart() {
    const f = flight();
    const st = plan.start;
    // route for the NAV autopilot (bay tour): the gates as waypoints, flown from the start position
    // (each point at the mission's routeKt: a helicopter's NAV would pick its cruise, too fast for the rings)
    setMissionRoute(ctx.navRoute, mission, st);
    // a whole flight (`destination`): the map plans the way there with its climb, cruise and approach
    if (mission.destination && ctx.navRoute && ctx.map?.module?.startRoute) {
      const [airport, runway] = String(mission.start.runway || '').split(' ');
      ctx.map.module.startRoute(ctx.navRoute, world.runways, { ...plan.spawn, airport, runway }, mission.destination, cat, world);
    }
    startFlight(f, mission, st, world);
    // mission props (the SAR boat): on the water / ground under them, for the whole run (markers.clear keeps them)
    if (markers.setProps) markers.setProps((mission.props || []).map((p) => ({ ...p, y: Math.max(0, groundAt(p.x, p.z)) })));   // (sea level 0)
    if (f.failures) { try { f.failures.clear(); if (f.failures.random) f.failures.random.suspended = true; } catch (e) { console.warn('[missions] failures', e); } }
    stub.clear();
    each('reset', st);
  }

  // ---- failures (src/flight/failures.js; a minimal stand-in until a model has flight.failures) ----
  // (sim split: every aircraft has failures, so the FlightView never reaches the stand-in; its direct writes, f.fuel = 0,
  // would be lost at the next sync on a view: a plain-model path only)
  const stub = {
    fuel: null,
    inject(kind, opts) {
      const f = flight();
      if (f.failures && f.failures.inject) return f.failures.inject(kind, opts);
      if (f.failEngine) { f.failEngine(kind === 'engineAll' ? 'both' : (opts && opts.index) || 0, true); return true; }   // UH-60
      if (kind === 'engineAll' || (kind === 'engine' && (f.spec.engines || 1) === 1)) { this.fuel = f.fuel; f.fuel = 0; return true; }   // no fuel: windmilling
      return false;
    },
    clear() { this.fuel = null; },
  };

  function scheduleFailures() {
    failures = (mission.failures || []).map((x) => ({ ...x, done: false }));
  }
  function checkFailures() {
    for (const x of failures) {
      if (x.done) continue;
      const a = x.at || {};
      const due = (a.t != null && s.t >= a.t) || (a.agl != null && !s.onGround && s.agl >= a.agl && s.t > 1) || (a.ias != null && s.ias >= a.ias * KT);
      if (!due) continue;
      x.done = true;
      const ok = stub.inject(x.kind, x.opts || {});
      if (!ok) console.warn('[missions] failure not applied', x.kind);
      if (x.message) ui.flash(x.message, 'warn');
    }
  }

  // ---- markers of the current objective ----
  let orbitA0;
  function showMarkers() {
    const o = objectives[cur];
    // (the SAR boat's strobe: from afar only during the hover over it, i.e. past the search ring; else within 2.5 km)
    resetMarkers(markers, propsArmed(mission, cur));
    if (!o) return;
    const d = o.def;
    if (o.gates) {   // (orbit: checkpoint rings on its circle + a beacon at the centre; a system's figure brings its own)
      if (!o.gates[0].nx && !o.gates[0].nz) o.orient(plan.start.x, plan.start.z);
      markers.setGates(d.shape || 'ring', o.gates);
      markers.setActiveGate(o.index);
      orbitA0 = o.a0;
      if (d.type === 'orbit') markers.setBeacon({ x: d.x, y: groundAt(d.x, d.z), z: d.z, h: 250, w: 2.5 });
    } else if (d.type === 'bridge') {
      const b = BRIDGES[d.bridge], ax = dirOf(b.axis);
      markers.setGates('frame', [{ x: b.x, y: 33, z: b.z, hw: b.half - 70, hh: 27, nx: -ax.dz, nz: ax.dx }]);
    } else if (d.type === 'hover' || d.type === 'pad') {
      const y = Math.max(d.y, groundAt(d.x, d.z));
      markers.setPad({ x: d.x, y: y + 0.15, z: d.z, r: d.r, open: d.open, groundAt: d.open && !(world.isWater && world.isWater(d.x, d.z)) ? groundAt : undefined });
      markers.setBeacon({ x: d.x, y, z: d.z, h: 250, w: 2.5 });
    } else if (d.type === 'land' && o.targetEnd) {
      const e = o.targetEnd;
      const B = LANDING_BANDS[cat === 'fighter' ? 'fighter' : 'airliner'];
      // (logarithmic depth ignores polygon offset: the box floats a little above the drawn runway surface)
      const mid = (B.tdzIdeal[0] + B.tdzIdeal[1]) / 2;
      const y = Math.max(e.elevation, groundAt(e.x + e.dx * mid, e.z + e.dz * mid)) + 0.3;
      if (cat !== 'helicopter') markers.setRunwayBox({ x: e.x, z: e.z, y, course: e.course, from: B.tdzIdeal[0], to: B.tdzIdeal[1], width: e.width * 0.92 });
      else markers.setBeacon({ x: e.aimX, y, z: e.aimZ, h: 300, w: 3 });
    }
  }

  // ---- lifecycle ----
  function resetMission() {
    for (const o of objectives) o.start();
    for (const o of objectives) if (o.def.type === 'gates' || o.def.type === 'orbit') o.orient(plan.start.x, plan.start.z);
    cur = 0; s.t = 0; s.first = true; endT = 0; result = null; gearT = 0; gearHinted = false; assistRun = false;
    scheduleFailures();
    showMarkers();
    if (ctx.landing) ctx.landing.reset();
    ui.setObjective(objectives[0], 0, objectives.length);
  }

  function setHold(on) {
    rt.hold = on;
    if (ctx.audio && ctx.audio.setPaused && holdAudio !== on) { holdAudio = on; ctx.audio.setPaused(on, 'mission'); }   // (its own pause source: the player's pause toggle does not undo it)
  }

  function startRun() {
    if (phase === 'run') return;
    ui.hideCard();
    phase = 'run';
    setHold(false);
    runs++;
    started = true;
    s.first = true;   // no gate / bridge crossing against a stale previous position
    each('begin');
    trackEvent('mission', { id: mission.id, st: 'start', ac: mission.aircraft, d: mission.day ? 1 : undefined, run: runs });   // (run: the attempt on this page; `n` is the envelope's sequence)
    ctx.onRun?.();
    ui.flash(objectives[0] ? objectives[0].label : mission.goal, 'go');
  }

  /** code: the telemetry `why` (an anonymous enum; objectives pass their own, see objectives.js fail()). */
  function finish(ok, reason = '', code = 'obj') {
    if (phase !== 'run') return;
    phase = 'ending';
    endT = ok ? (objectives.some((o) => o.def.type === 'land' || o.def.type === 'pad') ? 1.2 : 1.6) : 2.6;
    const t = s.t;
    const sc = mission.score || {};
    const rows = [];
    let score = 0, stars = 0;
    if (ok) {
      score = sc.base || 0;
      if (sc.base) rows.push([$t('Görev tamamlandı'), '', sc.base]);
      for (const o of objectives) { score += o.points; for (const p of o.parts) rows.push(p); }
      if (sc.par && sc.perSec) {
        const bonus = Math.round(Math.max(0, sc.par - t) * sc.perSec);
        rows.push([$t('Süre'), bonus ? fmtT(t) : $t`${fmtT(t)} (hedef ${fmtT(sc.par)})`, bonus]);   // (no points: the time that brings some)
        score += bonus;
      }
      score = Math.round(score);
      if (mission.stars === 'landing') { const l = objectives.find((o) => o.landing); stars = l ? l.landing.stars : 1; }
      else if (mission.stars === 'ditch') { const o = objectives.find((x) => x.def.type === 'ditch'); stars = o && o.ditch ? o.ditch.stars : o && o.landing ? o.landing.stars : 1; }
      else stars = mission.stars.filter((th) => score >= th).length;
      stars = clamp(stars, 1, 3);
    }
    if (mission.tribute) { score = 0; stars = 0; }   // (a commemorative flight: no score, no stars, no failure)
    const prog = recordResult(mission.id, { ok, score, stars, day: mission.day });
    result = { ok, reason, score, stars, time: t, rows, newBest: prog.newBest, prevBest: prog.prevBest, mission };
    if (flight()?.ditched) result.ditched = true;   // the aircraft survived, even if the objective required a runway
    else if (ok && objectives.at(-1)?.landing?.onRunway) result.runway = true;
    each('finish', ok);
    // (sticky: an assisted run stays assisted when the player turns the assist off just before the end)
    if (assistRun) result.assisted = true;
    ret.finish(result);   // retention hook
    // why: the fail code (time, bounds, crash, water, offrw, wrongrw, hard, padout, ground, deponly, ditch, corridor, obj),
    // oi: the objective active at the end, as: an assisted run (all anonymous enums / numbers)
    trackEvent('mission', { id: mission.id, st: ok ? 'done' : 'fail', stars: ok ? stars : 0, score: ok ? score : 0, sec: t.toFixed(1), d: mission.day ? 1 : undefined, why: ok ? undefined : code, oi: ok ? undefined : cur, as: result.assisted ? 1 : undefined });
    if (!ok && !mission.tribute) ui.flash(reason, 'warn');
    else if (!ok) ui.fade(true, code === 'bounds' ? $t('Görev alanından çıktın.') : '');
  }

  function showResult() {
    if (mission.tribute && !result.ok) { ctx.resetFlight(); return; }   // (from the dark back to the start: nothing is said)
    phase = 'result';
    setHold(true);
    resetMarkers(markers, false);   // (the strobe too: a search failed at the hover must not keep flashing from afar)
    if (result.ok) for (const y of systems) if (y.picture) result.picture = y.picture(ctx.snapshot);   // (a figure in the sky, from above)
    if (!mission.tribute || mission.tribute.share) prepareShare();
    const next = nextMission();
    // (a scored flight that ends with the dead: their sentence has a card of its own, without points, before one leaves)
    const after = result.ok && mission.memory && mission.memory.after;
    const act = (st, extra) => trackEvent('mission', { id: mission.id, st, d: mission.day ? 1 : undefined, ...extra });
    const go = {
      retry: () => { act('retry', { ok: result && result.ok ? 1 : 0 }); ctx.resetFlight(); },
      next: next && next.id !== mission.id ? () => { act('next', { to: next.id }); ctx.leave(missionUrl(next.id)); } : null,
      nextTitle: next ? next.title : '',
      menu: () => { act('menu', { ph: 'result' }); ctx.goToMenu(); },
      share: (o) => shareResult(o),
    };
    const last = () => ui.showTribute({ mission: { title: mission.title, tribute: after } }, go);
    ui.showResult(result, after ? { ...go, retry: last, next: go.next && last, menu: last } : go);   // (whichever way one leaves)
    ret.result(result, { share: shareResult });   // retention hook: challenge outcome, weekly rank, streak, install
  }

  function missionUrl(id, day = null) {
    const q = new URLSearchParams();
    q.set('mission', id);
    if (day) q.set('daily', day);
    q.set('from', 'next');   // "Sonraki görev": the next briefing reports via=next
    return `${location.pathname}?${q}`;
  }

  // share card: prepared when the result shows (image encoded in the background) so the tap can share at once
  let shareP = null, shareH = null;
  function prepareShare() {
    shareH = null;
    const r = result;
    shareP = loadCode(() => import('../ui/share.js')).then((mod) => mod.prepareMission({
      id: mission.id, day: mission.day, title: mission.title, aircraft: AIRCRAFT_SHORT[mission.aircraft] || mission.aircraft,
      ok: r && r.ok, score: r ? r.score : 0, stars: r ? r.stars : 0, time: r ? r.time : 0, snapshot: ctx.snapshot, map: ctx.map, picture: r && r.picture, memory: mission.memory,
    })).then((h) => { shareH = h; return h; });
    shareP.catch((e) => console.warn('[missions] share', e));
  }
  function shareResult({ anchor = null } = {}) {
    if (shareH) return shareH.run(anchor);
    if (!shareP) prepareShare();
    return shareP.then((h) => h.run(anchor));
  }

  // ---- flight events ----
  const f0 = flight();
  if (f0 && f0.on) {
    // airliner ditching (src/flight/fixedwing.js _tryDitch: the model decides it was survivable, then floats)
    f0.on('ditch', (i) => {
      if (phase !== 'run') return;
      const o = objectives[cur];
      const d = ditchSample();
      if (i) {
        if (Number.isFinite(i.verticalSpeed)) d.fpm = Math.max(0, -i.verticalSpeed * FPM);
        if (Number.isFinite(i.pitch)) d.pitch = i.pitch;
        if (Number.isFinite(i.roll)) d.roll = i.roll;
        if (Number.isFinite(i.ias)) d.kt = i.ias / KT;
      }
      d.gear = 0; d.survived = true;
      if (o && o.def.type === 'ditch') o.onDitch(d);
      else finish(false, $t('Suya indin'), 'water');
    });
  }
  if (ctx.landing) {
    ctx.landing.onResult((card, td) => {
      if (phase !== 'run') return;
      const o = objectives[cur];
      // Only the final runway objective waits. Keep flying after a touch-and-go, even before the score appeared.
      if (o && cur === objectives.length - 1 && (o.def.type === 'land' || o.def.type === 'ditch')) {
        if (card.onRunway && card.touchAndGo) return;
        if (ctx.landing.rolling) {
          ctx.landing.afterRollout(() => { if (phase === 'run' && objectives[cur] === o) o.onLanding(card, td); });
          return;
        }
      }
      if (o) o.onLanding(card, td);
      // a later objective may be the one this landing is for (e.g. landing before the hover is complete is ignored)
    });
  }
  function ditchSample() {
    return { fpm: Math.max(0, -lastAir.vs * FPM), pitch: lastAir.pitch, roll: lastAir.roll, kt: lastAir.ias / KT, gear: lastAir.gear, flaps: lastAir.flaps };
  }

  const fmtT = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  // ---- the object main.js drives ----
  const rt = {
    mission, hold: true,
    get phase() { return phase; },
    get result() { return result; },
    get objective() { return objectives[cur] || null; },
    objectives, markers, ui,
    /** main.js resetFlight(): the start state; a restart after the first run shows the briefing again (compact). */
    resetFlight() {
      if (phase === 'run') trackEvent('mission', { id: mission.id, st: 'quit', sec: s.t.toFixed(1), why: 'restart' });   // (before the clock starts again)
      applyStart();
      resetMission();
      if (mission.tribute) ui.fade(false);
      if (phase === 'result' || phase === 'ending' || phase === 'run') {
        phase = 'brief';
        setHold(true);
        ui.showBrief(mission, { start: startRun, menu: () => { trackEvent('mission', { id: mission.id, st: 'menu', ph: 'brief' }); ctx.goToMenu(); }, again: true, best: loadProgress().missions[mission.id] });
        ret.brief();   // retention hook
      }
    },
    begin() {
      phase = 'brief';
      setHold(true);
      ui.setMission(mission);
      // the briefing is shown (tests with ?mbrief=0 skip it but still count as reached): where the player came from
      trackEvent('mission', { id: mission.id, st: 'brief', via: ctx.via || 'link', ac: mission.aircraft, d: mission.day ? 1 : undefined });
      if (new URLSearchParams(location.search).get('mbrief') === '0') { ret.brief(); startRun(); return; }   // tests / tools: no briefing
      if (ctx.hud) ctx.hud.showMessage($t`Görev: ${mission.title}`, 1300);   // replaces the free-flight start message
      ui.showBrief(mission, { start: startRun, menu: () => { trackEvent('mission', { id: mission.id, st: 'menu', ph: 'brief' }); ctx.goToMenu(); }, again: false, best: loadProgress().missions[mission.id] });
      ret.brief();   // retention hook: the challenge link's banner, the weekly tag
    },
    /** A crash the mission rates itself (water contact during the ditching objective): true = no crash card / reset. */
    claimCrash(f) {
      if (mission.tribute && phase === 'ending') return true;
      if (phase !== 'run') return false;
      if (mission.tribute) { finish(false, '', 'crash'); return true; }   // (no crash sound, card or explosion: src/audio/index.js hush.crash, html.gkq-tribute)
      for (const y of systems) if (y.claimCrash && y.claimCrash(f)) return true;
      const o = objectives[cur];
      if (!o || o.def.type !== 'ditch' || !/su/i.test(f.crashReason || '')) return false;
      // a model with ditching ('ditched' in flight) already judged this contact unsurvivable: the objective says why
      const modelDitch = 'ditched' in f;
      o.onDitch({ ...ditchSample(), survived: modelDitch ? false : undefined });
      if (o.status === 'done') { ui.flash($t('Suya iniş başarılı!'), 'go'); return true; }
      return false;
    },
    update(dt, { paused = false } = {}) {
      const f = flight();
      if (!f) return;
      markers.update(paused ? 0 : dt, ctx.camera);
      if (!paused) {   // the sample (the strip shows distance / height to the target before the start too)
        s.px = s.x; s.py = s.y; s.pz = s.z;
        const p = f.position, v = f.velocity;
        s.x = p.x; s.y = p.y; s.z = p.z;
        s.agl = Number(f.agl) || 0; s.ias = Number.isFinite(f.ias) ? f.ias : Number(f.airspeed) || 0;
        s.gs = v ? Math.hypot(v.x, v.z) : 0; s.vs = Number(f.verticalSpeed) || 0;
        s.hdg = Number(f.heading) || 0; s.pitch = Number(f.pitch) || 0; s.roll = Number(f.roll) || 0; s.onGround = !!f.onGround;
      }
      const fly = phase === 'run' && !paused;
      if (fly) { s.dt = dt; s.t += dt; }
      // (the other aircraft fly on while the end is shown, as the player's does)
      for (const y of systems) if (y.update) y.update(fly || (phase === 'ending' && !paused && (y === env.sys.air || y.busy)) ? dt : 0, s, phase);
      if (fly) {
        if (!assistRun && f.assist && f.assist.on) assistRun = true;
        if (!f.crashed) { lastAir.vs = s.vs; lastAir.pitch = s.pitch; lastAir.roll = s.roll; lastAir.ias = s.ias; lastAir.gear = Number(f.gear) || 0; lastAir.flaps = Number(f.flaps) || 0; }
        if (!f.crashed) checkFailures();
        if ((mission.manual || mission.autopilot === false) && f.autopilot && f.autopilot.on && f.command) { f.command('autopilot'); ui.flash($t('Bu görevde otopilot yok: elle uç'), 'warn'); }
        // gear handle down but the gear stays up with a failure (F-16 flameout: hydraulic B; airliners without engines):
        // one reminder of the alternate extension (the emergency key)
        if (!gearHinted && f.gearHandleDown && (f.gear ?? 1) < 0.05 && f.failures && f.failures.active && f.failures.active.size) {
          if ((gearT += dt) > 3) { gearHinted = true; ui.flash(ctx.touch ? $t('Takım inmiyor: ACİL ile acil indirme') : $t('Takım inmiyor: I (ACİL) ile acil indirme'), 'warn'); }
        } else gearT = 0;
        const o = objectives[cur];
        if (o && o.status === 'active' && !f.crashed) o.update(s);
        s.first = false;
        if (o && o.message) { ui.flash(o.message, o.status === 'done' ? 'go' : 'info'); o.message = null; }
        if (o && o.status === 'fail') finish(false, o.failReason, o.failCode || 'obj');
        else if (o && o.status === 'done') {
          cur++;
          if (cur >= objectives.length) finish(true);
          else { ui.setObjective(objectives[cur], cur, objectives.length); showMarkers(); }
        } else if (o && o.gates) {
          if (o.a0 !== orbitA0) { orbitA0 = o.a0; markers.setGates(o.def.shape || 'ring', o.gates); }   // an orbit started on another side
          markers.setActiveGate(o.index);
        }
        if (phase === 'run') {
          if (f.crashed) finish(false, f.crashReason ? $t`Kaza: ${crashText(f.crashReason)}` : $t('Kaza'), 'crash');
          else if (f.ditched) finish(false, $t('Suya indin'), 'water');
          else if (s.x < bounds.minX || s.x > bounds.maxX || s.z < bounds.minZ || s.z > bounds.maxZ) finish(false, $t('Görev alanının dışına çıktın'), 'bounds');
          else if (mission.limit && s.t > mission.limit) finish(false, $t('Süre doldu'), 'time');
        }
      } else if (phase === 'ending' && !paused) {
        s.t += 0;   // the clock stops at the finish
        if ((endT -= dt) <= 0 && !(endT > -3.5 && systems.some((y) => y.busy && y.busy()))) showResult();      // (somebody finishes his sentence on the radio)
      }
      if ((uiT -= dt) <= 0 || phase !== 'run') {
        uiT = 0.1;
        ui.update({ s, t: s.t, limit: mission.limit, objective: objectives[cur] || (phase === 'run' ? null : objectives.at(-1)), phase, flight: f, turn: env.sys.border?.turn || 0 });
      }
      landingTarget(objectives[cur], f.assist?.app, !!f.onGround);      // (the mark on the runway being flown to)
      const at = objectives[cur], tg = at && at.status === 'active' ? at.target : null;
      const seen = tg && (at.def.type === 'rock' || (mission.tribute && at.def.type === 'pass')) && Math.hypot(tg.x - s.x, tg.z - s.z) < 1500;   // (the monument itself is in sight now: no mark over it; the strip keeps the way and the distance)
      if (phase === 'run' || phase === 'ending') ui.pointer(ctx.camera, seen || env.sys.border?.turn ? null : tg, s);   // (told to turn away from the border: no mark that pulls towards it)
      else ui.pointer(null, null, s);
    },
    /** Before the pre-warm frames: the systems' models and programs. A failed download ends the start like a missing aircraft. */
    prepare: () => Promise.all(systems.map((y) => (y.prepare ? y.prepare() : null))),
    systems: env.sys,
    /** The stick and the lever on their way to the flight model (src/app/main.js): a system may hold or fly them. */
    control(inp, dt) { for (const y of systems) if (y.control) inp = y.control(inp, dt) || inp; return inp; },
    /** Page hide / menu: a running mission is reported as quit. */
    quit(why = 'menu') {
      if (phase === 'run') trackEvent('mission', { id: mission.id, st: 'quit', sec: s.t.toFixed(1), why });
      phase = 'result';
    },
    share: (x) => shareResult(x),
    debug() {
      return { id: mission.id, day: mission.day, phase, t: +s.t.toFixed(2), cur, hold: rt.hold, objective: objectives[cur] ? { type: objectives[cur].def.type, status: objectives[cur].status, progress: objectives[cur].progress } : null, result: result && { ok: result.ok, reason: result.reason, score: result.score, stars: result.stars } };
    },
  };
  // (a page that the browser keeps may come back: the mission goes on where it was)
  addEventListener('pagehide', (e) => { const was = phase; rt.quit('leave'); if (e?.persisted) phase = was; });
  if (ctx.landing && ctx.landing.setMissionMode) ctx.landing.setMissionMode(true);
  if (ctx.landing && ctx.landing.setProfile) ctx.landing.setProfile((mission.objectives.find((o) => o.profile) || {}).profile || null);
  return rt;
}

