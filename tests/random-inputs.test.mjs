// Random inputs (seeded, so a failure repeats): properties that must hold for every input, not for chosen examples.
//   scores    a touchdown's points / stars stay in range, a softer or straighter landing never scores less, NaN never comes out
//   boards    every result the game can send for a landing board is one the leaderboard service takes
//   saves     whatever stands in the browser's storage (cut JSON, wrong types, foreign keys), every loader returns something
//             usable and recording a result afterwards works and survives a reload
//   settings  the same for the settings: valid quality, volumes 0..1, real switches; saving and loading give the same object
// The flight models have their own random runs: tests/random-flights.test.mjs. Run: node tests/random-inputs.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
globalThis.window = globalThis;
if (!globalThis.dispatchEvent) { const et = new EventTarget(); for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = et[k].bind(et); }

const { scoreLanding, scoreDitch } = await import('../src/missions/landing-score.js');
const { landingChallenges, landingChallengeStars, landingBoardStars, maxLandingChallengeScore, minLandingChallengeScore } = await import('../src/missions/landing-challenges.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { checkScore } = await import('../infra/leaderboard/lambda/validate.mjs');
const { SF_CATALOG } = await import('../src/missions/catalog.js');
const { loadChallengeProgress, recordChallenge, submittableBest } = await import('../src/missions/challenges.js');
const { readStreak, writeStreak, recordDay, recordLanding, streakView } = await import('../src/retention/streak.js');
const { lastList, rememberList } = await import('../src/retention/boards.js');
const { readRecord } = await import('../src/duel/record.js');
const { storedSettings, patchSettings, saveSettings } = await import('../src/core/settings.js');
const { isQuality } = await import('../src/core/quality.js');

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
let n = 0;

// ---- landing score ----
const ENDS = runwayEnds(read('../data/sf/runways.json')), CATS = ['airliner', 'fighter', 'helicopter'];
const finite = (o, path = '') => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path}${k} = ${v}`); else if (v && typeof v === 'object') finite(v, `${path}${k}.`); } };
function touchdown(r) {
  const e = pick(r, ENDS), along = -400 + r() * (e.length + 600), lat = (r() - 0.5) * 120, off = (r() - 0.5) * 40, h = e.course * 180 / Math.PI + off;
  return { td: { x: e.x + e.dx * along - e.dz * lat, y: 4, z: e.z + e.dz * along + e.dx * lat, heading: ((h % 360) + 360) % 360, track: ((h + (r() - 0.5) * 10) % 360 + 360) % 360, gs: r() * 90, vs: -r() * 6, roll: (r() - 0.5) * 30, pitch: r() * 10, ias: 60, onRunway: r() < 0.7 }, e, lat };
}
for (let i = 0; i < 6000; i++) {
  const r = rng(i + 1), { td } = touchdown(r), o = { category: pick(r, CATS), ends: ENDS, bounces: pick(r, [0, 0, 1, 2, 5]), profile: pick(r, [null, null, 'crosswind', 'autorotation']) };
  const c = scoreLanding(td, o); n++;
  finite(c); assert.ok(c.points >= 0 && c.points <= 100 && Number.isInteger(c.points) && [0, 1, 2, 3].includes(c.stars) && c.label, JSON.stringify(c));
  const soft = scoreLanding({ ...td, vs: td.vs * r() }, o), level = scoreLanding({ ...td, roll: td.roll * r() }, o), once = scoreLanding(td, { ...o, bounces: o.bounces + 1 });
  assert.ok(soft.points >= c.points && soft.stars >= c.stars, `${i}: a softer touchdown scores less (${c.points} → ${soft.points})`);
  assert.ok(level.points >= c.points && level.stars >= c.stars, `${i}: less bank scores less`);
  assert.ok(once.points <= c.points && once.stars <= c.stars, `${i}: one more bounce scores more`);
  const d = scoreDitch({ fpm: r() * 1500, pitch: r() * 25 - 3, roll: (r() - 0.5) * 40, kt: 80 + r() * 160, gear: pick(r, [0, 1, 0.05]) });
  finite(d); assert.ok(d.points >= 0 && d.points <= 100 && (d.survivable || !d.stars));
}

// ---- landing boards: what the game sends is taken ----
const rules = read('../infra/leaderboard/lambda/rules.json'), now = Date.now();
for (const map of ['sf', 'ist']) for (const c of landingChallenges(map)) {
  assert.ok(rules.missions[c.board], `${c.board}: no rule on the server`);
  const lo = minLandingChallengeScore(c), hi = maxLandingChallengeScore(c), rule = rules.missions[c.board], th = landingBoardStars(c);
  for (let i = 0; i < 200; i++) {
    const r = rng(i * 7 + 3), score = Math.round(lo + r() * (hi - lo)), stars = th ? Math.max(1, th.filter((t) => score >= t).length) : 1;
    const body = { mission: c.board, score, stars, ac: pick(r, rule.aircraft), sid: 'a'.repeat(22), v: 'release-1', sec: rule.secMin + r() * (rule.secMax - rule.secMin), day: rule.dailyOnly ? new Date(now).toISOString().slice(0, 10).replace(/-/g, '') : undefined };
    const res = checkScore(body, { rules, stage: 'production', now }); n++;
    assert.ok(res.ok, `${c.board}: ${score} points, ${stars} stars refused (${res.error})`);
  }
  assert.ok(landingChallengeStars);
}

// ---- storage ----
const JUNK = [null, 0, -1, 1e9, NaN, true, '', 'x', '20261301', [], [1, null], {}, { a: 1 }, { stars: 'çok', best: null }, { best: 'NaN', stars: -4, runs: {} }, [[]]];
function junk(r, depth = 0) {
  if (depth > 2 || r() < 0.4) return pick(r, JUNK);
  if (r() < 0.3) return Array.from({ length: Math.floor(r() * 5) }, () => junk(r, depth + 1));
  const o = {}, KEYS = ['v', 'm', 'e', 'daily', 'days', 'land', 'cur', 'best', 'badges', 'pick', 'run0', 'd3', 'ggb-ring', 'climb', '20261222', 'played', 'wins', 'honours', 'sb', 'bb', 'lb', 'b', 'ac', 'done', 'quality', 'volumes', 'alerts', 'master', 'assist', 'failures', 'voice', 'x'];
  for (let i = 0; i < 6; i++) o[pick(r, KEYS)] = junk(r, depth + 1);
  return o;
}
const raw = (r) => { const s = JSON.stringify(junk(r)) ?? 'null'; return r() < 0.15 ? s.slice(0, Math.floor(s.length * r())) : r() < 0.05 ? '{"__proto__":{"best":7}}' : s; };
for (let i = 0; i < 3000; i++) {
  const r = rng(i + 11); store.clear(); n++;
  for (const k of ['gokyuzu.missions', 'gokyuzu.ffc', 'gokyuzu.ffc.ist', 'gokyuzu.streak', 'gokyuzu.lbList', 'gokyuzu.settings', 'duel', 'gokyuzu.gfxcap']) store.set(k, raw(r));
  const at = `tohum ${i}: ${JSON.stringify([...store])}`;
  try {
    SF_CATALOG.loadProgress(); assert.ok(Number.isFinite(SF_CATALOG.totalStars()) || typeof SF_CATALOG.totalStars() === 'string', 'total stars');
    const id = SF_CATALOG.MISSIONS[0].id; SF_CATALOG.recordResult(id, { ok: true, score: 900, stars: 2, day: '20261223' });
    assert.ok(SF_CATALOG.loadProgress().missions[id].done, 'a finished mission is kept');
    const map = pick(r, ['sf', 'ist']); recordChallenge('climb', { ok: true, score: 500, stars: 1, ac: 'f16', board: 'ff-climb', sec: 60 }, map);
    const p = loadChallengeProgress(map).climb; assert.ok(p.done, 'a finished challenge is kept'); submittableBest(p, 'ff-climb');
    const s = readStreak(); recordDay(s, '20261223'); recordLanding(s, true, '20261223'); writeStreak(s); const v = streakView(readStreak(), '20261223');
    assert.ok(v.current >= 1 && v.best >= v.current && v.today, 'the streak counts today');
    lastList('ff-climb'); rememberList('ff-climb', true);   // (a list instead of an object there keeps nothing: only which tab opens first)
    const d = readRecord('duel'); finite(d); assert.ok(d.wins <= d.played);
    const c = storedSettings(); assert.ok(c.quality === null || isQuality(c.quality)); for (const x of Object.values(c.volumes)) assert.ok(x >= 0 && x <= 1); assert.equal(typeof c.assist, 'boolean'); assert.equal(typeof c.muted, 'boolean');
    patchSettings({ muted: true }); assert.equal(storedSettings().muted, true); saveSettings({ ...storedSettings(), quality: 'low' }); const a = storedSettings(); saveSettings(a); assert.deepEqual(storedSettings(), a, 'saving and loading settings');
  } catch (e) { e.message = `${e.message}\n${at.slice(0, 900)}`; throw e; }
}
assert.equal({}.best, undefined, 'the shared prototype is untouched');
console.log(`random inputs: ${n} cases ok`);
