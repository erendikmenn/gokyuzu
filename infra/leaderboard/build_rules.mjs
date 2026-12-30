// Plausibility rules for the leaderboard Lambda, derived from the missions catalog (src/missions/catalog.js, owned by
// the missions agent). Writes infra/leaderboard/lambda/rules.json; infra/leaderboard/setup.py runs this before every
// upload, so a new or changed mission only needs `setup.py <target> --code`.
//
// Per mission: the only allowed aircraft, the highest score the scoring can give (base + the full time bonus + every
// objective's maximum, over the default and 120 daily variations, +10 % margin), the time limit (+60 s), the star
// thresholds (a submission may not claim more stars than its score earns; landing/ditch missions rate the touchdown
// instead) and at least one star (only completed runs are submitted). Unknown mission ids are refused (strict).
// A retuned mission (def.v / challenge v) gets the board `<id>-v<n>`; its old board keeps an `archived` rule: readable,
// no new entries.
// Free-flight challenges (src/missions/challenges.js) get their own boards `ff-<id>` (not comparable to the missions:
// any start, every fitting aircraft): the challenge's aircraft, its lowest score (minChallengeScore: the points every
// completed run gets, no margin) and highest (maxChallengeScore, exact: no daily variations), its run limit (+60 s; no limit: the default) and star thresholds;
// no daily boards. Landing missions (stars: 'landing') get the thresholds their touchdown card implies (starList).
// Maps: San Francisco (src/missions/catalog.js + challenges.js) and İstanbul (src/missions/ist/catalog.js +
// challenges.js: missions `ist-<name>`, boards `ff-ist-<name>`), one rules file for both.
// Landing challenges on every map (src/missions/landing-challenges.js): İniş serisi `ff-land-series` / `ff-ist-land-series`
// and Günün inişi `ff-daily-land` / `ff-ist-daily-land` (daily boards only). Weekly boards `w-<yyyyww>-<board>` of any
// board above (src/retention/weekly.js) are enabled by `weekly` (read back 8 weeks, expire 35 days after their week);
// assisted boards `as-<board>` / `w-<yyyyww>-as-<board>` (the "Destekli" list, src/retention/boards.js) by `assisted`.
//   node infra/leaderboard/build_rules.mjs
import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { missionMaxScore } from '../../src/missions/score-max.js';
import { landingBoardStars } from '../../src/missions/landing-challenges.js';
import { ALL as AIRCRAFT } from '../../src/missions/challenge-aircraft.js';

const OUT = new URL('./lambda/rules.json', import.meta.url);
// display liveries a score may name (its optional `lv`, shown instead of the aircraft on the board): the published ones,
// blender/aircraft/<aircraft>/liveries/<name>.py (ASSETS-LICENSE.md "Display-team liveries")
const LIVERIES = {};
for (const ac of AIRCRAFT) {
  let names = [];
  try { names = readdirSync(new URL(`../../blender/aircraft/${ac}/liveries/`, import.meta.url)).filter((f) => /^[a-z0-9_]+\.py$/.test(f) && f !== '__init__.py').map((f) => f.slice(0, -3)).sort(); } catch { /* none */ }
  if (names.length) LIVERIES[ac] = names;
}

// the most points a mission can give (src/missions/score-max.js, also used by the challenge links)
const maxScore = (m, warn) => missionMaxScore(m, warn);

// A landing mission (stars: 'landing') rates the touchdown: its card's 1★ / 2★ / 3★ need 40 / 70 / 90 card points,
// worth score.landing each (src/missions/landing-score.js), so a claim needs at least that score. 1★ only when the
// landing must earn a star to count (a pad always; a runway with minStars ≥ 1), else 0 (runtime: at least 1★).
// A crosswind mission (score.xw) scores its own rows: no thresholds.
function starList(m) {
  if (Array.isArray(m.stars)) return m.stars;
  if (m.stars !== 'landing') return null;
  const sc = m.score || {}, o = (m.objectives || []).find((x) => x.type === 'land' || x.type === 'pad');
  if (!o || sc.xw) return null;
  const k = sc.landing ?? (o.type === 'pad' ? 8 : 10), b = sc.base || 0;
  const one = o.type === 'pad' || (o.minStars ?? 1) >= 1;
  return [one ? b + 40 * k : 0, b + 70 * k, b + 90 * k];
}

// A free-flight landing (kind 'landing') or runway emergency (a land objective that needs 1★) rates its card the same
// way: [40, 70, 90] × score.landing (+ base). The ditch keeps no thresholds (its runway fallback may score a 0★ card).
// (src/missions/landing-challenges.js landingBoardStars: the client offers stored records by the same thresholds)
const ffLandingStars = (c) => (c.stars === 'landing' && c.kind !== 'series' && c.kind !== 'daily-land' ? landingBoardStars(c) : null);

