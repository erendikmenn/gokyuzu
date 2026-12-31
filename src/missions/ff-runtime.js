// Free-flight challenges on the live game (CONTRACTS-SF.md §12.1): the tracker (src/missions/challenges.js) fed from
// the flight every frame, the "Görevler" panel (src/ui/challenges-panel.js), markers and the screen pointer for the
// tracked entry, results with the leaderboard, progress (localStorage `gokyuzu.ffc`) and the `ffc` telemetry event.
// Lazily imported by src/app/main.js in free flight only, when the main thread is idle after the first playable frame
// (its own chunk in the production bundle). Never created in mission mode.
// Telemetry (CONTRACTS-SF.md §11): `ffc` = the challenges (start | done | fail | cancel | drop), `ffp` = the panel UI
// (open with src, track / untrack, play, final) — separate types so panel clicks can never use up the `ffc` event cap.
// Retention (src/retention/**): the landing challenges of every map (İniş serisi, Günün inişi: src/missions/
// landing-challenges.js) with "Son yaklaşmaya git" (a reposition onto the 3° glide path of the day's / the nearest runway),
// the daily streak (a landing, 2 minutes in the air or a finished challenge joins today), the landing streak badge, the
// weekly challenge's board (a finished run of this week's free-flight pick is also submitted to w-<yyyyww>-<board>), the
// menu's intent (shared.retentionIntent = { track, final }: follow a challenge right away) and, on phones after a
// 2-star landing, the "Ana ekrana ekle" suggestion (src/retention/install.js). Landings with assisted flight or on the
// autopilot go to the "Destekli" list of each board (src/retention/boards.js), never to the manual one. One landing can
// finish several challenges:
// the most important result shows (emergency › series › daily landing › pad › best landing) with the others, the streak
// and a new badge listed in it ("Bu inişte"); the others are submitted quietly. Nothing stacks over a result: the landing
// card hides while it is open (src/retention/result-flag.js, <html class="gk-result-open">).
//
//   const set = await loadChallengeSet(map)   the map's challenges + mission catalog (null: none, no panel)
//   const ffc = createFreeFlightChallenges(ctx)
//   ffc.update(dt, { paused })   every frame (idle: the flight sample + a few distance checks; no allocation)
//   ffc.onCrash(flight)          main.js crash handler → true when a ditching was rated a success (no crash card)
//   ffc.onReset()                main.js resetFlight()
//   ffc.toggle()
// ctx = { state, scene, camera, hud, landing, touch, aircraft, set, leave(url), compile(object3d) → Promise, canToggle() }
import { createChallengeTracker, loadChallengeProgress, recordChallenge, boardOffer, submissionKey, createSubmissions, submissionStore, utcDay, boardScoreRange, resultKey, runStart, loadChallengeSet, CHALLENGES } from './challenges.js';

export { loadChallengeSet };
export { createFreeDay } from '../retention/free-day.js';
import { LANDING_BANDS } from './landing-score.js';
import { dirOf, fmtDist, fmtInt, FPM, KT, resolveStart } from './util.js';
import { landingChallenges, endLabel } from './landing-challenges.js';
import { noteActivity, noteLanding, applyAccent, streakLine } from '../retention/activity.js';
import { AIR_DAY_S } from '../retention/free-day.js';
import { weeklyFor, weekWritable } from '../retention/weekly.js';
import { submitQuiet } from '../retention/lb.js';
import { flightLiveryFor } from '../net/flight-livery.js';
import { boardFor } from '../retention/boards.js';
import { suggestInstall } from '../retention/install.js';
import { resultOpen } from '../retention/result-flag.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { createMarkers } from '../world-sf/markers.js';
import { createChallengesPanel } from '../ui/challenges-panel.js';
import { shared } from '../ui/shared.js';
import { trackEvent } from '../core/telemetry.js';
import { $t } from '../i18n/index.js';
import { crashText } from '../i18n/crash.js';

const TELE_ID = { bridge: 'bridge', 'low-pass': 'lowpass', 'bay-tour': 'baytour', climb: 'climb', alcatraz: 'alcatraz', landing: 'land', eng: 'eng', flameout: 'flameout', ditch: 'ditch', autorot: 'autorot',
  'land-series': 'lseries', 'daily-land': 'dland', 'ist-land-series': 'lseries', 'ist-daily-land': 'dland' };   // (other maps: `mp` tells them apart)
// which result of one landing shows (lower first); the others are toasts and quiet submissions
const SHOW_ORDER = { emergency: 0, series: 1, 'daily-land': 2, alcatraz: 3, landing: 4 };

