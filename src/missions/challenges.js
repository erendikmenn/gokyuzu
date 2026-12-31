// Free-flight challenges ("Serbest uçuş görevleri", CONTRACTS-SF.md §12.1): the missions' objectives, detected while the
// player flies freely — no start button, no fixed start, any fitting aircraft. Siblings of the missions: the same
// catalog data (src/missions/catalog.js), objectives (src/missions/objectives.js) and landing score; their own
// leaderboards (`ff-<id>`: free-flight runs are not comparable to mission runs) and their own progress
// (localStorage `gokyuzu.ffc`; the missions' `gokyuzu.missions` is untouched). No DOM, no three.js (Node tests); the game
// glue is src/missions/ff-runtime.js.
//
//   const tr = createChallengeTracker({ aircraft, category, ends, bridges, spanAt, isOnRunway, isWater, hooks, emit,
//                                        challenges?, catalog? })   another map: its CHALLENGES + mission catalog (loadChallengeSet)
//   tr.update(s)                 every flying frame; s = the runtime's flight sample (t, dt, x, y, z, px, py, pz, agl, gs, onGround, first, …)
//   tr.onLanding(card, td)       final landing score (src/ui/landing.js onResult)
//   tr.onDitch(d)                water landing the flight model rated survivable (fixed wing 'ditch' event)
//   tr.onCrash(reason, d)        → true when the crash was a rated ditching (no crash card); running runs fail. d.water: it touched water (the runtime
//                                knows it from the flight model's own words; reason is what the player reads)
//   tr.onReset()                 flight reset: running runs end silently
//   tr.canStart(id, s, flight)   → { ok, reason } (emergencies)   tr.start(id, s, flight) → { ok, reason }   tr.cancel(id)
//   tr.entries                   [{ def, id, board, status: 'idle'|'armed'|'run', t0, target, markers(), view(s) }]
// emit(type, entry, data): 'start' (a run began), 'done' / 'fail' (data = result), 'abort' (silently ended; data = why:
// 'time' | 'gap' | 'far' | 'landed' (timed run abandoned), 'cancel' (Vazgeç), 'reset', 'stopped' (rejected take-off)),
// 'message' (text).
// result = { id, board, title, ok, reason, score, stars, time (s from the run start | null), rows [[label, value, points]], ac, landing?,
//           day? (daily challenges), assisted? (a landing card flagged assisted: src/ui/landing.js card.assisted) }
//
// Detection (per frame only a distance check until the aircraft is near a target; objectives are allocation-free):
//   bridge    any aircraft: the bridge objective within 3 km of the Golden Gate; a pass under the deck between the
//             towers completes it (base + the objective's centre / height points); re-armed after each pass
//   gates     low-pass frames / bay-tour rings: crossing gate 1 starts the clock, all gates in order complete it (gate
//             points + a time bonus from gate 1); abandoned silently after a long gap, far away or at the run limit
//   climb     fixed wing: armed at a standstill on a runway, the clock starts when the take-off roll begins, done at
//             10,000 ft MSL (1000 + 25 per second under 120 s)
//   alcatraz  UH-60: hover 5 s over the pad (the mission's hover objective), then land on it (pad objective)
//   landing   every runway landing (landing card ≥ 1★): points × 20, the landing's stars
//   emergency explicit start ("Başlat", airborne, fitting aircraft / place): inject the failure now; land safely
//             (land objective on any runway; ditch objective; autorotation profile) → base + landing points
//   series    İniş serisi (src/missions/landing-challenges.js): `need` successful runway landings in a row (≥ 1★);
//             an off-runway / 0★ landing or a crash breaks it ('abort' broken), a flight reset keeps it
//   daily-land Günün inişi: the day's runway end (dailyLandingEnd over the map's ends ≥ 2 km that take landings);
//             a landing on it → landing points × score.landing; result.day = the Istanbul day (daily board)
import { buildMission, BRIDGES, SF_CATALOG, loadMissionCatalog } from './catalog.js';
import { createObjective } from './objectives.js';
import { FT, KT, FPM, fmtTime, fmtInt, istanbulDay } from './util.js';
import { dailyLandingEnd, endLabel, maxLandingChallengeScore, minLandingChallengeScore, landingBoardStars, DAILY_LAND_MIN_LENGTH, NO_DAILY_LANDING } from './landing-challenges.js';

import { ALL, FIXED } from './challenge-aircraft.js';
import { loadCode } from '../core/load-code.js';
import { $t } from '../i18n/index.js';
const CLIMB_FT = 10000;
const NEAR_BRIDGE = 3000;          // m: the bridge objective runs only this close to the bridge
const GATE_GAP = 150;              // s between two gates before a started run is dropped (a helicopter needs ~70 s per bay-tour leg)
const GATE_FAR = 10000;            // m from the next gate before a started run is dropped
const LEG_SPEED = 35, LEG_ROOM = 5000;   // a leg too long for these two (Boğaz turu's last: 13 km) has its time at 35 m/s (a helicopter at 70 kt) and its length + 5 km
const PAD_NEAR = 800, PAD_FAR = 1500;

const fmtFt = (ft) => fmtInt(Math.round(ft));