const warnings = new Set();
/** A catalog that does not load: rules without it would have the server refuse every score of its boards. The old file stays, setup.py stops here. */
function broken(why) { console.error(`build_rules: ${why}; ${OUT.pathname} is left as it was, nothing is sent`); process.exit(1); }
const missions = {};
const DAY0 = Date.UTC(2026, 8, 1);
const counts = [];
/** Rules of one map's catalog (+ free-flight challenges): missions and ff- boards into `missions`. */
async function addMap(name, mapId, catalogPath, challengesPath) {
  let catalog;
  try {
    catalog = await import(catalogPath);
  } catch (e) {
    return broken(`${catalogPath} not usable (${e.message})`);
  }
  const { MISSIONS, buildMission } = catalog;
  for (const def of MISSIONS) {
    const board = def.v ? `${def.id}-v${def.v}` : def.id;   // (a retuned mission: its new board; the old one gets no rule → archive)
    if (missions[board]) { warnings.add(`${board}: duplicate mission id (${name})`); continue; }
    let max = 0, limit = 0;
    const variants = [buildMission(def.id)];
    for (let i = 0; i < 120; i++) variants.push(buildMission(def.id, new Date(DAY0 + i * 86400e3).toISOString().slice(0, 10).replace(/-/g, '')));
    for (const m of variants) {
      max = Math.max(max, maxScore(m, (w) => warnings.add(w)));
      limit = Math.max(limit, m.limit || 0);
    }
    // star thresholds: the lowest of every variant (the daily variations scale them, e.g. climb at 12,000 ft:
    // [1000, 1750, 2350] against the plain mission's [1000, 2125, 2625]; the plain mission's alone refused their stars)
    const lists = variants.map(starList).filter((x) => Array.isArray(x) && x.length === 3);
    const stars = lists.length === variants.length ? [0, 1, 2].map((i) => Math.min(...lists.map((x) => x[i]))) : variants[0].stars;
    missions[board] = {
      aircraft: AIRCRAFT.includes(def.aircraft) ? [def.aircraft] : AIRCRAFT,
      scoreMin: 0, scoreMax: Math.ceil(max * 1.1), secMin: 3, secMax: limit ? limit + 60 : 7200, starsMin: 1,
      ...(Array.isArray(stars) && stars.length === 3 ? { stars } : {}),
      daily: typeof def.daily === 'function',
    };
    // the old board of a retuned mission: still readable, no new entries (validate.mjs checkScore: 'archived')
    if (def.v && !missions[def.id]) missions[def.id] = { ...missions[board], archived: true };
  }
  // free-flight challenges: boards ff-<id>
  let challenges = [];
  try {
    const ch = await import(challengesPath);
    challenges = ch.CHALLENGES;
    for (const c of challenges) {
      if (missions[c.board]) { warnings.add(`${c.board}: clashes with a mission id or another board`); continue; }
      const stars = Array.isArray(c.stars) && c.stars.length === 3 ? (c.lower ? c.stars : [0, c.stars[1], c.stars[2]]) : ffLandingStars(c);
      missions[c.board] = {
        aircraft: c.aircraft.filter((a) => AIRCRAFT.includes(a)),
        // (the exact maximum: the free-flight formulas have no daily variations to cover)
        scoreMin: ch.minChallengeScore ? ch.minChallengeScore(c) : 0, scoreMax: Math.ceil(ch.maxChallengeScore(c)), secMin: 1, secMax: c.limit ? c.limit + 60 : 7200, starsMin: 1,
        // (the first star at 0: the tracker gives every completed run at least 1★, whatever its score; the 2★ / 3★
        // thresholds still bound the claimed stars; a landing / runway emergency: its card's, as starList)
        ...(stars ? { stars } : {}),
        daily: false,
      };
      // (a versioned board `ff-<id>-v<n>`: the old `ff-<id>` stays readable, archived)
      const old = c.v ? c.board.replace(/-v\d+$/, '') : null;
      if (old && !missions[old]) missions[old] = { ...missions[c.board], archived: true };
    }
  } catch (e) {
    return broken(`${challengesPath} not usable (${e.message})`);
  }
  // landing challenges (every map): İniş serisi, Günün inişi (daily boards only)
  let landing = [];
  try {
    const lc = await import('../../src/missions/landing-challenges.js');
    landing = lc.landingChallenges(mapId);
    for (const c of landing) {
      if (missions[c.board]) { warnings.add(`${c.board}: clashes with a mission id or another board`); continue; }
      const stars = lc.landingChallengeStars(c);
      missions[c.board] = {
        aircraft: c.aircraft.filter((a) => AIRCRAFT.includes(a)),
        scoreMin: lc.minLandingChallengeScore(c), scoreMax: Math.ceil(lc.maxLandingChallengeScore(c)), secMin: 1, secMax: 7200, starsMin: 1,
        ...(stars ? { stars } : {}),
        daily: !!c.daily, ...(c.daily ? { dailyOnly: true } : {}),
      };
    }
  } catch (e) {
    return broken(`landing challenges of ${name} not usable (${e.message})`);
  }
  counts.push(`${name}: ${MISSIONS.length} missions + ${challenges.length + landing.length} free-flight boards`);
}
await addMap('San Francisco', 'sf', '../../src/missions/catalog.js', '../../src/missions/challenges.js');
await addMap('İstanbul', 'ist', '../../src/missions/ist/catalog.js', '../../src/missions/ist/challenges.js');
const rules = {
  source: `${counts.join('; ')} (src/missions/catalog.js, challenges.js, landing-challenges.js, ist/catalog.js, ist/challenges.js) via infra/leaderboard/build_rules.mjs`,
  strict: true,
  aircraft: AIRCRAFT,
  liveries: LIVERIES,
  default: { scoreMin: 0, scoreMax: 100000, secMin: 1, secMax: 7200 },
  weekly: { back: 8, ttlDays: 35 },
  assisted: true,
  missions,
  test: ['selftest'],
};
const text = `${JSON.stringify(rules, null, 1)}\n`;
let old = '';
try { old = readFileSync(OUT, 'utf8'); } catch { /* first run */ }
if (old !== text) writeFileSync(OUT, text);
for (const w of warnings) console.error(`build_rules: ${w}`);
console.error(`build_rules: ${counts.join('; ')} → lambda/rules.json${old === text ? ' (unchanged)' : ''}`);