export function createFreeFlightChallenges(ctx) {
  const { state, camera, hud, landing, touch = false } = ctx;
  const world = state.world;
  const f = state.view || state.flight;   // sim split: the FlightView (inject / clear / suspend / reset are commands)
  const spec = (state.def && state.def.spec) || f.spec || {};
  const cat = spec.category === 'fighter' || spec.category === 'helicopter' ? spec.category : 'airliner';
  const ac = ctx.aircraft || (state.def && state.def.id) || 'f16';
  // the menu's "Sınırsız yakıt" (state.fuelUnlimited): no challenge runs at all, so no personal bests and nothing for a
  // leaderboard (they are flown with real fuel; scored entries from the menu force it: src/ui/menu.js startFree). The
  // streak still counts the flight.
  const scoring = () => !state.longHaulUsed && !state.fuelUnlimited && !state.refuelUsed && !state.refuel?.practice;
  const noScore = () => state.longHaulUsed ? $t('Uzun uçuşta skor kaydedilmez') : state.fuelUnlimited ? $t('Sınırsız yakıt: skor kaydedilmez') : $t('İkmal uçuşunda skor kaydedilmez');
  // ...but a pass under a Boğaz / Golden Gate bridge is still celebrated on screen (points and stars, nothing recorded or
  // sent): unlimited fuel is a remembered menu choice, and a player flying under a bridge got no word at all
  const CHEER = new Set(['bridge']);
  const starsText = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
  const ends = runwayEnds(world.runways);
  const spanScratch = { bottom: -Infinity, top: -Infinity };
  const groundAt = (x, z) => { const h = world.getGroundHeight(x, z); return Number.isFinite(h) ? h : 0; };

  // flight sample (reused; the objectives read it) — the same fields the mission runtime fills
  const s = { t: 0, dt: 0, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, agl: 0, ias: 0, gs: 0, vs: 0, hdg: 0, pitch: 0, roll: 0, onGround: true, first: true };
  const lastAir = { vs: 0, pitch: 0, roll: 0, ias: 0, gear: 0, flaps: 0 };
  const session = [];
  let tracked = null, crashing = false, pendingSession = false, dirty = true, uiT = 0, wasShown = true, distLabel = '';
  let results = 0, sessionShown = 0;   // results of this page (the list keeps the last 20), and how many of them a crash view has shown (it opens again only for something new)
  const set = ctx.set || { map: 'sf' };   // (loadChallengeSet)
  let progress = loadChallengeProgress(set.map);
  const submitted = createSubmissions(submissionStore(set.map));   // (confirmed, in flight, failed quiet ones kept for "Sıralama"; across reloads)
  applyAccent();   // retention: the picked badge's HUD accent
  // progress key: a daily challenge keeps its best per day (id@YYYYMMDD)
  const pkey = (e) => (e.def.daily ? `${e.id}@${e.day}` : e.id);
  let batch = null, batchNotes = null, airT = 0;   // (batch / batchNotes: one landing's results and messages, see flushBatch)

  // the landing challenges join the map's list after its best-landing entry (before the emergencies)
  const baseList = set.challenges || CHALLENGES;
  let at = baseList.findIndex((c) => c.kind === 'landing');
  at = at >= 0 ? at + 1 : baseList.findIndex((c) => c.group === 'emergency');
  if (at < 0) at = baseList.length;
  const challengeList = [...baseList.slice(0, at), ...landingChallenges(set.map), ...baseList.slice(at)];

  const tracker = (set.tracker || createChallengeTracker)({
    aircraft: ac, category: cat, ends, challenges: challengeList, catalog: set.catalog, map: set.map,
    spanAt: world.getObstacleSpan ? (x, z, out) => world.getObstacleSpan(x, z, out || spanScratch) : null,
    isOnRunway: (x, z) => (world.isOnRunway ? world.isOnRunway(x, z) : false),
    isWater: (x, z) => (world.isWater ? !!world.isWater(x, z) : false),
    hooks: {
      inject: (kind, opts) => (f.failures && f.failures.inject ? f.failures.inject(kind, opts) : false),
      clearFailure: (kind) => { if (f.failures && f.failures.clear && !f.crashed && !f.ditched) f.failures.clear(kind); },   // (a floating aircraft keeps its dead engines)
      suspendRandom: (on) => { if (f.failures && f.failures.random) f.failures.random.suspended = !!on; },
    },
    emit: onEvent,
  });
  const entries = tracker.entries;
  const byId = tracker.byId;

  // ---- panel ----
  const panel = createChallengesPanel(hud, {
    touch, keyLabel: 'Enter', keyCode: ['Enter', 'NumpadEnter'], canToggle: ctx.canToggle,
    onTrack: (id) => { const prev = tracked; setTracked(id); if (id) trackEvent('ffp', { st: 'track', id: TELE_ID[id] || id }); else if (prev) trackEvent('ffp', { st: 'untrack', id: TELE_ID[prev] || prev }); },
    onStart: (id) => startEmergency(id),
    onCancel: (id) => { tracker.cancel(id); dirty = true; },
    onPlay: (id) => playMission(id),
    onBoard: (id) => showBoard(id),
    onFinal: (id) => goFinal(id),
    onToggle: (open, src) => { dirty = true; if (open) { updateCount(false); trackEvent('ffp', { st: 'open', src }); } },
  });
  const views = entries.map((e) => ({
    id: e.id, title: e.def.title, hint: e.def.hint, group: e.def.group || '', emergency: e.def.kind === 'emergency', final: !!e.def.final,
    trackable: e.def.trackable ?? (e.def.kind === 'bridge' || e.def.kind === 'gates' || e.def.kind === 'alcatraz'),
    status: 'idle', done: false, stars: 0, sub: '', subWarn: false, tracked: false, canStart: null, autoSelect: false,
  }));
  panel.setEntries(views);
  updateCount();
  let endCount = 0, rolloutBoard = null;
  landing?.onEnd?.((on) => {
    if (on) endCount++;   // discard any delayed result still due from this flight
    panel.setEnding(on);
  });

  function afterDelay(fn, ms) {
    const before = endCount;
    setTimeout(() => { if (before === endCount && !landing?.ending) fn(); }, ms);
  }

  function updateCount(badge = false) {
    let done = 0;
    for (const e of entries) if (progress[pkey(e)] && progress[pkey(e)].done) done++;
    panel.setCount(done, entries.length, { badge, running: entries.some((e) => e.status === 'run') });
  }

  // ---- markers of the tracked entry (created on first use; programs compiled before they show) ----
  let markers = null, markersKey = '', compiled = false;
  function ensureMarkers() {
    if (markers) return markers;
    markers = createMarkers(ctx.scene);
    markers.group.visible = false;
    const done = () => { compiled = true; syncMarkers(true); };
    try { Promise.resolve(ctx.compile ? ctx.compile(markers.group) : null).then(done, done); } catch { done(); }
    return markers;
  }
  let gateX = NaN, gateZ = NaN;   // first gate's position: an orbit's rings move when the circle starts elsewhere
  function syncMarkers(force = false) {
    const e = tracked ? byId[tracked] : null;
    const spec = e ? e.markers() : null;
    const key = spec ? `${e.id}|${spec.type}|${e.status}` : '';
    const g0 = spec && spec.type === 'gates' ? spec.gates[0] : null;
    if (g0 && (g0.x !== gateX || g0.z !== gateZ)) { gateX = g0.x; gateZ = g0.z; force = true; }
    if (!force && key === markersKey) {
      if (spec && spec.type === 'gates' && markers) markers.setActiveGate(spec.index);
      return;
    }
    markersKey = key;
    if (!spec) { if (markers) { markers.clear(); markers.group.visible = false; } return; }
    const mk = ensureMarkers();
    mk.clear();
    if (spec.type === 'bridge') {
      const b = spec.bridge, ax = dirOf(b.axis);
      mk.setGates('frame', [{ x: b.x, y: 33, z: b.z, hw: b.half - 70, hh: 27, nx: -ax.dz, nz: ax.dx }]);
    } else if (spec.type === 'gates') {
      mk.setGates(spec.shape, spec.gates);
      mk.setActiveGate(spec.index);
    } else if (spec.type === 'pad') {
      const y = Math.max(spec.y, groundAt(spec.x, spec.z));
      mk.setPad({ x: spec.x, y: y + 0.15, z: spec.z, r: spec.r });
      mk.setBeacon({ x: spec.x, y, z: spec.z, h: 250, w: 2.5 });
    } else if (spec.type === 'runway') {
      const en = spec.end;
      if (spec.heli) mk.setBeacon({ x: en.aimX ?? en.x, y: Math.max(en.elevation || 0, groundAt(en.aimX ?? en.x, en.aimZ ?? en.z)), z: en.aimZ ?? en.z, h: 300, w: 3 });
      else {
        const B = LANDING_BANDS[cat === 'fighter' ? 'fighter' : 'airliner'];
        const mid = (B.tdzIdeal[0] + B.tdzIdeal[1]) / 2;
        const y = Math.max(en.elevation, groundAt(en.x + en.dx * mid, en.z + en.dz * mid)) + 0.3;
        mk.setRunwayBox({ x: en.x, z: en.z, y, course: en.course, from: B.tdzIdeal[0], to: B.tdzIdeal[1], width: en.width * 0.92 });
      }
    }
    mk.group.visible = compiled;
  }
  function setTracked(id, { auto = false } = {}) {
    tracked = id && byId[id] ? id : null;
    for (const v of views) { v.tracked = v.id === tracked; v.autoSelect = auto && v.tracked; }
    syncMarkers(true);
    if (!tracked) panel.pointer(null, null);
    dirty = true;
  }

  // ---- actions ----
  function startEmergency(id) {
    if (!scoring()) { if (hud) hud.showMessage(noScore(), 2200); return; }
    const r = tracker.start(id, s, f);
    if (!r.ok) { if (r.reason && hud) hud.showMessage(r.reason, 2200); dirty = true; return; }
    if (touch) panel.close();   // (desktop: the panel stays beside the view)
    dirty = true;
  }
  function playMission(id) {
    const e = byId[id];
    if (!e || !ctx.leave) return;
    trackEvent('ffp', { st: 'play', id: TELE_ID[id] || id });
    const q = new URLSearchParams();
    q.set('mission', e.def.mission);
    q.set('from', 'ff');   // the mission's `brief` event reports via=ff
    const tel = new URLSearchParams(location.search).get('telemetry');
    if (tel) q.set('telemetry', tel);   // an explicit opt-out (or a test's opt-in) carries over
    ctx.leave(`${location.pathname}?${q}`);
  }
  function resultExtras(e, r, prog = null) {
    return {
      newBest: prog ? prog.newBest : false, prevBest: prog ? prog.prevBest : 0, best: progress[resultKey(e, r)] || null,
      submit: r.ok && !r.submitted ? { score: r.score, stars: r.stars, sec: r.time == null ? undefined : r.time, ac, lv: flightLiveryFor(ac), assisted: !!r.assisted } : null,
      onPlay: () => playMission(e.id),
      // (the run's own day: an answer arriving after İstanbul midnight must not mark tomorrow's key)
      onSubmitted: (res) => { r.submitted = true; submitted.add(submissionKey(resultKey(e, r), e.board, r.assisted, r.score), res && res.best ? res.best.score : null); },
      weekly: r.weekly || null,
    };
  }
  function showBoard(id) {
    const e = byId[id];
    if (!e) return;
    // (the store read again: another tab may have flown a better run since this page loaded)
    progress = loadChallengeProgress(set.map);
    // (the day read once: the record looked up, the submission's day and its acknowledgement all of the same day)
    const today = e.def.daily ? e.day : undefined, key = resultKey(e, { day: today });
    const best = progress[key];
    // the stored best (never an older record to a versioned board, none outside the board's score rules; with its run's
    // time), else a quiet submission that failed (this page's or an earlier one's: e.g. an assisted run under a better
    // manual one, not the stored best; the same record: the payload with more stars, the stored one on a tie); a daily
    // challenge with nothing to send for today: a failed one of an earlier day, offered for that day (the days the server
    // takes: UTC yesterday … tomorrow)
    const range = boardScoreRange(set, e.def), stored = boardOffer(set.map, key, e.def, e.board, submitted, range);
    // (a failed payload only for this board — one kept across reloads may be a retuned challenge's old board's — and
    // inside its score rules)
    const mine = (x) => x.k.split('|')[1] === e.board && (!range || (x.o.score >= range[0] && x.o.score <= range[1]));
    const sk = stored ? submissionKey(key, e.board, stored.assisted, stored.score) : null, failedOne = submitted.retry(key, mine);
    let again = failedOne && (!stored || (failedOne.k === sk && !((stored.stars || 0) > (failedOne.o.stars || 0)))) ? failedOne : null;
    if (!stored && !again && e.def.daily) { const now = Date.now(); again = submitted.retryDaily(e.id, utcDay(now - 86400e3), utcDay(now + 86400e3), mine); }
    const offer = again ? again.o : stored;
    const k = again ? again.k : sk;
    const day = again && again.day ? again.day : today;
    if (k && k === rolloutBoard) rolloutBoard = null;   // opened manually while braking: the panel owns this submission
    const r = { id, board: e.board, title: e.def.title, ac, ok: false, noRun: true, day };
    panel.showResult(r, {
      best, onPlay: () => playMission(id), onSubmitted: (res) => { if (k) submitted.add(k, res && res.best ? res.best.score : null); },
      submit: offer,
    });
  }
  /**
   * How far out a final approach can start: the longest of the usual distances whose glide path (the end's gsTan: 3°
   * unless runways.json gives a `glideslope`; aimed 300 m past the threshold, as src/missions/util.js resolveStart)
   * stays 25 m over the terrain and the obstacles all the way in; 0: none.
   */
  function finalDist(end, heli) {
    const T = end.gsTan;
    const top = (x, z) => { const o = world.getObstacleHeight ? world.getObstacleHeight(x, z) : -Infinity; return Math.max(groundAt(x, z), Number.isFinite(o) ? o : -Infinity); };
    for (const D of heli ? [1500, 1000] : cat === 'fighter' ? [7000, 4500, 3000, 2000] : [6000, 4500, 3000, 2000]) {
      let ok = true;
      for (let d = D; d >= 400 && ok; d -= 150) ok = (end.elevation || 0) + (d + 300) * T - top(end.x - end.dx * d, end.z - end.dz * d) >= 25;
      if (ok) return D;
    }
    return 0;
  }
  /** "Son yaklaşmaya git": onto the 3° glide path of the day's runway (Günün inişi) or the nearest runway (İniş serisi). */
  function goFinal(id) {
    const e = byId[id];
    if (!e || !f.reset) return;
    if (f.crashed || f.ditched) { if (hud) hud.showMessage($t('Önce yeniden başla (R)'), 2000); return; }
    if (entries.some((x) => x.def.kind === 'emergency' && x.status === 'run')) { if (hud) hud.showMessage($t('Önce süren acil durumu bitir'), 2000); return; }
    const heli = cat === 'helicopter';
    let end = e.targetEnd || null, dist = end ? finalDist(end, heli) : 0;
    if (!end) {   // İniş serisi: the nearest runway whose final is clear of the terrain
      let best = Infinity;
      for (const x of ends) {
        if (x.landing === false || (!heli && (x.length || 0) < 1800)) continue;
        const d = Math.hypot((x.aimX ?? x.x) - s.x, (x.aimZ ?? x.z) - s.z);
        if (d >= best) continue;
        const fd = finalDist(x, heli);
        if (fd) { best = d; end = x; dist = fd; }
      }
    }
    if (!end || !dist) { if (hud) hud.showMessage($t('Bu pistin son yaklaşması arazi yüzünden kapalı'), 2400); return; }
    let st;
    try { st = resolveStart({ final: end.name, dist }, ends); } catch { return; }
    tracker.onReset();   // (timed runs end; the landing series goes on)
    updateCount(null);
    f.reset({ x: st.x, z: st.z, heading: st.heading, altitude: st.altitude, speed: heli ? 25 : undefined }, world);
    const inp = state.input;
    if (inp && inp.setThrottle) inp.setThrottle(f.throttle ?? 0);   // the lever follows the trimmed approach thrust
    if (landing && landing.reset) landing.reset();
    s.first = true;
    trackEvent('ffp', { st: 'final', id: TELE_ID[id] || id });
    ctx.onFinal?.(end.airport);
    if (touch) panel.close();
    if (hud) hud.showMessage($t`${e.def.title}: ${endLabel(end.name)} son yaklaşması${heli ? '' : $t(' · takım ve flaplar açık')}`, 2600);
    dirty = true;
  }

  // ---- tracker events ----
  function onEvent(type, e, data) {
    dirty = true;
    if (type === 'message') {
      if (!crashing && hud && (tracked === e.id || e.status === 'run')) { if (batchNotes) { batchNotes.push(data); if (e.status === 'run') asks.set(data, e); } else hud.showMessage(data, 2200); }
      return;
    }
    if (type === 'start') {
      trackEvent('ffc', { id: TELE_ID[e.id] || e.id, st: 'start', ac });
      if (e.def.objective && e.def.objective.profile && landing && landing.setProfile) landing.setProfile(e.def.objective.profile);
      // a run that just began is followed on screen (gates need their markers to be found)
      const cur = tracked ? byId[tracked] : null;
      if ((e.def.kind === 'gates' || e.def.kind === 'emergency') && (!cur || cur === e || cur.status !== 'run')) setTracked(e.id, { auto: true });
      else if (tracked === e.id) syncMarkers(true);
      updateCount();
      return;
    }
    if (type === 'abort') {
      if (e.def.objective && e.def.objective.profile && landing && landing.setProfile) landing.setProfile(null);
      // "Vazgeç" on an emergency / a timed run abandoned (time limit, too far, landed before 10,000 ft) / a landing series
      // broken; a flight reset and a rejected take-off (the climb re-arms) are not reported
      const sec = Math.max(0, s.t - e.t0).toFixed(1);
      if (data === 'cancel') trackEvent('ffc', { id: TELE_ID[e.id] || e.id, st: 'cancel', ac, sec });
      else if (data === 'time' || data === 'gap' || data === 'far' || data === 'landed') trackEvent('ffc', { id: TELE_ID[e.id] || e.id, st: 'drop', why: data, ac, sec });
      else if (data === 'broken') trackEvent('ffc', { id: TELE_ID[e.id] || e.id, st: 'drop', why: 'broken', ac });
      if (hud && tracked === e.id && (data === 'time' || data === 'gap' || data === 'far')) hud.showMessage(`${e.def.title}: ${data === 'time' ? $t('süre doldu') : $t('yarıda kaldı')}`, 2200);
      if (tracked === e.id) syncMarkers(true);
      updateCount();
      return;
    }
    // done / fail
    const r = data;
    if (!scoring()) {   // practice: the toast alone, no progress, board, streak or telemetry
      if (r.ok && hud && !crashing) hud.showMessage($t`✓ ${r.title}: ${fmtInt(r.score)} puan ${starsText(r.stars)} · ${noScore()}`, 3600);
      return;
    }
    if (e.def.objective && e.def.objective.profile && landing && landing.setProfile) landing.setProfile(null);
    const prog = recordChallenge(resultKey(e, r), { ok: r.ok, score: r.score, stars: r.stars, ac, lv: flightLiveryFor(ac), assisted: !!r.assisted, board: e.board,
      sec: Number.isFinite(r.time) ? r.time : null, range: boardScoreRange(set, e.def) }, set.map);
    progress = loadChallengeProgress(set.map);
    session.push(r); results++;
    if (session.length > 20) session.shift();
    trackEvent('ffc', { id: TELE_ID[e.id] || e.id, st: r.ok ? 'done' : 'fail', score: r.ok ? r.score : undefined, stars: r.ok ? r.stars : undefined, ac,
      sec: r.time != null ? r.time.toFixed(1) : undefined, as: r.assisted ? 1 : undefined });
    if (tracked === e.id) syncMarkers(true);
    updateCount(r.ok);
    if (r.ok) {   // retention: the day joins the streak; this week's free-flight pick also goes to its weekly board
      const st = noteActivity('ffc');
      if (st && st.newDay) streakToast(st);
      // (the week the run started in: one begun on Sunday evening and finished after Monday 00:00 still counts for it —
      // a series from its first landing; an assisted result: the weekly board's "Destekli" list)
      // (a week whose board no longer takes scores — the series outlasted its day of grace — is not sent)
      const wk = weeklyFor({ ff: e.id }, runStart(r));
      if (wk && weekWritable(wk.week)) r.weekly = { pick: wk, p: submitQuiet({ board: boardFor(wk.board, r.assisted), score: r.score, stars: r.stars, sec: r.time == null ? undefined : r.time, ac, weekly: wk.key, assisted: !!r.assisted }) };
    }
    if (crashing) return;   // the crash handler shows the flight's results
    if (batch) { batch.push({ e, r, prog }); return; }   // a landing's results: flushBatch() picks the one to show
    if (landing?.ending) { flushBatch([{ e, r, prog }]); return; }
    if (opens({ e, r, prog })) present(e, r, prog); else if (hud) hud.showMessage(toastText({ e, r, prog }), 2600);
  }
  /** One landing's results: the most important shows, the others are toasts (a new best is submitted quietly). */
  /**
   * One landing's results and notes (other results, "İniş serisi: 2/3", the streak, a new badge): the most important
   * result that opens shows with the rest folded into it under "Bu inişte" (nothing stacks over it); without one, the
   * lines are toasts, on phones only after the landing card (top centre, 7 s) has faded. New bests of the results that
   * did not open are submitted quietly.
   */
  const asks = new Map();   // text → run: what a run still asks of the pilot after a landing; on a telephone it is said seconds later, and not once the run is over
  const opens = (x) => !x.r.ok || !(x.e.def.kind === 'landing' || x.e.def.kind === 'daily-land') || x.prog.newBest;   // (a landing's own result: only a new best)
  function flushBatch(list, notes = []) {
    list.sort((a, b) => (SHOW_ORDER[a.e.def.kind] ?? 9) - (SHOW_ORDER[b.e.def.kind] ?? 9));
    // A runway rollout keeps the controls clear. Put these lines on the final card, even if the compact score fades.
    const together = landing?.rolling || landing?.ending;
    const first = list.find(opens);
    const primary = together ? null : first;
    const lines = [...list.filter((x) => x !== primary).map((x) => {
      // The card already has the landing's own points and stars. Name its challenge separately.
      if (together && x.e.def.kind === 'landing') return $t`${x.r.title} · ${fmtInt(x.r.score)} puan${x.prog.newBest && x.prog.prevBest > 0 ? $t(' · yeni rekor!') : ''}`;
      return toastText(x);
    }), ...notes].filter(Boolean);
    // (a result still open from an earlier landing goes back to the list: this landing's card must not hide behind it)
    if (!primary && panel.view === 'result') panel.showList();
    if (together) { landing.addNotes(lines); sessionShown = results; }
    else if (primary) present(primary.e, primary.r, primary.prog, lines);
    else if (hud) lines.forEach((t, i) => { const e = asks.get(t); afterDelay(() => { if (!crashing && (!e || e.status === 'run')) hud.showMessage(t, 2600); }, (touch ? 7500 : 0) + 2800 * i); });
    for (const x of list) {
      if (x === primary) continue;
      // (a new best of its own list: an assisted landing under a better manual one still leads the "Destekli" list)
      const worth = x.r.ok && (x.prog.newListBest || x.e.def.kind === 'series');
      if (worth && !x.r.submitted) {
        // (sent while in flight; a failed POST is kept, with its payload, for "Sıralama")
        const r = x.r, pk = resultKey(x.e, r), k = submissionKey(pk, x.e.board, r.assisted, r.score);
        const send = () => {
          if (submitted.has(k)) return;
          const o = { score: r.score, stars: r.stars, sec: r.time == null ? undefined : r.time, ac, lv: flightLiveryFor(ac), assisted: !!r.assisted };
          r.submitted = true;
          submitted.quiet(pk, k, o, () => submitQuiet({ board: boardFor(x.e.board, r.assisted), day: r.day || '', ...o }), r.day || '')
            .then((res) => { if (!res) r.submitted = false; });
        };
        // The main award goes out when its card opens. The other boards keep their immediate, quiet submissions.
        if (landing?.rolling && x === first) {
          rolloutBoard = k;
          landing.afterRollout(() => { if (rolloutBoard === k) { rolloutBoard = null; send(); } });
        } else send();
      }
    }
  }
  function toastText({ e, r, prog }) {
    if (!r.ok) return `${r.title}: ${r.reason || $t('başarısız')}`;
    const best = e.def.daily ? $t('bugünkü en iyin') : $t('en iyin');
    return $t`${e.def.kind === 'landing' ? $t('İniş') : r.title}: ${fmtInt(r.score)} puan ${starsText(r.stars)}${prog.newBest && prog.prevBest > 0 ? $t(' · yeni rekor!') : prog.prevBest > 0 && !prog.newBest ? ` · ${best} ${fmtInt(prog.prevBest)}` : ''}`;
  }
  function streakToast(st) {
    if (batchNotes) { batchNotes.push(streakLine(st)); return; }   // (a landing: folded into its result)
    if (hud) afterDelay(() => { if (!crashing) hud.showMessage(streakLine(st), 3200); }, 3000);
  }
  function present(e, r, prog, notes = []) {
    const x = resultExtras(e, r, prog);
    x.notes = notes;
    // touch: the compact card at the top centre says it (a tap opens the result + top 10); desktop: a toast, then the
    // panel opens beside the view with the result
    if (touch) { panel.notify(r, () => panel.showResult(r, x)); return; }
    if (hud) hud.showMessage(r.ok ? $t`✓ ${r.title}: ${fmtInt(r.score)} puan ${starsText(r.stars)}${prog.newBest && prog.prevBest > 0 ? $t(' · yeni rekor!') : ''}` : `${r.title}: ${r.reason || $t('başarısız')}`, 2600);
    afterDelay(() => panel.showResult(r, x), r.ok ? 1200 : 600);
  }

  // ---- flight events ----
  if (landing && landing.onResult) {
    landing.onResult((card0, td) => {
      if (f.crashed) return;
      // a landing with assisted flight (src/ui/landing.js card.assisted) or on the autopilot (autoland): the challenges and
      // the streak as any landing; its leaderboard entries go to the "Destekli" lists
      const card = card0 && !card0.assisted && apAtTouchdown ? { ...card0, assisted: true } : card0;
      const list = batch = [], notes = batchNotes = []; asks.clear();
      try {
        if (scoring()) tracker.onLanding(card, td);
        // retention: a landing finishes a flight (streak); runway landings in a row (badge)
        const lr = noteLanding(!!(card && card.onRunway && card.stars >= 1));
        const st = noteActivity('landing');
        if (st && st.newDay) streakToast(st);
        for (const b of (lr && lr.unlocked) || []) notes.push($t`Yeni rozet: ${b.title}`);
      } finally { batch = null; batchNotes = null; }
      flushBatch(list, notes);
      // phones: after a good landing, the home-screen suggestion once the landing card has faded and no result is open
      if (touch && card && card.stars >= 2) {
        let tries = 0;
        const later = () => { if (f.crashed || tries++ > 12) return; if (landing.rolling || resultOpen()) { setTimeout(later, 2500); return; } suggestInstall({ via: 'land', mount: (n) => panel.root.appendChild(n) }); };
        setTimeout(later, 9500);
      }
    });
  }
  let closed = false;          // the scoring gate (scoring()) as of the last frame
  let apAtTouchdown = false;   // the autopilot at the (first) contact of the landing being rated: an autoland
  if (f.on) {
    f.on('touchdown', () => {   // (the landing card may have seen this contact first: then it is pending with no bounce yet)
      const p = landing && landing.debug ? landing.debug().pending : null;
      if (!p || p.bounces === 0) apAtTouchdown = !!(f.autopilot && f.autopilot.on);
    });
    f.on('ditch', (i) => {
      const d = ditchSample();
      if (i) {
        if (Number.isFinite(i.verticalSpeed)) d.fpm = Math.max(0, -i.verticalSpeed * FPM);
        if (Number.isFinite(i.pitch)) d.pitch = i.pitch;
        if (Number.isFinite(i.roll)) d.roll = i.roll;
        if (Number.isFinite(i.ias)) d.kt = i.ias / KT;
      }
      d.gear = 0; d.survived = true;
      if (!landing?.ending) { tracker.onDitch(d); return; }
      const list = batch = [], notes = batchNotes = [];
      try { tracker.onDitch(d); } finally { batch = batchNotes = null; }
      flushBatch(list, notes);
    });
  }
  function ditchSample() {
    return { fpm: Math.max(0, -lastAir.vs * FPM), pitch: lastAir.pitch, roll: lastAir.roll, kt: lastAir.ias / KT, gear: lastAir.gear, flaps: lastAir.flaps };
  }

  function showSession() {
    const last = session[session.length - 1];
    if (!last) return;
    const e = byId[last.id];
    sessionShown = results;
    panel.showResult(last, { ...resultExtras(e, last), crash: true, session: session.slice() });
  }

  // ---- the object main.js drives ----
  const api = {
    tracker, panel, entries, session,
    get tracked() { return tracked; },
    toggle() { panel.toggle(); },
    track: (id) => setTracked(id),
    /** main.js crash handler: running runs fail; the flight's results show beside the crash card (touch: after the reset). */
    onCrash(flight) {
      const before = results;
      noteLanding(false);   // retention: a crash ends the landing streak
      crashing = true;
      const d = { ...ditchSample(), survived: 'ditched' in flight ? false : undefined, water: /su/i.test(flight.crashReason || '') };      // (the flight model's own words: what the tracker is told below is in the page's language)
      let claimed = false;
      try { claimed = tracker.onCrash(flight.crashReason ? $t`Kaza: ${crashText(flight.crashReason)}` : $t('Kaza'), d); } finally { crashing = false; }
      if (claimed) {
        if (hud) hud.showMessage($t('Suya iniş başarılı!'), 2600);
        const r = session[session.length - 1];
        if (r) { const x = resultExtras(byId[r.id], r); if (touch) panel.notify(r, () => panel.showResult(r, x)); else panel.showResult(r, x); }
        return true;
      }
      // a run failed now, or results came in since the last crash view: the flight's results + top 10 of the last one
      if (results > sessionShown) { if (touch) pendingSession = true; else showSession(); }
      if (results > before) dirty = true;
      return false;
    },
    onReset() {
      tracker.onReset();
      updateCount(null);   // (a run that ends here says nothing: the tab's sign of a run goes)
      s.first = true;
      if (landing && landing.setProfile) landing.setProfile(null);
      if (pendingSession) { pendingSession = false; showSession(); }
      dirty = true;
    },
    update(dt, { paused = false } = {}) {
      const shown = shared.hudVisible !== false && !shared.mapOpen;   // (the chart's route panel is under the tab; also while paused)
      if (shown !== wasShown) panel.setVisible(wasShown = shown);
      if (paused) return;
      const p = f.position, v = f.velocity;
      s.px = s.x; s.py = s.y; s.pz = s.z;
      s.x = p.x; s.y = p.y; s.z = p.z;
      // a jump (reset, reposition) is not a flight path: no gate / bridge crossing between the two positions
      const jx = s.x - s.px, jz = s.z - s.pz, jy = s.y - s.py;
      if (jx * jx + jz * jz + jy * jy > 250 * 250) s.first = true;
      s.dt = dt; s.t += dt;
      s.agl = Number(f.agl) || 0; s.ias = Number.isFinite(f.ias) ? f.ias : Number(f.airspeed) || 0;
      s.gs = v ? Math.hypot(v.x, v.z) : 0; s.vs = Number(f.verticalSpeed) || 0;
      s.hdg = Number(f.heading) || 0; s.pitch = Number(f.pitch) || 0; s.roll = Number(f.roll) || 0; s.onGround = !!f.onGround;
      if (!f.crashed) {
        lastAir.vs = s.vs; lastAir.pitch = s.pitch; lastAir.roll = s.roll; lastAir.ias = s.ias; lastAir.gear = Number(f.gear) || 0; lastAir.flaps = Number(f.flaps) || 0;
        if (scoring()) { closed = false; tracker.update(s); }
        else {
          // a tanker or free fuel in the middle of a timed run: that run is over (the landing series goes on), it does not
          // wait with its clock and count what was flown meanwhile
          if (!closed) { closed = true; tracker.onReset(); updateCount(); dirty = true; }
          for (let i = 0; i < entries.length; i++) if (CHEER.has(entries[i].def.kind)) entries[i].update(s);
        }
        // retention: 2 minutes in the air finish a flight for the daily streak (a day counts once, in noteActivity; a page left open sees the next one)
        if (!s.onGround && (airT += dt) >= AIR_DAY_S) { airT = 0; const st = noteActivity('air'); if (st && st.newDay) streakToast(st); }
      }
      s.first = false;
      // tracked entry: markers + pointer (only while something is tracked)
      const te = tracked ? byId[tracked] : null;
      const tg = te && !f.crashed ? te.target : null;
      if (te) {
        if (markers && markers.group.visible) markers.update(dt, camera);
        panel.pointer(camera, tg, distLabel);
      }
      if ((uiT -= dt) > 0 && !dirty) return;
      uiT = 0.1;
      if (te) {
        syncMarkers();
        distLabel = tg ? fmtDist(Math.hypot(tg.x - s.x, tg.z - s.z)) : '';
      }
      if (panel.isOpen || dirty) renderViews();
      dirty = false;
    },
    debug() {
      return { tracked, t: +s.t.toFixed(1), entries: entries.map((e) => ({ id: e.id, status: e.status, runs: e.runs })), session: session.map((r) => ({ id: r.id, ok: r.ok, score: r.score, stars: r.stars, reason: r.reason })),
        markers: markers ? { visible: markers.group.visible, key: markersKey } : null, panel: panel.debug() };
    },
  };

  /** Row view models from the tracker, progress and the flight (≤ 10 Hz, only while the panel is open or after a change). */
  function renderViews() {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i], v = views[i];
      const pr = progress[pkey(e)];
      v.status = e.status; v.done = !!(pr && pr.done); v.stars = pr ? pr.stars || 0 : 0;
      v.subWarn = false;
      if (!scoring()) {
        v.sub = state.fuelUnlimited && CHEER.has(e.def.kind) ? $t('Sınırsız yakıt: geçiş kutlanır, skor kaydedilmez') : noScore();
        v.subWarn = true;
        if (v.emergency) v.canStart = { ok: false, reason: noScore() };
        continue;
      }
      if (v.emergency) v.canStart = tracker.canStart(e.id, s, f);
      if (e.status === 'run' || e.status === 'armed') v.sub = e.progress(s) || $t('Sürüyor');
      else if (v.emergency) { const c = v.canStart; v.sub = c.ok ? (pr && pr.done ? $t`Hazır · en iyin ${fmtInt(pr.best)}` : $t('Hazır: Başlat ile arızayı şimdi başlat')) : c.reason; v.subWarn = !c.ok; }
      else if (v.tracked && distLabel) v.sub = $t`Hedef ${distLabel}${e.progress(s) ? ` · ${e.progress(s)}` : ''}`;
      else if (e.def.kind === 'daily-land') v.sub = `${e.progress(s)}${pr && pr.done ? $t` · en iyin ${fmtInt(pr.best)}` : ''}`;
      else if (e.progress(s)) v.sub = e.progress(s);
      else if (pr && pr.done) v.sub = $t`En iyin ${fmtInt(pr.best)} puan`;
      else v.sub = v.trackable ? (touch ? $t('Henüz yok · takip için dokun') : $t('Henüz yok · takip için tıkla')) : $t('Henüz yok');
    }
    panel.render(views);
    for (const v of views) v.autoSelect = false;
  }

  // the menu's intent (Haftanın görevi / Günün inişi started free flight): follow that challenge now, onto its final
  const intent = shared.retentionIntent;
  shared.retentionIntent = null;
  const ie = intent && byId[intent.track];
  if (ie) {
    const v = views.find((x) => x.id === ie.id);
    if (v && v.trackable) setTracked(ie.id);
    panel.select(ie.id);
    if (intent.final) goFinal(ie.id);
    else if (hud) hud.showMessage($t`${ie.def.title}: ${touch ? $t('GÖREV') : 'Enter'} ile ayrıntılar`, 2600);
    if (!touch) panel.open();
    dirty = true;
  }

  return api;
}