/** The free-flight challenges. `mission` = the sibling mission (deep link ?mission=<id>); `board` = the leaderboard id. */
export const CHALLENGES = [
  {
    id: 'bridge', kind: 'bridge', mission: 'gg-under', aircraft: ALL, title: $t('Golden Gate\'in altından geç'),
    hint: $t('Kuleler arasından, tabliyenin altından geç (tabliye ≈ 65 m). Ortadan ve 15–50 m\'den geçmek tam puan.'),
    score: { base: 1000 }, stars: [1000, 1450, 1650],
  },
  {
    id: 'low-pass', kind: 'gates', mission: 'low-pass', aircraft: ALL, title: $t('Alçak geçiş'),
    hint: $t('Körfezin ortasındaki 5 alçak kapı (deniz üstü 10–70 m). 1. kapıdan geçince süre başlar; sırayla geç.'),
    near: 1500, limit: 600, score: { par: 100, perSec: 15 }, stars: [1000, 1500, 1800],
  },
  {
    id: 'bay-tour', kind: 'gates', mission: 'bay-tour', aircraft: ALL, title: $t('Körfez turu'),
    hint: $t('Bay Köprüsü → Alcatraz → Golden Gate halkaları (≈ 2.000 / 1.500 ft). 1. halkada süre başlar.'),
    near: 1500, limit: 600, score: { par: 135, perSec: 5 }, stars: [900, 1250, 1500],
  },
  {
    id: 'climb', kind: 'climb', mission: 'climb', aircraft: FIXED, title: $t('Dik tırmanış'),
    hint: $t('Bir pistte dur ve kalkışa başla: süre tekerlekler dönünce başlar, 10.000 ft\'te biter.'),
    limit: 360, score: { base: 1000, par: 120, perSec: 25 }, stars: [1000, 2125, 2625],
  },
  {
    id: 'alcatraz', kind: 'alcatraz', mission: 'alcatraz', aircraft: ['uh60'], title: $t('Alcatraz pedi'),
    hint: $t('Alcatraz\'daki pedin üstünde 5 sn asılı kal, sonra pedin ortasına yumuşakça in.'),
    limit: 240, score: { base: 1000, landing: 8 }, stars: [1000, 1650, 2050],
  },
  {
    id: 'landing', kind: 'landing', mission: 'sfo-28r', aircraft: ALL, title: $t('En iyi iniş'),
    hint: $t('Her pist inişin puanlanır (dikey hız, merkez çizgi, temas bölgesi): en iyisi sayılır.'),
    score: { landing: 20 }, stars: 'landing',
  },
  {
    id: 'eng', kind: 'emergency', group: 'emergency', mission: 'eng-takeoff', aircraft: ['a320neo', 'b737'], title: $t('Motor arızası'),
    hint: $t('Bir motor şimdi duracak: düz uç, hızı koru, en yakın piste güvenli in.'),
    need: { agl: 400 * FT }, failure: { kind: 'engine', opts: { index: 'random' } },
    objective: { type: 'land', any: true, minStars: 1 }, limit: 900, score: { base: 1000, landing: 12 }, stars: 'landing',
    message: (o) => $t`${o.index === 1 ? $t('Sağ') : $t('Sol')} motor arızası! Düz uç, en yakın piste in.`,
  },
  {
    id: 'flameout', kind: 'emergency', group: 'emergency', mission: 'flameout', aircraft: ['f16'], title: $t('Alev sönmesi'),
    hint: $t('Motor sönecek ve yeniden yanmayacak: 200 kt ile süzül, takım için G sonra ACİL (I), bir piste in.'),
    need: { agl: 4000 * FT }, failure: { kind: 'engine', opts: { index: 0, restartable: false } },
    objective: { type: 'land', any: true, minStars: 1 }, limit: 900, score: { base: 1000, landing: 10 }, stars: 'landing',
    message: () => $t('Motor söndü: süzül ve en yakın piste in!'),
  },
  {
    id: 'ditch', kind: 'emergency', group: 'emergency', mission: 'ditch', aircraft: ['a320neo', 'b737'], title: $t('Suya mecburi iniş'),
    hint: $t('İki motor birden duracak: takım kapalı, kanatlar düz, burun hafif yukarıda körfeze kontrollü in.'),
    need: { agl: 1000 * FT, water: true }, failure: { kind: 'engineAll', opts: { restartable: false } },
    objective: { type: 'ditch' }, limit: 900, score: { base: 1000, ditch: 10 }, stars: 'ditch',
    message: () => $t('Çift motor arızası! Körfeze kontrollü suya iniş yap.'),
  },
  {
    id: 'autorot', kind: 'emergency', group: 'emergency', mission: 'autorotation', aircraft: ['uh60'], title: $t('Otorotasyon'),
    hint: $t('İki motor birden duracak: kolektifi hemen indir, 60–80 kt süzül, 25 m\'de burnu kaldır ve yumuşat.'),
    need: { agl: 500 * FT }, failure: { kind: 'engineAll', opts: {} },
    objective: { type: 'land', any: true, heli: true, minStars: 1, profile: 'autorotation' }, limit: 600,
    score: { base: 1000, landing: 10, runwayBonus: 200 }, stars: 'landing',
    message: () => $t('İki motor durdu: kolektifi indir, otorotasyon!'),
  },
];
for (const c of CHALLENGES) c.board = `ff-${c.id}`;

export const challengeById = (id) => CHALLENGES.find((c) => c.id === id) || null;
/** The challenges an aircraft can do (the panel lists only these). */
export const challengesFor = (aircraft) => CHALLENGES.filter((c) => c.aircraft.includes(aircraft));

/** The highest score a challenge can give (infra/leaderboard/build_rules.mjs: scoreMax, exact); build = its map's buildMission. */
export function maxChallengeScore(c, build = buildMission) {
  const sc = c.score || {};
  if (c.kind === 'bridge') return (sc.base || 0) + 500 + 300;
  if (c.kind === 'gates') {
    const m = build(c.mission), ms = m.score || {};
    return m.objectives[0].gates.length * ((ms.gate ?? 200) + (ms.gateAcc ?? 100)) + sc.par * sc.perSec;
  }
  if (c.kind === 'climb') return (sc.base || 0) + sc.par * sc.perSec;
  if (c.kind === 'alcatraz') return (sc.base || 0) + 300 + 400 + (sc.landing ?? 8) * 100;
  if (c.kind === 'landing') return (sc.landing ?? 20) * 100;
  if (c.kind === 'series' || c.kind === 'daily-land') return maxLandingChallengeScore(c);
  if (c.objective && c.objective.type === 'ditch') return (sc.base || 0) + (sc.ditch ?? 10) * 100;
  return (sc.base || 0) + (sc.landing ?? 10) * 100 + (sc.runwayBonus || 0);
}

/**
 * The lowest score a completed challenge gives (infra/leaderboard/build_rules.mjs: scoreMin, no margin): the points no
 * completed run can miss. Bridge / climb / emergency: the base; gates: every gate's own points (accuracy, speed and the
 * time bonus can all be 0); Alcatraz: the base + a 1★ landing on the pad (≥ 40 card points × score.landing); a landing:
 * a 1★ card (≥ 40 points). Lower-is-better boards: 0.
 */
export function minChallengeScore(c, build = buildMission) {
  const sc = c.score || {};
  if (c.lower) return 0;
  // (an emergency landing on a runway needs 1★ (minStars): ≥ 40 card points; the ditch can complete with a 0★ card)
  if (c.kind === 'emergency') return (sc.base || 0) + (c.objective && c.objective.type === 'land' && (c.objective.minStars ?? 1) >= 1 ? 40 * (sc.landing ?? 10) : 0);
  if (c.kind === 'bridge' || c.kind === 'climb') return sc.base || 0;
  if (c.kind === 'gates') {
    const m = build(c.mission), ms = { ...(m.score || {}), ...sc }, o = m.objectives[0];
    if (o.type !== 'gates') return 0;   // (an orbit: its three parts can all be 0)
    return o.gates.length * (ms.gate ?? 200);
  }
  if (c.kind === 'alcatraz') return (sc.base || 0) + 40 * (sc.landing ?? 8);
  if (c.kind === 'landing') return 40 * (sc.landing ?? 10);
  if (c.kind === 'series' || c.kind === 'daily-land') return minLandingChallengeScore(c);
  return 0;
}

// ------------------------------------------------------------------------------------------------------- progress
// per map: San Francisco `gokyuzu.ffc`, another map `gokyuzu.ffc.<id>`
const storeKey = (map) => (map && map !== 'sf' ? `gokyuzu.ffc.${map}` : 'gokyuzu.ffc');
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function readStore(map) {
  try {
    const s = JSON.parse(localStorage.getItem(storeKey(map)) || 'null');
    if (!isObj(s) || !isObj(s.e)) return { v: 1, e: {} };
    for (const k of Object.keys(s.e)) if (!isObj(s.e[k])) delete s.e[k];   // (a wrong-shaped entry threw in recordChallenge)
    return s;
  } catch { return { v: 1, e: {} }; }
}
function writeStore(s, map) { try { localStorage.setItem(storeKey(map), JSON.stringify(s)); } catch { /* private mode / Node */ } }
/** { [id]: { best, stars, runs, done, ac } } */
export function loadChallengeProgress(map) { return readStore(map).e; }
/**
 * Record a finished run → { newBest, newListBest, prevBest, prevStars }. A daily challenge's id is `<id>@YYYYMMDD` (the
 * last 14 days kept). `assisted`: the best came from an assisted landing (as: 1; the panel's "Sıralama" submits it to the
 * "Destekli" list). Stored: best / ac / as (the lifetime best, as older clients write it) and stars (the most stars ever:
 * older clients), bb = { best, stars, ac, as?, sec? } (the best run as flown, written with the first completion too,
 * 0 points included), sb (the best flown for the noted board, `sec` its time), lb = { m?, as? } (the best of each list:
 * newListBest, a result worth sending to its list). An older client (another tab) may raise best without bb: then bb is
 * stale. range ([min, max], boardScoreRange): a noted board record outside it (it would only be refused) gives way to
 * a run inside it; so does one without its aircraft to a tie that has it.
 */
export function recordChallenge(id, { ok, score, stars, ac, lv = null, assisted = false, board = null, sec = null, range = null }, map) {
  const s = readStore(map);
  if (id.includes('@') && !s.e[id]) {
    const pre = id.slice(0, id.indexOf('@') + 1);
    const days = Object.keys(s.e).filter((k) => k.startsWith(pre)).sort();
    while (days.length >= 14) delete s.e[days.shift()];
  }
  const p = s.e[id] || (s.e[id] = { best: 0, stars: 0, runs: 0, done: false });
  const prev = { prevBest: p.best || 0, prevStars: p.stars || 0 };
  const unversioned = board && !/-v\d+$/.test(board);
  const legacy = p.done && Number.isFinite(p.best) ? bestRun(p) : null;   // (the stored best before this run, as known)
  const fits = (sc) => !range || (sc >= range[0] && sc <= range[1]);
  // an unversioned board's noted best behind the lifetime best (an older tab flew higher since): the lifetime best is the
  // board's leader again — when the board can take it (its aircraft known, inside the rules) — so this run replaces it
  // only when strictly higher (a tie no longer swaps aircraft / list)
  if (unversioned && legacy && legacy.ac && fits(legacy.score) && p.sb && p.sb.b === board && legacy.score > p.sb.best) p.sb = sbOf(board, legacy);
  p.runs = (p.runs || 0) + 1;
  let newBest = false, newListBest = false;
  const T = { ...(Number.isFinite(sec) ? { sec } : {}), ...(lv ? { lv } : {}) };   // (lv: the display livery flown, for the board)
  if (ok) {
    const first = !p.done;
    // the best of this run's list; the lifetime best counts for its own list (no lb yet, an older store; or an older
    // client, still open in another tab, raised it without lb)
    const L = assisted ? 'as' : 'm', lb = { ...(p.lb || {}) };
    if (p.done && Number.isFinite(p.best)) { const BL = p.as ? 'as' : 'm'; lb[BL] = Math.max(lb[BL] ?? -Infinity, p.best); }
    newListBest = !(lb[L] >= score);
    p.lb = { ...lb, [L]: Math.max(lb[L] ?? -Infinity, score) };
    p.done = true;
    if (score > (p.best || 0) || (first && !(p.best > score))) {   // (a first completion: its record, 0 points too)
      p.best = score; p.ac = ac; newBest = score > prev.prevBest; if (assisted) p.as = 1; else delete p.as;
      p.bb = { best: score, stars: stars || 0, ac, ...(assisted ? { as: 1 } : {}), ...T };
    }
    p.stars = Math.max(p.stars || 0, stars || 0);
    // the best that may go to `board` (a retuned challenge's board `-v<n>` must not get a record flown before it)
    // (an unversioned board's first noted run starts from the stored record, so an older best, higher or equal, stays
    // offered as it was flown — when the board can take it)
    if (unversioned && !p.sb && legacy && legacy.score >= score && legacy.ac && fits(legacy.score)) p.sb = sbOf(board, legacy);
    const sbOff = p.sb && p.sb.b === board && ((!p.sb.ac && ac && score >= p.sb.best) || (!fits(p.sb.best) && fits(score)));
    if (board && (!p.sb || p.sb.b !== board || score > p.sb.best || sbOff)) p.sb = { b: board, best: score, stars: stars || 0, ac, ...(assisted ? { as: 1 } : {}), ...T };
  }
  writeStore(s, map);
  return { newBest, newListBest, ...prev };
}
/** The stored lifetime best as flown: bb when it is that run, else what an older client kept (stars unknown: null). */
function bestRun(p) {
  if (p.bb && p.bb.best === p.best) return { score: p.best, stars: p.bb.stars, ac: p.bb.ac ?? null, assisted: !!p.bb.as, lv: p.bb.lv || null, ...(Number.isFinite(p.bb.sec) ? { sec: p.bb.sec } : {}) };
  return { score: p.best, stars: null, ac: p.ac ?? null, assisted: !!p.as, lv: null };
}
const sbOf = (b, r) => ({ b, best: r.score, stars: r.stars, ac: r.ac, ...(r.assisted ? { as: 1 } : {}), ...(Number.isFinite(r.sec) ? { sec: r.sec } : {}), ...(r.lv ? { lv: r.lv } : {}) });

/**
 * The stored best a board may still receive ("Sıralama" opened later). A versioned board `…-v<n>`: only the best flown
 * for it (p.sb), never an older record. An unversioned board: the lifetime best, the higher of p.sb and the stored best
 * (an older client, still open in another tab, raises p.best without noting a board; a tie keeps p.sb, as flown), and
 * before any noted run the stored record (a 0-point completion too); sb noted for another board: nothing.
 * → { score, stars, ac, assisted, sec? } | null; stars null: not known (an older client's record: the caller rates the
 * score); sec: the run's time when stored. Only a record the board can take is chosen: one without its aircraft (it
 * would go out under the current one) or outside `range` (boardScoreRange: refused) gives way to the other.
 */
export function submittableBest(p, board, range = null) {
  if (!p || !p.done) return null;
  const ok = (r) => !!(r && r.ac && (!range || (r.score >= range[0] && r.score <= range[1])));
  const sb = p.sb && p.sb.b === board ? { score: p.sb.best, stars: p.sb.stars ?? null, ac: p.sb.ac ?? null, assisted: !!p.sb.as, lv: p.sb.lv || null, ...(Number.isFinite(p.sb.sec) ? { sec: p.sb.sec } : {}) } : null;
  if (/-v\d+$/.test(String(board || ''))) return ok(sb) ? sb : null;
  if (p.sb && !sb) return null;   // (noted for another board)
  const legacy = Number.isFinite(p.best) ? bestRun(p) : null;
  const a = ok(sb) ? sb : null, b = ok(legacy) ? legacy : null;
  return a && (!b || a.score >= b.score) ? a : b;
}

/** Key of one submission (a stored best sent from "Sıralama" or a result): progress key, board, list, score. */
export const submissionKey = (key, board, assisted, score) => `${key}|${board}|${assisted ? 'as' : 'm'}|${score}`;
/** Stars a score proves on a challenge's board (the leaderboard's thresholds: a threshold board's, a landing-rated
 *  board's card thresholds), at least 1; null: the board rates no score (lower-is-better, crosswind, ditching). */
export function boardStarsFor(def, score) {
  if (Array.isArray(def.stars)) return def.lower ? null : starsFor(def, score);
  const th = landingBoardStars(def);
  return th ? Math.min(3, Math.max(1, th.filter((t) => score >= t).length)) : null;
}
/**
 * What "Sıralama" offers for a challenge (ff-runtime showBoard): the stored best a board may receive, read from the
 * store now (another tab may have flown since), unless that very record (board, list, score) was already sent this page.
 * Stars unknown (an older client's record): the fewer of the most any run earned and what the score proves on the
 * board (a board that rates no score: 1). → { score, stars, ac, assisted, sec? } | null (sec: the run's time, so the
 * offer and that run's own result are one submission)
 */
export function boardOffer(map, key, def, board, submitted, range = null) {
  // (a record outside the board's score rules — flown under an older, looser formula — would only be refused: kept
  // local, the best one inside them offered)
  const p = loadChallengeProgress(map)[key], o = submittableBest(p, board, range);
  if (!o || submitted.has(submissionKey(key, board, o.assisted, o.score))) return null;
  if (o.stars != null) return o;
  const earned = boardStarsFor(def, o.score);   // (p.stars: the most any run earned)
  return { ...o, stars: earned == null ? 1 : Math.max(1, Math.min(p.stars || 1, earned)) };
}

/**
 * The submissions of one page (ff-runtime): confirmed ones (`add`: the server took it) and those in flight both count as
 * sent (`has`: "Sıralama" offers neither). A quiet submission (`quiet`: retention/lb.js submitQuiet → result | null)
 * that failed keeps its payload for "Sıralama" (`retry`: the stored best may not be it — an assisted run under a
 * better manual one), until a submission of it is confirmed. A failure never clears another submission's confirmation.
 * A confirmation that names the server's best on that list (`add(k, best)`: improved: false, a better one stands) counts
 * that best as confirmed too. `persist` (submissionStore): both kept across reloads — a failed record of a list it can
 * no longer beat (a tie with the stored one, the maximum) stays offered after a reload.
 */
export function createSubmissions(persist = null) {
  const done = new Set(), flying = new Map(), failed = new Map();   // failed: progress key → [{ k, o, day }]
  const fly = (k, d) => { const n = (flying.get(k) || 0) + d; if (n > 0) flying.set(k, n); else flying.delete(k); };
  // (a confirmed submission ends the retry of that record and of any failed one of the same list it beats or ties)
  const list = (k) => k.slice(0, k.lastIndexOf('|')), score = (k) => Number(k.slice(k.lastIndexOf('|') + 1));
  const beaten = (k) => { for (const d of done) if (list(d) === list(k) && score(d) >= score(k)) return true; return false; };
  const drop = (k) => {
    for (const [pk, l] of failed) {
      const m = l.filter((x) => x.k !== k && !(list(x.k) === list(k) && score(x.k) <= score(k)));
      if (m.length) failed.set(pk, m); else failed.delete(pk);
    }
  };
  const confirm = (k) => { done.add(k); drop(k); if (persist) persist.sent(k); };
  if (persist) {
    const seed = persist.load();
    for (const k of seed.done) done.add(k);
    for (const x of seed.failed) if (!beaten(x.k)) failed.set(x.pk, [...(failed.get(x.pk) || []), { k: x.k, o: x.o, day: x.day || '' }]);
  }
  return {
    has: (k) => done.has(k) || flying.has(k),
    /** k confirmed; best: the server's best on its list (its answer's best.score), when higher, confirmed as well */
    add(k, best = null) {
      confirm(k);
      if (Number.isFinite(best) && best > score(k)) confirm(`${list(k)}|${best}`);
    },
    /** pk: progress key, k: submissionKey, o: { score, stars, sec, ac, assisted } (the panel's offer), post: () => promise,
     *  day: a daily challenge's day (its retry goes to that day's board) */
    quiet(pk, k, o, post, day = '') {
      fly(k, 1);
      let p;
      try { p = Promise.resolve(post()); } catch (e) { p = Promise.reject(e); }   // (the POST starts now)
      const end = (r) => {
        fly(k, -1);
        if (r) this.add(k, r.best ? r.best.score : null);
        else if (!beaten(k)) {   // (not when a confirmed one of its list already beats or ties it)
          // one entry per record: of two failed runs with the same score, the one with more stars (the stored record's)
          const l = failed.get(pk) || [], was = l.find((x) => x.k === k);
          if (!was || (o.stars || 0) > (was.o.stars || 0)) {
            failed.set(pk, [...l.filter((x) => x !== was), { k, o, day }]);
            if (persist && o.stars >= 1) persist.failed(pk, { k, o, day });   // (not a payload never posted: lb.js sends ≥ 1★)
          }
        }
        return r || null;
      };
      return p.then(end, () => end(null));
    },
    /** A failed quiet submission of progress key pk to offer again → { k, o, day } | null; ok(x): the caller's own test
     *  (a payload kept across reloads may be of another board — a retuned challenge's old one — or outside its rules) */
    retry(pk, ok = null) { const l = failed.get(pk); return (l && l.find((x) => !this.has(x.k) && (!ok || ok(x)))) || null; },
    /** The same for any day of a daily challenge (`<id>@…`) within [minDay, maxDay] (the days the server takes: UTC
     *  yesterday … tomorrow), the latest day first → { k, o, day } | null */
    retryDaily(id, minDay = '', maxDay = '99999999', ok = null) {
      const keys = [...failed.keys()].filter((pk) => { const d = pk.slice(id.length + 1); return pk.startsWith(`${id}@`) && d >= minDay && d <= maxDay; }).sort().reverse();
      for (const pk of keys) { const x = this.retry(pk, ok); if (x) return x; }
      return null;
    },
  };
}
/**
 * createSubmissions' memory across reloads, in a map's challenge store: per progress key, `sent` ({ 'board|list': the
 * best score the server confirmed }) and `unsent` ({ 'board|list': the best failed quiet submission { k, o, day } }; a
 * tie: the one with more stars). An entry the store no longer has (a daily day dropped) is not created again.
 */
export function submissionStore(map) {
  const split = (k) => { const i = k.indexOf('|'), j = k.lastIndexOf('|'); return { pk: k.slice(0, i), bl: k.slice(i + 1, j), score: Number(k.slice(j + 1)) }; };
  const edit = (pk, fn) => { const s = readStore(map), p = s.e[pk]; if (p && fn(p) !== false) writeStore(s, map); };
  return {
    load() {
      const out = { done: [], failed: [] };
      for (const [pk, p] of Object.entries(readStore(map).e)) {
        if (isObj(p.sent)) for (const [bl, sc] of Object.entries(p.sent)) if (Number.isFinite(sc)) out.done.push(`${pk}|${bl}|${sc}`);
        if (isObj(p.unsent)) for (const x of Object.values(p.unsent)) if (isObj(x) && typeof x.k === 'string' && isObj(x.o)) out.failed.push({ pk, k: x.k, o: x.o, day: x.day || '' });
      }
      return out;
    },
    sent(k) {
      const { pk, bl, score } = split(k);
      edit(pk, (p) => {
        p.sent = { ...(isObj(p.sent) ? p.sent : {}), [bl]: Math.max(p.sent && Number.isFinite(p.sent[bl]) ? p.sent[bl] : -Infinity, score) };
        if (isObj(p.unsent) && p.unsent[bl] && split(p.unsent[bl].k).score <= score) { delete p.unsent[bl]; if (!Object.keys(p.unsent).length) delete p.unsent; }
      });
    },
    failed(pk, x) {
      const { bl, score } = split(x.k);
      edit(pk, (p) => {
        const was = isObj(p.unsent) ? p.unsent[bl] : null, ws = was ? split(was.k).score : -Infinity;
        if ((isObj(p.sent) && p.sent[bl] >= score) || ws > score || (ws === score && (was.o.stars || 0) >= (x.o.stars || 0))) return false;
        p.unsent = { ...(isObj(p.unsent) ? p.unsent : {}), [bl]: { k: x.k, o: x.o, day: x.day || '' } };
      });
    },
  };
}
/** 'YYYYMMDD' (UTC) at time ms: the days a daily board takes are UTC ones (leaderboard validate.mjs checkDay). */
export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
/** Progress key of a result: a daily challenge's day is the run's own (r.day), not the entry's day when it is read. */
export const resultKey = (e, r) => (e.def.daily ? `${e.id}@${(r && r.day) || e.day}` : e.id);
/** When a run began (the weekly board it counts for): the series' first touchdown (startedAt), else its end − its time.
 *  A series begun on Sunday and finished after Monday 00:00 counts for Sunday's week, never Monday's. */
export const runStart = (r, now = Date.now()) => new Date(Number.isFinite(r.startedAt) ? r.startedAt : now - 1000 * (Number.isFinite(r.time) ? r.time : 0));

/**
 * A map's challenge set: San Francisco's at once; another map's from src/missions/<id>/challenges.js (CHALLENGES in
 * this file's format; a bridge entry names its bridge in `bridge`, a pad entry its mission in `mission`) with its mission
 * catalog, and the module's own createChallengeTracker when it has one (its own kinds). Boards: `board`, else ff-<id>
 * (ids starting with "<map>-") / ff-<map>-<id>. Progress: per map (recordChallenge). null: no challenges (yet).
 */
export async function loadChallengeSet(map = 'sf', runways = null) {
  if (map === 'sf') return { map, challenges: CHALLENGES, catalog: SF_CATALOG, minScore: minChallengeScore, maxScore: maxChallengeScore };
  const catalog = await loadMissionCatalog(map, runways);
  if (catalog?.hasChallenges === false) return null;
  const mod = catalog && await loadCode(() => import(`./${map}/challenges.js`)).catch((e) => { console.info(`[challenges] none for ${map} yet`, e && e.message); return null; });
  if (!mod || !mod.CHALLENGES || !mod.CHALLENGES.length) return null;
  for (const c of mod.CHALLENGES) if (!c.board) c.board = c.id.startsWith(`${map}-`) ? `ff-${c.id}` : `ff-${map}-${c.id}`;
  return { map, challenges: mod.CHALLENGES, catalog, tracker: mod.createChallengeTracker || null, minScore: mod.minChallengeScore || (() => 0), maxScore: mod.maxChallengeScore };
}
/** A board's score range as the leaderboard rules have it (infra/leaderboard/build_rules.mjs scoreMin / scoreMax): the
 *  set's challenge formulas, the landing challenges' own. → [min, max] | null (no formula: not checked) */
export function boardScoreRange(set, def) {
  if (def.kind === 'series' || def.kind === 'daily-land') return [minLandingChallengeScore(def), Math.ceil(maxLandingChallengeScore(def))];
  if (!set || !set.maxScore) return null;
  return [set.minScore ? set.minScore(def) : 0, Math.ceil(set.maxScore(def))];
}

// -------------------------------------------------------------------------------------------------------- tracker
const starsFor = (def, score) => Math.min(3, Math.max(1, def.stars.filter((th) => score >= th).length));

export function createChallengeTracker(o = {}) {
  const aircraft = o.aircraft || 'f16';
  const category = o.category || 'airliner';
  const ends = o.ends || [];
  const catalog = o.catalog || SF_CATALOG;
  const map = o.map || catalog.map || 'sf';
  const bridges = o.bridges || catalog.BRIDGES || BRIDGES;
  const isOnRunway = o.isOnRunway || (() => false);
  const isWater = o.isWater || (() => false);
  const hooks = o.hooks || {};         // inject(kind, opts) → bool, clearFailure(kind), suspendRandom(on)
  const emit = o.emit || (() => {});
  const env = (score) => ({ ends, bridges, score, cat: category, spanAt: o.spanAt || null });
  // runway ends closed to landings (departure-only runways, e.g. LTFM 09/27): no best-landing entry, no pointer target
  const closedEnds = new Set(ends.filter((x) => x.landing === false).map((x) => x.name));

  function base(def) {
    return {
      def, id: def.id, board: def.board, status: 'idle', t0: 0, runs: 0, last: null,
      get target() { return null; },
      markers: () => null,
      update() {}, onLanding() {}, onDitch() {}, crash() { return false; }, reset() {},
      progress: () => '',
    };
  }
  function finish(e, ok, { score = 0, stars = 0, time = null, rows = [], reason = '', landing = null, assisted = !!(landing && landing.assisted), startedAt = null, day = null } = {}) {
    e.status = 'idle';
    const r = { id: e.id, board: e.board, title: e.def.title, ok, reason, score: ok ? Math.round(score) : 0, stars: ok ? stars : 0, time, rows, ac: aircraft, landing };
    if (e.def.daily) r.day = day || e.day || istanbulDay();
    if (Number.isFinite(startedAt)) r.startedAt = startedAt;   // (wall clock: a series spans landings, its time is null)
    if (assisted) r.assisted = true;   // a landing with assisted flight / the autopilot (card.assisted): the "Destekli" lists
    e.last = r;
    emit(ok ? 'done' : 'fail', e, r);
    return r;
  }
  const say = (e, obj) => { if (obj.message) { const m = obj.message; obj.message = null; emit('message', e, m); } };

  // ---- Golden Gate: under the deck between the towers ----
  function bridgeEntry(def) {
    const e = base(def);
    const bridge = def.bridge || 'golden_gate', b = bridges[bridge];
    const obj = createObjective({ type: 'bridge', bridge, label: def.title }, env(def.score));
    obj.start();
    let cool = 0;
    Object.defineProperty(e, 'target', { get: () => obj.target });
    e.obj = obj;
    e.update = (s) => {
      if (cool > 0) { cool -= s.dt; return; }
      const dx = s.x - b.x, dz = s.z - b.z;
      if (dx * dx + dz * dz > NEAR_BRIDGE * NEAR_BRIDGE) return;
      obj.update(s);
      if (obj.status === 'done') {
        obj.message = null;
        const bs = def.score.base || 0;
        const score = bs + obj.points;
        finish(e, true, { score, stars: starsFor(def, score), rows: [[$t('Köprünün altından geçiş'), '', bs], ...obj.parts] });
        e.runs++;
        obj.start(); cool = 2;
        return;
      }
      say(e, obj);
    };
    e.reset = () => { obj.start(); cool = 0; };
    e.markers = () => ({ type: 'bridge', bridge: b });
    e.progress = () => '';
    return e;
  }

  // ---- gates / rings: gate 1 starts the clock ----
  function gatesEntry(def) {
    const e = base(def);
    const m = catalog.buildMission(def.mission);
    const od = m.objectives[0];
    const sc = { ...(m.score || {}), ...def.score };
    const obj = createObjective(od, env(sc));
    obj.orient(m.start.x, m.start.z);
    obj.start();
    const n = obj.gates.length;
    let lastT = 0;
    e.obj = obj; e.gates = obj.gates; e.shape = od.shape;
    Object.defineProperty(e, 'target', { get: () => obj.target });
    Object.defineProperty(e, 'index', { get: () => obj.index });
    const drop = (why) => { e.status = 'idle'; obj.start(); emit('abort', e, why); };
    e.update = (s) => {
      if (e.status === 'idle') {
        const g = obj.gates[0], dx = s.x - g.x, dz = s.z - g.z;
        if (dx * dx + dz * dz > def.near * def.near) return;
        obj.update(s);
        say(e, obj);
        if (obj.index >= 1) {
          obj.message = null;
          e.status = 'run'; e.t0 = s.t; lastT = s.t; e.runs++;
          emit('start', e, null);
          emit('message', e, $t`${def.title}: süre başladı · 1/${n}`);
        }
        return;
      }
      const el = s.t - e.t0;
      e.lastT = el;
      const g = obj.gates[obj.index], g0 = obj.gates[obj.index - 1] || g, dx = s.x - g.x, dz = s.z - g.z;   // (a circle left and begun again: at its first gate)
      const leg = Math.hypot(g.x - g0.x, g.z - g0.z), far = Math.max(GATE_FAR, leg + LEG_ROOM);
      if (el > def.limit) { drop('time'); return; }
      if (s.t - lastT > Math.max(GATE_GAP, leg / LEG_SPEED)) { drop('gap'); return; }
      if (dx * dx + dz * dz > far * far) { drop('far'); return; }
      const i0 = obj.index;
      obj.update(s);
      if (obj.index !== i0) lastT = s.t;
      if (obj.status === 'done') {
        obj.message = null;
        const bonus = Math.round(Math.max(0, sc.par - el) * sc.perSec);
        const score = obj.points + bonus;
        finish(e, true, { score, stars: starsFor(def, score), time: el, rows: [...obj.parts, [$t('Süre (1. kapıdan)'), fmtTime(el), bonus]] });
        obj.start();
        return;
      }
      say(e, obj);
    };
    e.crash = (reason) => { if (e.status !== 'run') return false; finish(e, false, { reason, time: e.lastT }); obj.start(); return true; };
    e.reset = () => { e.status = 'idle'; obj.start(); };
    e.markers = () => ({ type: 'gates', shape: od.shape, gates: obj.gates, index: obj.index });
    e.progress = (s) => (e.status === 'run' ? `${obj.index}/${n} · ${fmtTime(s.t - e.t0)}` : '');
    return e;
  }

  // ---- climb: take-off roll → 10,000 ft ----
  function climbEntry(def) {
    const e = base(def);
    const obj = createObjective({ type: 'altitude', min: CLIMB_FT * FT, label: def.title }, env(def.score));
    obj.start();
    let air = 0, armT = 0, lastY = 0;
    e.obj = obj;
    const drop = (why) => { e.status = 'idle'; obj.start(); emit('abort', e, why); };
    e.update = (s) => {
      lastY = s.y;
      if (e.status === 'run') {
        const el = s.t - e.t0;
        e.lastT = el;
        if (!s.onGround) air += s.dt;
        else if (air > 3) { drop('landed'); return; }
        else if (s.gs < 1) { e.status = 'armed'; obj.start(); emit('abort', e, 'stopped'); return; }   // rejected take-off, a hop or none
        obj.update(s);
        if (obj.status === 'done') {
          const sc = def.score;
          const bonus = Math.round(Math.max(0, sc.par - el) * sc.perSec);
          const score = sc.base + bonus;
          finish(e, true, { score, stars: starsFor(def, score), time: el, rows: [[$t`${fmtFt(CLIMB_FT)} ft'e tırmanış`, '', sc.base], [$t('Süre (kalkış koşusundan)'), fmtTime(el), bonus]] });
          obj.start();
        } else if (el > def.limit) drop('time');
        return;
      }
      if (!s.onGround) { e.status = 'idle'; return; }
      if (e.status === 'idle') {
        // armed at a standstill on a runway (the runway lookup at most 4× a second, only while slow on the ground)
        if (s.gs < 2 && (armT -= s.dt) <= 0) { armT = 0.25; if (isOnRunway(s.x, s.z)) e.status = 'armed'; }
        return;
      }
      if (s.gs >= 3) {   // armed → the take-off roll begins
        if (isOnRunway(s.x, s.z)) { e.status = 'run'; e.t0 = s.t; air = 0; obj.start(); e.runs++; emit('start', e, null); }
        else e.status = 'idle';
      }
    };
    e.crash = (reason) => { if (e.status === 'armed') e.status = 'idle'; if (e.status !== 'run') return false; finish(e, false, { reason, time: e.lastT }); obj.start(); return true; };
    e.reset = () => { e.status = 'idle'; obj.start(); armT = 0; };
    e.progress = (s) => (e.status === 'run' ? `${fmtTime(s.t - e.t0)} · ${fmtFt(Math.round(Math.max(0, lastY) / FT / 100) * 100)} / ${fmtFt(CLIMB_FT)} ft`
      : e.status === 'armed' ? $t('Hazır: kalkış koşusuna başla') : '');
    return e;
  }

  // ---- Alcatraz: hover over the pad, then land on it (UH-60) ----
  function alcatrazEntry(def) {
    const e = base(def);
    const m = catalog.buildMission(def.mission || 'alcatraz');
    const hd = m.objectives.find((x) => x.type === 'hover'), pd = m.objectives.find((x) => x.type === 'pad');
    const hover = createObjective(hd, env(def.score)), pad = createObjective(pd, env(def.score));
    hover.start(); pad.start();
    e.hover = hover; e.pad = pad; e.padDef = pd;
    Object.defineProperty(e, 'target', { get: () => (e.status === 'run' ? pad.target : hover.target) });
    const drop = (why) => { e.status = 'idle'; hover.start(); pad.start(); emit('abort', e, why); };
    e.update = (s) => {
      const dx = s.x - hd.x, dz = s.z - hd.z, d2 = dx * dx + dz * dz;
      if (e.status === 'idle') {
        if (d2 > PAD_NEAR * PAD_NEAR) { if (hover.held > 0) hover.start(); return; }
        hover.update(s);
        if (hover.status === 'done') {
          hover.message = null;
          e.status = 'run'; e.t0 = s.t; e.runs++; pad.start();
          emit('start', e, null);
          emit('message', e, $t('Güzel hover! Şimdi pedin ortasına dikey in.'));
        }
        return;
      }
      if (d2 > PAD_FAR * PAD_FAR || s.t - e.t0 > def.limit) { drop(d2 > PAD_FAR * PAD_FAR ? 'far' : 'time'); return; }
      const out = pad.out; pad.update(s); if (out) judge(out.card);      // (touched beside the pad and slid onto it)
    };
    e.onLanding = (card, td) => {
      if (e.status !== 'run') {
        if (Math.hypot(td.x - hd.x, td.z - hd.z) < 60) { hover.onLanding(card, td); say(e, hover); }
        return;
      }
      pad.onLanding(card, td); if (!judge(card)) say(e, pad);
    };
    /** → true: the pad's landing is over, one way or the other */
    const judge = (card) => {
      if (pad.status === 'done') {
        const bs = def.score.base || 0;
        const score = bs + hover.points + pad.points;
        finish(e, true, { score, stars: starsFor(def, score), time: null, rows: [[$t('Pede iniş'), '', bs], ...hover.parts, ...pad.parts], landing: card });
        hover.start(); pad.start();
      } else if (pad.status === 'fail') {
        finish(e, false, { reason: pad.failReason });
        hover.start(); pad.start();
      } else return false;
      return true;
    };
    e.crash = (reason) => { if (e.status !== 'run') { hover.start(); return false; } finish(e, false, { reason }); hover.start(); pad.start(); return true; };
    e.reset = () => { e.status = 'idle'; hover.start(); pad.start(); };
    e.markers = () => ({ type: 'pad', x: pd.x, y: pd.y, z: pd.z, r: pd.r });
    e.progress = () => (e.status === 'run' ? $t('Şimdi pede in') : hover.held > 0 ? $t`Asılı kal: ${hover.progress}` : '');
    return e;
  }

  // ---- best landing: every runway landing ----
  function landingEntry(def) {
    const e = base(def);
    const obj = createObjective({ type: 'land', any: true, minStars: 1, label: def.title }, env(def.score));
    e.onLanding = (card, td) => {
      if (!card || !card.onRunway || card.stars < 1 || closedEnds.has(card.runway)) return;
      obj.start();
      obj.onLanding(card, td);
      obj.message = null;
      if (obj.status === 'done') { e.runs++; finish(e, true, { score: obj.points, stars: card.stars, rows: obj.parts, landing: card }); }
    };
    return e;
  }

  // ---- emergencies: explicit start ----
  function emergencyEntry(def) {
    const e = base(def);
    let obj = null, kindOn = null;
    Object.defineProperty(e, 'target', { get: () => (obj && e.status === 'run' ? obj.target : null) });
    e.targetEnd = null;
    const end = () => {
      e.status = 'idle';
      if (kindOn && hooks.clearFailure) { try { hooks.clearFailure(kindOn); } catch { /* ignore */ } }
      if (hooks.suspendRandom) hooks.suspendRandom(false);
      kindOn = null;
    };
    const check = () => {
      if (!obj) return;
      if (obj.status === 'done') {
        const bs = def.score.base || 0;
        const score = bs + obj.points;
        const stars = obj.ditch ? obj.ditch.stars : obj.landing ? obj.landing.stars : 1;
        end();
        finish(e, true, { score, stars: Math.max(1, stars), time: e.lastT, rows: [[$t('Güvenli iniş'), '', bs], ...obj.parts], landing: obj.landing || null });
        obj = null;
      } else if (obj.status === 'fail') {
        const reason = obj.failReason;
        end();
        finish(e, false, { reason, time: e.lastT });
        obj = null;
      } else say(e, obj);
    };
    e.canStart = (s, flight) => {
      if (e.status === 'run') return { ok: false, running: true, reason: $t('Sürüyor') };
      if (entries.some((x) => x !== e && x.def.kind === 'emergency' && x.status === 'run')) return { ok: false, reason: $t('Önce süren acil durumu bitir') };
      if (flight && (flight.crashed || flight.ditched)) return { ok: false, reason: $t('Önce yeniden başla') };
      if (!s || s.onGround || s.agl < 15) return { ok: false, reason: $t('Önce havalan') };
      const need = def.need || {};
      if (need.agl && s.agl < need.agl) return { ok: false, reason: $t`En az ${fmtFt(Math.round(need.agl / FT / 100) * 100)} ft yükseklikte başlat` };
      if (need.water && !isWater(s.x, s.z)) return { ok: false, reason: need.waterText || $t('Körfezin (suyun) üstündeyken başlat') };
      if (flight && flight.failures && flight.failures.active && flight.failures.active.size) return { ok: false, reason: $t('Zaten bir arıza var') };
      return { ok: true, reason: '' };
    };
    e.start = (s, flight) => {
      const c = e.canStart(s, flight);
      if (!c.ok) return c;
      let target = null;
      if (def.objective.type === 'land') {   // the nearest runway end: pointer / marker target
        let best = Infinity;
        for (const x of ends) {
          if (x.landing === false) continue;             // (departure-only runway ends are no landing target)
          const d = Math.hypot((x.aimX ?? x.x) - s.x, (x.aimZ ?? x.z) - s.z);
          if (d < best) { best = d; target = x; }
        }
      }
      e.targetEnd = target;
      obj = createObjective({ ...def.objective, target: target ? target.name : undefined, label: def.title }, env(def.score));
      obj.start();
      const opts = { ...def.failure.opts };
      if (opts.index === 'random') opts.index = Math.random() < 0.5 ? 0 : 1;
      if (hooks.suspendRandom) hooks.suspendRandom(true);
      const ok = hooks.inject ? hooks.inject(def.failure.kind, opts) : false;
      if (!ok) { if (hooks.suspendRandom) hooks.suspendRandom(false); obj = null; return { ok: false, reason: $t('Bu uçakta bu arıza yok') }; }
      kindOn = def.failure.kind;
      e.status = 'run'; e.t0 = s.t; e.lastT = 0; e.runs++;
      emit('start', e, null);
      emit('message', e, def.message ? def.message(opts) : def.title);
      return { ok: true, reason: '' };
    };
    e.cancel = () => { if (e.status !== 'run') return; end(); obj = null; emit('abort', e, 'cancel'); };
    e.update = (s) => {
      if (e.status !== 'run') return;
      e.lastT = s.t - e.t0;
      if (e.lastT > def.limit) { end(); obj = null; finish(e, false, { reason: $t('Süre doldu'), time: e.lastT }); }
    };
    e.onLanding = (card, td) => { if (e.status === 'run' && obj) { obj.onLanding(card, td); check(); } };
    e.onDitch = (d) => {
      if (e.status !== 'run' || !obj) return;
      if (obj.def.type === 'ditch') { obj.onDitch(d); check(); } else { end(); obj = null; finish(e, false, { reason: $t('Suya indin'), time: e.lastT }); }
    };
    e.crash = (reason, d) => {
      if (e.status !== 'run') return false;
      // a water contact during the ditching: the objective says why (or rates it, for a model without ditching)
      if (obj && obj.def.type === 'ditch' && d && (d.water ?? /su/i.test(reason || ''))) {
        obj.onDitch(d);
        if (obj.status === 'done') { check(); return 'claimed'; }
      }
      if (obj && obj.status === 'fail') { check(); return true; }
      end(); obj = null;
      finish(e, false, { reason, time: e.lastT });
      return true;
    };
    e.reset = () => { if (e.status === 'run') { end(); obj = null; emit('abort', e, 'reset'); } };
    e.markers = () => {
      if (e.status !== 'run' || !e.targetEnd) return null;
      return { type: 'runway', end: e.targetEnd, heli: category === 'helicopter' };
    };
    e.progress = (s) => (e.status === 'run' ? $t`Sürüyor · ${fmtTime(s.t - e.t0)}${e.targetEnd ? $t` · en yakın pist ${e.targetEnd.name.replace(/^K/, '')}` : ''}` : '');
    return e;
  }

  // ---- İniş serisi: `need` successful runway landings in a row ----
  function seriesEntry(def) {
    const e = base(def);
    const need = def.need || 3, k = (def.score && def.score.landing) || 10;
    let run = [], t0Wall = 0;
    const broken = (why) => { run = []; e.status = 'idle'; emit('abort', e, why); };
    e.onLanding = (card) => {
      if (!card) return;
      const ok = card.onRunway && card.stars >= 1 && !closedEnds.has(card.runway);
      if (!ok) {
        if (run.length) { emit('message', e, $t`${def.title} bozuldu: ${!card.onRunway ? $t('pist dışı iniş') : closedEnds.has(card.runway) ? $t('bu pist yalnız kalkışa açık') : $t('en az 1 yıldız gerekli')}`); broken('broken'); }
        return;
      }
      run.push(card);
      if (run.length === 1) { e.status = 'run'; e.t0 = 0; e.runs++; t0Wall = Number.isFinite(card.at) ? card.at : Date.now(); emit('start', e, null); }
      if (run.length < need) { emit('message', e, `${def.title}: ${run.length}/${need}`); return; }
      const rows = run.map((c, i) => [$t`${i + 1}. iniş${c.runway ? ` · ${c.runway.replace(/^K/, '')}` : ''}`, `${'★'.repeat(c.stars)} ${c.points}/100`, c.points * k]);
      const score = run.reduce((a, c) => a + c.points, 0) * k;
      const stars = Math.min(...run.map((c) => c.stars));
      const assisted = run.some((c) => c.assisted);
      run = [];
      finish(e, true, { score, stars, rows, assisted, startedAt: t0Wall });
    };
    e.crash = () => { if (run.length) broken('broken'); return false; };
    e.reset = () => {};   // land, R, land again: the series goes on
    e.progress = () => (run.length ? $t`${run.length}/${need} iniş` : '');
    Object.defineProperty(e, 'count', { get: () => run.length });
    return e;
  }

  // ---- Günün inişi: the day's runway end ----
  function dailyLandEntry(def) {
    const e = base(def);
    const names = [...new Set(ends.filter((x) => x.landing !== false && (x.length || 0) >= DAILY_LAND_MIN_LENGTH && !NO_DAILY_LANDING.includes(x.name)).map((x) => x.name))].sort();
    let day = null, end = null;
    const tgt = { x: 0, y: 0, z: 0 };
    const endOf = (d) => ends.find((x) => x.name === dailyLandingEnd(names, d, map)) || null;
    const refresh = () => {
      const d = istanbulDay();
      if (d === day) return;
      day = d;
      const nm = dailyLandingEnd(names, d, map);
      end = ends.find((x) => x.name === nm) || null;
      if (end) { tgt.x = end.aimX ?? end.x; tgt.z = end.aimZ ?? end.z; tgt.y = end.elevation || 0; }
    };
    refresh();
    Object.defineProperty(e, 'day', { get: () => { refresh(); return day; } });
    Object.defineProperty(e, 'targetEnd', { get: () => { refresh(); return end; } });
    Object.defineProperty(e, 'target', { get: () => { refresh(); return end ? tgt : null; } });
    e.onLanding = (card, td) => {
      refresh();
      // (the day of the first contact: a touchdown at 23:59:59 whose card is rated after midnight is that day's landing)
      const tdDay = card && Number.isFinite(card.at) ? istanbulDay(new Date(card.at)) : day;
      const dEnd = tdDay === day ? end : endOf(tdDay);
      if (!card || !dEnd || !card.onRunway) return;
      if (card.runway !== dEnd.name && tdDay !== day) return;   // (yesterday's touchdown on another runway: no hint about today's)
      if (card.runway !== dEnd.name) { emit('message', e, $t`Günün inişi bugün ${endLabel(end ? end.name : dEnd.name)} pistinde`); return; }
      if (card.stars < 1) { emit('message', e, $t('Günün inişi: en az 1 yıldız gerekli')); return; }
      const obj = createObjective({ type: 'land', any: true, minStars: 1, label: def.title }, env(def.score));
      obj.start();
      obj.onLanding(card, td);
      obj.message = null;
      if (obj.status === 'done') { e.runs++; finish(e, true, { score: obj.points, stars: card.stars, rows: [[$t`Pist ${endLabel(dEnd.name)}`, '', 0], ...obj.parts], landing: card, day: tdDay }); }
    };
    e.markers = () => { refresh(); return end ? { type: 'runway', end, heli: category === 'helicopter' } : null; };
    e.progress = () => { refresh(); return end ? $t`Bugün: ${endLabel(end.name)}` : ''; };
    return e;
  }

  const MAKE = { bridge: bridgeEntry, gates: gatesEntry, climb: climbEntry, alcatraz: alcatrazEntry, landing: landingEntry, emergency: emergencyEntry, series: seriesEntry, 'daily-land': dailyLandEntry };
  const entries = (o.challenges ? o.challenges.filter((c) => c.aircraft.includes(aircraft)) : challengesFor(aircraft)).map((def) => MAKE[def.kind](def));
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));

  return {
    entries, byId, aircraft, category,
    update(s) { for (let i = 0; i < entries.length; i++) entries[i].update(s); },
    onLanding(card, td) {
      // emergencies first: their result is the one shown for this landing (the landing entry still records it)
      for (const e of entries) if (e.def.kind === 'emergency') e.onLanding(card, td);
      for (const e of entries) if (e.def.kind !== 'emergency') e.onLanding(card, td);
    },
    onDitch(d) { for (const e of entries) e.onDitch(d); },
    /** A crash: running runs fail. → true when a ditching emergency rated the water contact a success (no crash). */
    onCrash(reason = $t('Kaza'), d = null) {
      let claimed = false;
      for (const e of entries) { const r = e.crash(reason, d); if (r === 'claimed') claimed = true; }
      return claimed;
    },
    onReset() { for (const e of entries) e.reset(); },
    canStart(id, s, flight) { const e = byId[id]; return e && e.canStart ? e.canStart(s, flight) : { ok: false, reason: '' }; },
    start(id, s, flight) { const e = byId[id]; return e && e.start ? e.start(s, flight) : { ok: false, reason: '' }; },
    cancel(id) { const e = byId[id]; if (e && e.cancel) e.cancel(); },
    running() { return entries.filter((e) => e.status === 'run'); },
  };
}

/** ft/min and kt helpers for the runtime's ditching sample (the same numbers the mission runtime uses). */
export { FPM, KT };
