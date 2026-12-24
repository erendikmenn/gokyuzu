// Leaderboard tests: nickname filter, viewer address / rate-limit buckets, payload validation and plausibility, the
// request handler end to end on the in-memory store (infra/leaderboard/lambda), and the browser client with a fake fetch.
// Run: node tests/leaderboard.test.mjs   (no AWS, no network; prints a PASS/FAIL table, exits 1 on failure)
import { createHash } from 'node:crypto';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { cleanName, NAME_MAX } from '../src/net/names.js';
import { viewerIp, ipBucket, isCloudflare } from '../infra/leaderboard/lambda/net.mjs';
import { checkScore, checkTop, dayMs, utcDay, rankKey, boardKey, missionRule, istWeek, weekStartMs, parseWeekly, parseAssisted } from '../infra/leaderboard/lambda/validate.mjs';
import { assistedBoard, manualBoard, isAssistedBoard } from '../src/retention/boards.js';
import { createApp } from '../infra/leaderboard/lambda/app.mjs';
import { createMemoryDb } from '../infra/leaderboard/lambda/memdb.mjs';

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }

// ---- nickname filter ------------------------------------------------------------------------------------------------
const GOOD = ['Çağrı Pilot', 'İpek_34', 'ÖĞÜŞÇİ', 'Şükrü', 'Işık', 'Nazif', 'Kemal', 'Resmiye', 'Ahmet Kayarak', 'Pilot 1903',
  'Top Gun', 'Kanka-42', 'Hancock', 'Mehmet Efe', 'Işıktır', 'José', 'a'.repeat(NAME_MAX)];
const BAD = {
  bad: ['orospu çocuğu', 'O R O S P U', '0r0spu', 'orrrrospu', 'a m k', 'AMK', 'amk_ase', 'siktir git', 'SİKTİR', 'fuck', 'f u c k',
    'Piç Kurusu', 'sexy pilot', 'y4rr4k', 'pezevenk', 'Hitler'],
  link: ['ahmet insta', 'insta ahmet', 'i n s t a', 'myinstagram', 'my insta gram', 'www site com', 'site com', 'discord gg', 'instagram pilot', 'benim_insta', 'benimInsta', 'ahmet34insta', 'ahmetinsta34', 'gelInsta7 can', 'https'],
  chars: ['gokyuzu.com', '<script>', 'a@b', 'x/y', 'Пилот', '飞行员', '😀', '__'],
  reserved: ['Admin', 'admin_1', 'Moderatör', 'Gökyüzü', 'Resmi', 'sistem'],
  digits: ['05321234567', 'TC 12345678901'],
  long: ['a'.repeat(NAME_MAX + 1)],
};
for (const n of GOOD) { const r = cleanName(n); check(`name ok: ${n}`, r.ok && r.name, JSON.stringify(r)); }
for (const [reason, list] of Object.entries(BAD)) {
  for (const n of list) { const r = cleanName(n); check(`name rejected (${reason}): ${n}`, !r.ok && r.reason === reason && r.name === null, JSON.stringify(r)); }
}
check('name: empty / spaces / missing → anonymous', [undefined, null, '', '   '].every((n) => { const r = cleanName(n); return r.ok && r.name === null; }));
check('name: not a string rejected', !cleanName(42).ok && !cleanName({}).ok);
check('name: normalized (NFKC, spaces, zero-width)', cleanName('  Ali   Veli ').name === 'Ali Veli' && cleanName('ＡＢＣ').name === 'ABC'
  && cleanName(`Ali${String.fromCharCode(0x200b)}Veli`).name === 'AliVeli');
// false positives that must never happen: real names, places and words that contain a filtered stem
const GOOD2 = ['Sıkı', 'Amasya', 'Sikorsky', 'Sikke', 'Sıkıntı', 'Zuniga', 'Therapist', 'Tyranny', 'Cumhur', 'Analiz', 'Gotik', 'Götürü',
  'Gotham', 'Nigel', 'Nigar', 'Dickens', 'Spice', 'Cocoon', 'Heilbronn', 'Tasarım', 'Göktürk', 'Işıker', 'Işıktaş', 'Łukasz', 'Ødegaard',
  'Æsir', 'Straße', 'Classic', 'Kanal', 'Ali 88', 'Emre 14', 'Pilot 2024',
  // two names that make a word only where they meet
  'Metin Star', 'MetinStar', 'Winstanley', 'Şahin Stark', 'Engin Stajyer',
  'Adil Doğan', '7Adil Doğan', 'Işık Erim', '34 Işık Erim', 'Volkancık', 'Erkancık', 'Kaan Çelik',
  // a short word after a space is not a domain: country codes, Turkish words, gaming tags
  'Ahmet TR', 'Ben de', 'Pilot GG', 'Kaptan Me', 'Ali Co', 'Pilot Dev', 'Deniz IO', 'Mert TV', 'Pilot Online', 'Can UK', 'Efe RU'];
for (const n of GOOD2) { const r = cleanName(n); check(`name ok (no false positive): ${n}`, r.ok && r.name === n, JSON.stringify(r)); }
// evasions: Latin look-alike letters, leetspeak, joined words, slurs, hate numbers, the l / I confusion on reserved names
const BAD2 = {
  bad: ['Øröspu', 'ƒuck', 'fvck', 'Phuck', 'niggas', 'n1ggaz', 'dickhead', 'cocksucker', 'ananisikeyim', 'siktiğim', 'götüne', 'taşak',
    'kike', 'tranny', 'Heil', 'KKK', 'Sieg Heil', 'Pilot 14 88', '1488', 'Amcığ', 'ORSPU',
    // broken in two, alone or after a name
    'oros pu', 'or ospu', 'fu ck', 'si kerim', 'sen oros pu', 'xorospu', 'kancık', 'kan cık', 'Ali kancık', '1o rospu', 'Ali 12oros pu'],
  // real link attempts stay blocked: a web / social marker, or a generic domain after a word; "." and "/" are refused
  link: ['site com', 'benim site net', 'oyun org', 'www pilot', 'http pilot', 'discord gg', 'instagram tr', 'benim_insta'],
  chars: ['site.com', 'x.co/abc', 'www.site.tr', 'http://x', 'pilot@mail'],
  reserved: ['Admln', 'AdmIn', 'Admǀn', 'Offıcıal', 'Øfficial', 'G0kyuzu', 'Ｇökyüzü'],
};
for (const [reason, list] of Object.entries(BAD2)) {
  for (const n of list) { const r = cleanName(n); check(`name rejected (${reason}): ${n}`, !r.ok && r.reason === reason && r.name === null, JSON.stringify(r)); }
}
// Unicode abuse: invisible characters are removed before the checks, marks / fillers / other scripts / emoji refused
const U = (...cps) => String.fromCodePoint(...cps);
check('name: bidi override and isolates removed (U+202E, U+2066)', cleanName(`Ali${U(0x202e)}Veli`).name === 'AliVeli' && cleanName(`${U(0x2066)}Ali${U(0x2069)}`).name === 'Ali');
check('name: zero-width characters cannot hide a word (ad\u200Bmin, o\u2060rospu, f\uFEFFuck)', cleanName(`ad${U(0x200b)}min`).reason === 'reserved'
  && cleanName(`o${U(0x2060)}rospu`).reason === 'bad' && cleanName(`f${U(0xfeff)}uck`).reason === 'bad' && cleanName(`sik${U(0x00ad)}tir`).reason === 'bad');
check('name: stacked combining marks ("Zalgo") refused', cleanName(`Ali${U(0x301, 0x301, 0x302, 0x303)}`).reason === 'chars' && cleanName(`e${U(0x301)}`).name === 'é');
check('name: Hangul / Braille fillers and variation selectors refused', [`a${U(0x3164)}b`, U(0x115f), U(0x2800), `a${U(0xfe0f)}`].every((n) => cleanName(n).reason === 'chars'));
check('name: Cyrillic / Greek homoglyphs refused (аdmin, Αdmin)', cleanName(`${U(0x430)}dmin`).reason === 'chars' && cleanName(`${U(0x391)}dmin`).reason === 'chars');
check('name: emoji spam refused, length counted after normalization', cleanName('😀😀😀').reason === 'chars' && cleanName(`${'a'.repeat(NAME_MAX)}${U(0x200b)}`).ok
  && cleanName('ﬀ'.repeat(9)).reason === 'long');

// ---- viewer address -----------------------------------------------------------------------------------------------
check('ip: CloudFront viewer v4', viewerIp({ 'cloudfront-viewer-address': '203.0.113.9:51234' }) === '203.0.113.9');
check('ip: CloudFront viewer v6', viewerIp({ 'cloudfront-viewer-address': '2001:db8:e0:2::7:443' }) === '2001:db8:e0:2::7');
check('ip: CF-Connecting-IP trusted from Cloudflare', viewerIp({ 'cloudfront-viewer-address': '172.70.1.2:443', 'cf-connecting-ip': '198.51.100.23' }) === '198.51.100.23');
check('ip: CF-Connecting-IP trusted from Cloudflare v6', viewerIp({ 'cloudfront-viewer-address': '2a06:98c1:3120::3:443', 'cf-connecting-ip': '198.51.100.23' }) === '198.51.100.23');
check('ip: CF-Connecting-IP ignored from others (spoofing)', viewerIp({ 'cloudfront-viewer-address': '203.0.113.9:1', 'cf-connecting-ip': '1.1.1.1' }) === '203.0.113.9');
check('ip: garbage CF-Connecting-IP ignored', viewerIp({ 'cloudfront-viewer-address': '172.70.1.2:443', 'cf-connecting-ip': 'x' }) === '172.70.1.2');
check('ip: Cloudflare ranges', isCloudflare('104.16.0.1') && isCloudflare('162.159.255.255') && !isCloudflare('104.32.0.1') && !isCloudflare('8.8.8.8')
  && isCloudflare('2606:4700::1') && !isCloudflare('2607:4700::1'));
// a home connection usually gets a whole IPv6 /64 (common with consumer ISPs): one bucket per /64, not per address
check('ip: v6 bucket is the /64', ipBucket('2001:db8:e0:2::7') === '2001:db8:e0:2::/64' && ipBucket('2001:db8:e0:2:ffff::1') === '2001:db8:e0:2::/64'
  && ipBucket('2001:db8:e0:3::7') === '2001:db8:e0:3::/64');
check('ip: v4 bucket is the address, missing → unknown', ipBucket('203.0.113.9') === '203.0.113.9' && ipBucket('') === 'unknown');

// ---- validation ---------------------------------------------------------------------------------------------------
const NOW = Date.UTC(2026, 8, 24, 10, 30);   // 2026-09-24 10:30 UTC
const RULES = {
  strict: true, aircraft: ['f16', 'f22', 'a320neo', 'b737', 'uh60'],
  default: { scoreMin: 0, scoreMax: 10000, secMin: 5, secMax: 3600 },
  missions: {
    'ggb-ring': { scoreMax: 5000, secMin: 20, aircraft: ['f16', 'f22'], stars: [1000, 2500, 4000] },
    'time-trial': { lower: true, scoreMin: 30, scoreMax: 900 },
    'free-land': { daily: false },
  },
  liveries: { f16: ['soloturk'] },
  test: ['selftest'],
};
const ctx = { rules: RULES, stage: 'staging', now: NOW };
const SID = 'AbCdEfGhIjKlMnOpQrSt12';
const good = { mission: 'ggb-ring', score: 4200, stars: 3, ac: 'f16', sid: SID, v: '20260924-1', sec: 61.24 };
const v = checkScore(good, ctx);
check('score: valid payload', v.ok && v.value.score === 4200 && v.value.sec === 61.2 && v.value.day === null && v.value.name === null, JSON.stringify(v));
{   // display livery (optional lv): kept when the rules list it for the aircraft, else dropped without refusing the score
  const lv = (b, c = ctx) => { const x = checkScore({ ...good, ...b }, c); return x.ok ? x.value.lv : `refused:${x.error}`; };
  check('score lv: listed livery kept', lv({ lv: 'soloturk' }) === 'soloturk');
  check('score lv: none → null', lv({}) === null);
  check('score lv: unknown livery dropped, score kept', lv({ lv: 'thunderbirds' }) === null);
  check('score lv: another aircraft\'s livery dropped', lv({ ac: 'f22', lv: 'soloturk' }) === null);
  check('score lv: not a string dropped', lv({ lv: ['soloturk'] }) === null && lv({ lv: 7 }) === null);
  check('score lv: rules without liveries (the Lambda before this field) → dropped', lv({ lv: 'soloturk' }, { ...ctx, rules: { ...RULES, liveries: undefined } }) === null);
}
const bad = (patch, field) => { const r = checkScore({ ...good, ...patch }, ctx); check(`score rejected: ${JSON.stringify(patch)}`, !r.ok && r.error === field, JSON.stringify(r)); };
bad({ mission: 'unknown-mission' }, 'mission');
bad({ mission: 'GGB Ring' }, 'mission');
bad({ mission: 'x'.repeat(41) }, 'mission');
bad({ score: -1 }, 'score');
bad({ score: 5001 }, 'score');
bad({ score: '4200' }, 'score');
bad({ score: NaN }, 'score');
bad({ score: Infinity }, 'score');
bad({ stars: 4 }, 'stars');
bad({ stars: 1.5 }, 'stars');
bad({ stars: 3, score: 3000 }, 'stars');           // 3000 earns only 2 stars
bad({ ac: 'b737' }, 'ac');                           // not allowed on this mission
bad({ ac: 'cessna' }, 'ac');
bad({ sec: 3 }, 'sec');                              // faster than the mission allows
bad({ sec: 99999 }, 'sec');
bad({ sec: '61' }, 'sec');
bad({ sid: 'short' }, 'sid');
bad({ sid: 'x'.repeat(65) }, 'sid');
bad({ sid: 'has spaces in the key!!' }, 'sid');
bad({ v: '<script>' }, 'v');
bad({ day: '20260926' }, 'day');                     // two days ahead
bad({ day: '20260922' }, 'day');                     // two days back
bad({ day: '20260230' }, 'day');                     // not a date
bad({ day: 'today' }, 'day');
check('score rejected: not an object', !checkScore([], ctx).ok && !checkScore(null, ctx).ok && !checkScore('x', ctx).ok);
for (const d of ['20260923', '20260924', '20260925']) check(`score: daily ${d} accepted`, checkScore({ ...good, day: d }, ctx).ok);
check('score: daily refused for a mission without daily boards', checkScore({ ...good, mission: 'free-land', ac: 'b737', stars: 0, score: 10, day: '20260924' }, ctx).error === 'day');
check('score: selftest mission only outside production', checkScore({ ...good, mission: 'selftest', stars: 0, score: 1 }, ctx).ok
  && checkScore({ ...good, mission: 'selftest', stars: 0, score: 1 }, { ...ctx, stage: 'production' }).error === 'mission');
check('score: loose rules accept unknown ids with default ranges', checkScore({ ...good, mission: 'new-one', stars: 1 }, { ...ctx, rules: { ...RULES, strict: false } }).ok
  && checkScore({ ...good, mission: 'new-one', score: 10001 }, { ...ctx, rules: { ...RULES, strict: false } }).error === 'score');
check('score: bad name → accepted anonymously', (() => { const r = checkScore({ ...good, name: 'a m k' }, ctx); return r.ok && r.value.name === null && r.value.nameRejected; })());
check('score: good name kept', checkScore({ ...good, name: ' Çağrı ' }, ctx).value.name === 'Çağrı');
check('dayMs / utcDay', utcDay(NOW) === '20260924' && Number.isNaN(dayMs('20261301')) && dayMs('20260924') === Date.UTC(2026, 8, 24));
check('top: valid', (() => { const r = checkTop({ mission: 'ggb-ring', day: '20260901', n: '20' }, ctx); return r.ok && r.value.n === 20 && r.value.day === '20260901'; })());
{
  const R = { strict: true, missions: { 'old-x': { aircraft: ['uh60'], scoreMin: 0, scoreMax: 5000, secMin: 1, secMax: 900, starsMin: 1, daily: true, archived: true } } };
  const c2 = { ...ctx, rules: R };
  check('archived board (a retuned mission\'s old board): top readable, submissions refused',
    checkTop({ mission: 'old-x' }, c2).ok && checkScore({ mission: 'old-x', score: 100, stars: 1, ac: 'uh60', sid: SID, sec: 100 }, c2).error === 'archived');
}
check('top: default n = 10', checkTop({ mission: 'ggb-ring' }, ctx).value.n === 10);
check('top: n outside 10/20/50 rejected', checkTop({ mission: 'ggb-ring', n: '7' }, ctx).error === 'n' && checkTop({ mission: 'ggb-ring', n: '1000' }, ctx).error === 'n');
check('top: day older than 31 days rejected', checkTop({ mission: 'ggb-ring', day: '20260820' }, ctx).error === 'day' && checkTop({ mission: 'ggb-ring', day: '20260824' }, ctx).ok);
check('top: unknown mission rejected (strict)', checkTop({ mission: 'nope' }, ctx).error === 'mission');
check('rank key: higher score first, then earlier', rankKey(500, 1000, false) > rankKey(499, 900, false) && rankKey(500, 900, false) > rankKey(500, 1000, false));
check('rank key: lower-is-better inverted', rankKey(40, 1000, true) > rankKey(41, 900, true));
check('rule: defaults merged', missionRule(RULES, 'ggb-ring', 'staging').secMax === 3600 && missionRule(RULES, 'ggb-ring', 'staging').scoreMax === 5000);
check('board keys', boardKey('m', null) === 'b#m' && boardKey('m', '20260924') === 'b#m#20260924');

// ---- weekly boards (w-<yyyyww>-<base>, src/retention/weekly.js) ---------------------------------------------------------
{
  const W = { ...RULES, weekly: { back: 8, ttlDays: 35 } };
  const wctx = { rules: W, stage: 'staging', now: NOW };   // 2026-09-24 (Thursday) 10:30 UTC = ISO week 39
  const wk = { ...good, mission: 'w-202639-ggb-ring' };
  check('weekly: Istanbul ISO week (UTC+3), Monday starts', istWeek(NOW) === '202639' && istWeek(Date.UTC(2026, 8, 27, 20, 59)) === '202639'
    && istWeek(Date.UTC(2026, 8, 27, 21, 0)) === '202640' && istWeek(Date.UTC(2026, 0, 1, 12)) === '202601' && istWeek(Date.UTC(2027, 0, 3, 12)) === '202653'
    && weekStartMs('202640') === Date.UTC(2026, 8, 28) && Number.isNaN(weekStartMs('202753')) && Number.isNaN(weekStartMs('202600')));
  check('weekly: board id parsed (base = mission or free-flight board)', JSON.stringify(parseWeekly('w-202640-ff-bridge')) === '{"week":"202640","base":"ff-bridge"}'
    && parseWeekly('ggb-ring') === null && parseWeekly('w-2026-ggb-ring') === null);
  const v = checkScore(wk, wctx);
  check('weekly: current week accepted with the base rule, expiry 35 days after the week (Monday 00:00 Istanbul)', v.ok && v.value.weekEndMs === Date.UTC(2026, 8, 27, 21) && v.value.weeklyTtlDays === 35
    && missionRule(W, 'w-202639-ggb-ring', 'staging').scoreMax === 5000 && missionRule(W, 'w-202639-ggb-ring', 'staging').daily === false, JSON.stringify(v));
  check('weekly: base plausibility applies (score, stars, aircraft)', checkScore({ ...wk, score: 5001 }, wctx).error === 'score' && checkScore({ ...wk, ac: 'b737' }, wctx).error === 'ac'
    && checkScore({ ...wk, stars: 3, score: 3000 }, wctx).error === 'stars');
  check('weekly: no day on a weekly board; unknown base, nested weekly, fake week refused', checkScore({ ...wk, day: '20260924' }, wctx).error === 'day'
    && checkScore({ ...wk, mission: 'w-202639-nope' }, wctx).error === 'mission' && checkScore({ ...wk, mission: 'w-202639-w-202639-ggb-ring' }, wctx).error === 'mission'
    && checkScore({ ...wk, mission: 'w-202699-ggb-ring' }, wctx).error === 'mission');
  check('weekly: scores only in the current week (last / next week refused)', checkScore({ ...wk, mission: 'w-202638-ggb-ring' }, wctx).error === 'week'
    && checkScore({ ...wk, mission: 'w-202640-ggb-ring' }, wctx).error === 'week');
  const mon = { ...wctx, now: Date.UTC(2026, 8, 27, 21, 30) };   // Monday 00:30 Istanbul: last week's run is still taken (1 day of skew)
  check('weekly: ± 1 day around the week change', checkScore({ ...wk, mission: 'w-202639-ggb-ring' }, mon).ok && checkScore({ ...wk, mission: 'w-202640-ggb-ring' }, mon).ok
    && checkScore({ ...wk, mission: 'w-202640-ggb-ring' }, { ...wctx, now: Date.UTC(2026, 8, 26, 21, 30) }).ok);   // (Sunday 00:30 Istanbul: next week's board a day early)
  check('weekly: top readable 8 weeks back and next week, not older / later', checkTop({ mission: 'w-202631-ggb-ring' }, wctx).ok && checkTop({ mission: 'w-202638-ggb-ring' }, wctx).ok
    && checkTop({ mission: 'w-202640-ggb-ring' }, wctx).ok && checkTop({ mission: 'w-202630-ggb-ring' }, wctx).error === 'week'
    && checkTop({ mission: 'w-202641-ggb-ring' }, wctx).error === 'week' && checkTop({ mission: 'w-202639-ggb-ring', day: '20260924' }, wctx).error === 'day');
  check('weekly: off without rules.weekly (older rules files)', checkScore(wk, ctx).error === 'mission' && checkTop({ mission: 'w-202639-ggb-ring' }, ctx).error === 'mission');
  check('weekly: a test base stays a test board (staging only)', checkScore({ ...wk, mission: 'w-202639-selftest', stars: 0, score: 1 }, wctx).value.test === true
    && checkScore({ ...wk, mission: 'w-202639-selftest', stars: 0, score: 1 }, { ...wctx, stage: 'production' }).error === 'mission');
  // assisted boards ("Destekli" list): as-<board>, weekly w-<yyyyww>-as-<base>
  const A = { ...W, assisted: true };
  const actx = { rules: A, stage: 'staging', now: NOW };
  const va = checkScore({ ...good, mission: 'as-ggb-ring' }, actx);
  check('assisted: as-<board> takes the base rule (flagged), the same plausibility', va.ok && va.value.assisted && va.value.mission === 'as-ggb-ring' && parseAssisted('as-ggb-ring') === 'ggb-ring'
    && checkScore({ ...good, mission: 'as-ggb-ring', score: 5001 }, actx).error === 'score' && checkScore({ ...good, mission: 'as-ggb-ring', ac: 'b737' }, actx).error === 'ac'
    && checkScore({ ...good, mission: 'as-ggb-ring', stars: 3, score: 3000 }, actx).error === 'stars' && missionRule(A, 'as-ggb-ring', 'staging').scoreMax === 5000, JSON.stringify(va));
  check('assisted: daily days as the base (daily yes / free-land no), unknown base refused', checkScore({ ...good, mission: 'as-ggb-ring', day: '20260924' }, actx).ok
    && checkScore({ ...good, mission: 'as-free-land', ac: 'b737', stars: 0, score: 10, day: '20260924' }, actx).error === 'day' && checkScore({ ...good, mission: 'as-nope' }, actx).error === 'mission'
    && checkTop({ mission: 'as-ggb-ring', day: '20260901' }, actx).ok && checkTop({ mission: 'as-nope' }, actx).error === 'mission');
  const vw = checkScore({ ...good, mission: 'w-202639-as-ggb-ring' }, actx);
  check('assisted weekly: w-<yyyyww>-as-<base> (the week window, the weekly expiry, assisted)', vw.ok && vw.value.assisted && vw.value.weekEndMs === Date.UTC(2026, 8, 27, 21)
    && checkScore({ ...good, mission: 'w-202638-as-ggb-ring' }, actx).error === 'week' && checkTop({ mission: 'w-202638-as-ggb-ring' }, actx).ok, JSON.stringify(vw));
  check('assisted: one spelling per board (as-w-…, as-as-…, w-…-as-as-… refused)', checkScore({ ...good, mission: 'as-w-202639-ggb-ring' }, actx).error === 'mission'
    && checkScore({ ...good, mission: 'as-as-ggb-ring' }, actx).error === 'mission' && checkScore({ ...good, mission: 'w-202639-as-as-ggb-ring' }, actx).error === 'mission');
  check('assisted: off without rules.assisted (older rules files); test base only outside production', checkScore({ ...good, mission: 'as-ggb-ring' }, wctx).error === 'mission'
    && checkScore({ ...good, mission: 'as-selftest', stars: 0, score: 1 }, actx).value.test === true && checkScore({ ...good, mission: 'as-selftest', stars: 0, score: 1 }, { ...actx, stage: 'production' }).error === 'mission');
  check('assisted: client board ids (src/retention/boards.js) = the server\'s spelling', assistedBoard('ggb-ring') === 'as-ggb-ring' && assistedBoard('w-202639-ggb-ring') === 'w-202639-as-ggb-ring'
    && assistedBoard('as-ggb-ring') === 'as-ggb-ring' && assistedBoard('w-202639-as-ggb-ring') === 'w-202639-as-ggb-ring' && manualBoard('w-202639-as-ff-bridge') === 'w-202639-ff-bridge'
    && manualBoard('as-ff-daily-land') === 'ff-daily-land' && isAssistedBoard('w-202639-as-x') && !isAssistedBoard('w-202639-ff-x') && checkScore({ ...good, mission: assistedBoard('w-202639-ggb-ring') }, actx).ok);
  check('weekly: board ids fit the 40-character limit (longest base)', checkScore({ ...wk, mission: `w-202639-${'a'.repeat(31)}` }, { ...wctx, rules: { ...W, strict: false } }).ok
    && checkScore({ ...wk, mission: `w-202639-${'a'.repeat(32)}` }, { ...wctx, rules: { ...W, strict: false } }).error === 'mission');
}

// ---- the shipped rules (infra/leaderboard/lambda/rules.json, built from src/missions/catalog.js) --------------------
const { readFileSync } = await import('node:fs');
const SHIPPED = JSON.parse(readFileSync(new URL('../infra/leaderboard/lambda/rules.json', import.meta.url), 'utf8'));
const sctx = { rules: SHIPPED, stage: 'production', now: NOW };
const ids = Object.keys(SHIPPED.missions);
check('shipped rules: strict, built from the catalog', SHIPPED.strict === true && ids.length >= 5, `${ids.length} missions`);
let catalogOk = true;
try {
  const { MISSIONS } = await import('../src/missions/catalog.js');
  catalogOk = MISSIONS.every((m) => SHIPPED.missions[m.id] && SHIPPED.missions[m.id].aircraft.includes(m.aircraft));
} catch { /* catalog not present: nothing to compare */ }
check('shipped rules: every catalog mission present with its aircraft (rerun build_rules.mjs if not)', catalogOk);
// free-flight challenges (src/missions/challenges.js): their own boards ff-<id>, every fitting aircraft, no daily boards
{
  let ffOk = true, detail = '';
  try {
    const { CHALLENGES, maxChallengeScore } = await import('../src/missions/challenges.js');
    for (const c of CHALLENGES) {
      const r = SHIPPED.missions[c.board];
      const ok = r && c.board === `ff-${c.id}` && r.daily === false && c.aircraft.every((a) => r.aircraft.includes(a)) && r.aircraft.length === c.aircraft.length
        && r.scoreMax >= maxChallengeScore(c) && (!Array.isArray(c.stars) || JSON.stringify(r.stars) === JSON.stringify(c.lower ? c.stars : [0, c.stars[1], c.stars[2]]));   // (1★ at 0: any completion)
      if (!ok) { ffOk = false; detail += `${c.board} `; }
    }
    ffOk = ffOk && CHALLENGES.length >= 8;
  } catch (e) { ffOk = false; detail = e.message; }
  check('shipped rules: every free-flight challenge has its ff- board with its aircraft, max score and stars', ffOk, detail);
  const ffb = { mission: 'ff-bridge', score: 1700, stars: 3, ac: 'uh60', sid: SID };
  check('shipped rules ff-bridge: any aircraft, no daily board, stars checked against the score',
    checkScore(ffb, sctx).ok && checkScore({ ...ffb, ac: 'b737' }, sctx).ok && checkScore({ ...ffb, day: '20260924' }, sctx).error === 'day'
    && checkScore({ ...ffb, score: 1500 }, sctx).error === 'stars' && checkTop({ mission: 'ff-bridge', day: '20260924' }, sctx).error === 'day'
    && checkTop({ mission: 'ff-bridge' }, sctx).ok);
  check('shipped rules ff-alcatraz / ff-eng: only the fitting aircraft', checkScore({ mission: 'ff-alcatraz', score: 2100, stars: 3, ac: 'f16', sid: SID }, sctx).error === 'ac'
    && checkScore({ mission: 'ff-eng', score: 2000, stars: 2, ac: 'a320neo', sid: SID, sec: 240 }, sctx).ok
    && checkScore({ mission: 'ff-eng', score: 2000, stars: 2, ac: 'f22', sid: SID }, sctx).error === 'ac');
}
// İstanbul (src/missions/ist/catalog.js + ist/challenges.js): missions ist-<name>, boards ff-ist-<name> in the same rules
{
  let ok = true, detail = '';
  try {
    const { MISSIONS: IM, buildMission: ib } = await import('../src/missions/ist/catalog.js');
    const { CHALLENGES: IC, maxChallengeScore: imax } = await import('../src/missions/ist/challenges.js');
    for (const m of IM) {
      const built = ib(m.id);
      const r = SHIPPED.missions[built.board];   // (a retuned mission: its versioned board `<id>-v<n>`; the old id has no rule)
      if (built.board !== m.id && !(SHIPPED.missions[m.id] && SHIPPED.missions[m.id].archived)) { ok = false; detail += `${m.id} (old board not archived) `; }
      if (!r || !/^ist-/.test(m.id) || r.aircraft.length !== 1 || r.aircraft[0] !== m.aircraft || r.daily !== true
        // the server's thresholds are the lowest of the mission's variants (a daily variation may scale them down), never stricter
        || (Array.isArray(built.stars) && !(Array.isArray(r.stars) && r.stars.length === 3 && r.stars.every((v, i) => v <= built.stars[i])))
        || r.secMax < built.limit) { ok = false; detail += `${m.id} `; }
    }
    for (const c of IC) {
      const r = SHIPPED.missions[c.board];
      if (!r || !/^ff-ist-/.test(c.board) || r.daily !== false || r.aircraft.length !== c.aircraft.length || r.scoreMax < imax(c)
        || (Array.isArray(c.stars) && JSON.stringify(r.stars) !== JSON.stringify(c.lower ? c.stars : [0, c.stars[1], c.stars[2]]))) { ok = false; detail += `${c.board} `; }
    }
    ok = ok && IM.length >= 16 && IC.length >= 12;
    detail += `${IM.length} missions, ${IC.length} boards`;
  } catch (e) { ok = false; detail = e.message; }
  check('shipped rules İstanbul: every ist- mission (its aircraft, stars, limit, daily) and every ff-ist- board (aircraft, max score, stars, no daily)', ok, detail);
  check('shipped rules: the daily climb at 12,000 ft (stars [1000, 1750, 2350]) gets its 2 and 3 stars accepted (SF climb, İstanbul ist-tirmanis)',
    ['climb', 'ist-tirmanis'].every((id) => { const ac = SHIPPED.missions[id].aircraft[0];
      return checkScore({ mission: id, score: 1800, stars: 2, ac, sid: SID, sec: 120 }, sctx).ok && checkScore({ mission: id, score: 2400, stars: 3, ac, sid: SID, sec: 120 }, sctx).ok; }));
  const heli = { mission: 'ist-heli-tur-v2', score: 4400, stars: 3, ac: 'uh60', sid: SID, sec: 600 };
  check('shipped rules ist-heli-tur: a 3-star UH-60 run accepted (also as daily), the F-16 refused, 3 stars for 3.500 refused',
    checkScore(heli, sctx).ok && checkScore({ ...heli, day: '20260924' }, sctx).ok && checkScore({ ...heli, ac: 'f16' }, sctx).error === 'ac' && checkScore({ ...heli, score: 3500 }, sctx).error === 'stars');
  check('shipped rules ff boards: a low-score completion (1★, below the old 850 first threshold) accepted, 3★ claimed on 900 refused',
    checkScore({ mission: 'ff-ist-kiz-kulesi-v2', score: 621, stars: 1, ac: 'uh60', sid: SID, sec: 120 }, sctx).ok
    && checkScore({ mission: 'ff-ist-yarimada-v2', score: 900, stars: 1, ac: 'uh60', sid: SID, sec: 300 }, sctx).ok
    && checkScore({ mission: 'ff-ist-yarimada-v2', score: 900, stars: 3, ac: 'uh60', sid: SID, sec: 300 }, sctx).error === 'stars');
  // score floors (build_rules: minChallengeScore / minLandingChallengeScore, the points every completed run gets; landing
  // missions: the 1★ / 2★ / 3★ card points × score.landing)
  const sub = (mission, score, stars, ac = 'uh60') => checkScore({ mission, score, stars, ac, sid: SID, sec: 120 }, sctx);
  check('shipped rules floors: ff-ist-bogazici 999 refused / 1000 accepted (the base), ff-ist-yarimada-v2 899 / 900 (6 rings × 150), ff-ist-kiz-kulesi-v2 425 accepted (an orbit: no floor)',
    sub('ff-ist-bogazici', 999, 1, 'f16').error === 'score' && sub('ff-ist-bogazici', 1000, 1, 'f16').ok
    && sub('ff-ist-yarimada-v2', 899, 1).error === 'score' && sub('ff-ist-yarimada-v2', 900, 1).ok
    && sub('ff-ist-kiz-kulesi-v2', 425, 1).ok);
  check('shipped rules landing missions: [800, 1400, 1800] (1★ / 2★ / 3★ card × 20); ist-gece-ils 1500 with 3★ refused, 2★ accepted, 799 refused',
    ['ist-ltfm-inis', 'ist-saw-inis', 'ist-gece-ils', 'sfo-28r'].every((id) => JSON.stringify(SHIPPED.missions[id].stars) === '[800,1400,1800]')
    && sub('ist-gece-ils', 1500, 3, 'a320neo').error === 'stars' && sub('ist-gece-ils', 1500, 2, 'a320neo').ok
    && sub('ist-gece-ils', 799, 1, 'a320neo').error === 'stars' && sub('ist-gece-ils', 1860, 3, 'a320neo').ok);
  // (Kız Kulesi v2: the theoretical maximum (0 s, every ring perfect) is the board's cap; a score the tracker really
  // produces is checked in tests/missions-ist.test.mjs 5b; the daily landing with its day reaches the star check)
  const subDay = (mission, score, stars) => checkScore({ mission, score, stars, ac: 'a320neo', sid: SID, sec: 120, day: '20260924' }, sctx);
  check('shipped rules ff boards: the exact maximum (Kız Kulesi v2 cap 1250, 1251 / 1375 refused), card-based stars (ff-landing 800/3★, ff-land-series 1200/3★, ff-ist-daily-land 1500/3★ with its day refused; 1800 / 2700 / 1500/2★ accepted)',
    SHIPPED.missions['ff-ist-kiz-kulesi-v2'].scoreMax === 1250 && sub('ff-ist-kiz-kulesi-v2', 1251, 3).error === 'score' && sub('ff-ist-kiz-kulesi-v2', 1375, 3).error === 'score'
    && sub('ff-landing', 800, 3, 'a320neo').error === 'stars' && sub('ff-landing', 1800, 3, 'a320neo').ok && sub('ff-ist-daily-land', 1500, 3, 'a320neo').error === 'day'
    && subDay('ff-ist-daily-land', 1500, 3).error === 'stars' && subDay('ff-ist-daily-land', 1500, 2).ok
    && sub('ff-land-series', 1200, 3, 'a320neo').error === 'stars' && sub('ff-land-series', 2700, 3, 'a320neo').ok && sub('ff-ist-land-series', 2100, 2, 'a320neo').ok);
  check('shipped rules emergency floors from the objective: ff-eng / ff-ist-motor 1479 refused, 1480 accepted (base + 40 × 12); flameout / autorotation 1400; ditch 1000 (a 0★ runway card completes it)',
    ['ff-eng', 'ff-ist-motor'].every((b) => sub(b, 1479, 1, 'a320neo').error === 'score' && sub(b, 1480, 1, 'a320neo').ok)
    && ['ff-flameout', 'ff-ist-alev'].every((b) => sub(b, 1399, 1, 'f16').error === 'score' && sub(b, 1400, 1, 'f16').ok)
    && ['ff-autorot', 'ff-ist-otorotasyon'].every((b) => sub(b, 1399, 1).error === 'score' && sub(b, 1400, 1).ok)
    && ['ff-ditch', 'ff-ist-denize-inis'].every((b) => sub(b, 1000, 1, 'a320neo').ok && sub(b, 999, 1, 'a320neo').error === 'score'));
  check('shipped rules ff-ist-bogazici / ff-ist-yenikapi-ped: any aircraft under the bridge, the pad only for the UH-60, no daily boards',
    checkScore({ mission: 'ff-ist-bogazici', score: 1700, stars: 3, ac: 'b737', sid: SID }, sctx).ok
    && checkScore({ mission: 'ff-ist-bogazici', score: 1700, stars: 3, ac: 'b737', sid: SID, day: '20260924' }, sctx).error === 'day'
    && checkScore({ mission: 'ff-ist-yenikapi-ped', score: 2100, stars: 3, ac: 'f16', sid: SID }, sctx).error === 'ac'
    && checkScore({ mission: 'ff-ist-yenikapi-ped', score: 2100, stars: 3, ac: 'uh60', sid: SID }, sctx).ok);
}
for (const id of ids) {
  const r = SHIPPED.missions[id];
  if (r.archived) {   // a retuned mission's old board: readable, refused
    check(`shipped rules ${id}: archived (top readable, submissions refused)`, checkTop({ mission: id }, sctx).ok && checkScore({ mission: id, score: 100, stars: 1, ac: r.aircraft[0], sid: SID, sec: 60 }, sctx).error === 'archived');
    continue;
  }
  const three = Array.isArray(r.stars) ? r.stars[2] : Math.min(r.scoreMax, 1500);
  const p = { mission: id, score: three, stars: 3, ac: r.aircraft[0], sid: SID, sec: Math.max(r.secMin, 30), ...(r.dailyOnly ? { day: '20260924' } : {}) };
  check(`shipped rules ${id}: a 3-star run accepted${r.daily === false ? '' : r.dailyOnly ? ' (daily only)' : ' (also as daily)'}`, checkScore(p, sctx).ok && (r.daily === false || checkScore({ ...p, day: '20260924' }, sctx).ok)
    && (!r.dailyOnly || checkScore({ ...p, day: undefined }, sctx).error === 'day'), JSON.stringify(checkScore(p, sctx)));
  check(`shipped rules ${id}: impossible score / aircraft / 0 stars refused`, checkScore({ ...p, score: r.scoreMax + 1 }, sctx).error === 'score'
    && (r.aircraft.length === SHIPPED.aircraft.length || checkScore({ ...p, ac: SHIPPED.aircraft.find((a) => !r.aircraft.includes(a)) }, sctx).error === 'ac')
    && checkScore({ ...p, stars: 0 }, sctx).error === 'stars');
}
check('shipped rules: every floor fits (0 ≤ scoreMin ≤ scoreMax, scoreMin ≤ the 2★ threshold; thresholds ascending, 3★ ≤ scoreMax)',
  ids.every((id) => { const r = SHIPPED.missions[id];
    return r.scoreMin >= 0 && r.scoreMin <= r.scoreMax && (!Array.isArray(r.stars) || r.lower || (r.stars[0] <= r.stars[1] && r.stars[1] <= r.stars[2] && r.scoreMin <= r.stars[1] && r.stars[2] <= r.scoreMax)); }),
  ids.filter((id) => { const r = SHIPPED.missions[id]; return !(r.scoreMin >= 0 && r.scoreMin <= r.scoreMax && (!Array.isArray(r.stars) || r.lower || (r.stars[0] <= r.stars[1] && r.stars[1] <= r.stars[2] && r.scoreMin <= r.stars[1] && r.stars[2] <= r.scoreMax))); }).join(' '));
check('shipped rules: selftest refused in production, unknown ids refused', checkScore({ ...good, mission: 'selftest' }, sctx).error === 'mission'
  && checkScore({ ...good, mission: 'made-up' }, sctx).error === 'mission');
// landing challenges (src/missions/landing-challenges.js) on both maps and the weekly boards over the shipped rules
{
  let ok = true, detail = '';
  try {
    const { landingChallenges, maxLandingChallengeScore } = await import('../src/missions/landing-challenges.js');
    for (const map of ['sf', 'ist']) {
      for (const c of landingChallenges(map)) {
        const r = SHIPPED.missions[c.board];
        const allAircraft = r && r.aircraft.length === AIRCRAFT.length && AIRCRAFT.every(a => r.aircraft.includes(a.id));
        if (!allAircraft || r.scoreMax < maxLandingChallengeScore(c) || r.daily !== !!c.daily || !!r.dailyOnly !== !!c.daily) { ok = false; detail += `${c.board} `; }
      }
    }
  } catch (e) { ok = false; detail = e.message; }
  check('shipped rules: landing challenges ff-(ist-)land-series (all-time) and ff-(ist-)daily-land (daily boards only) on both maps', ok, detail);
  const series = { mission: 'ff-land-series', score: 2700, stars: 2, ac: 'a320neo', sid: SID };
  const longest = ids.reduce((a, b) => (b.length > a.length ? b : a), '');
  check(`shipped rules: every board's assisted variant (as-, weekly w-<week>-as-) fits the 40-character id limit (longest ${longest})`,
    ids.every((id) => `w-202653-as-${id}`.length <= 40) && checkScore({ mission: 'as-ff-daily-land', score: 1800, stars: 3, ac: 'b737', sid: SID, day: '20260924' }, sctx).ok
    && checkScore({ mission: 'as-ff-daily-land', score: 1800, stars: 3, ac: 'b737', sid: SID }, sctx).error === 'day');
  check('shipped rules ff-land-series / ff-daily-land: 3 × 100 × 10 max, any aircraft; the daily landing only with a day',
    checkScore(series, sctx).ok && checkScore({ ...series, score: 3400 }, sctx).error === 'score' && checkScore({ ...series, ac: 'uh60' }, sctx).ok
    && checkScore({ mission: 'ff-daily-land', score: 1800, stars: 3, ac: 'b737', sid: SID, day: '20260924' }, sctx).ok
    && checkScore({ mission: 'ff-daily-land', score: 1800, stars: 3, ac: 'b737', sid: SID }, sctx).error === 'day'
    && checkTop({ mission: 'ff-daily-land', day: '20260924' }, sctx).ok);
  const { WEEKLY_POOL, weeklyPick } = await import('../src/retention/weekly.js');
  const bad = WEEKLY_POOL.filter((p) => !SHIPPED.missions[p.ff ? p.board : p.mission] || (p.ff && !p.spawn)).map((p) => p.ff || p.mission);
  const wp = weeklyPick('202639');
  const shippedWeekly = SHIPPED.weekly && SHIPPED.weekly.back >= 1 && SHIPPED.weekly.ttlDays >= 7;
  check('shipped rules: weekly and assisted boards on; every weekly pool entry is a known board and fits the id limit (also assisted: w-<week>-as-<base>)',
    shippedWeekly && SHIPPED.assisted === true && bad.length === 0 && WEEKLY_POOL.every((p) => `w-202653-as-${p.ff ? p.board : p.mission}`.length <= 40)
    && checkTop({ mission: wp.board }, { ...sctx, now: NOW }).ok, bad.join(' '));
}

// ---- handler on the in-memory store ------------------------------------------------------------------------------
const SALT = 'x'.repeat(48);
let clock = NOW;
const db = createMemoryDb();
const app = createApp({ db, salt: SALT, rules: RULES, stage: 'staging', origins: ['https://staging.example'], now: () => clock, limits: { post: 5, get: 8 } });
const IP = '203.0.113.77';
function post(body, { ip = IP, headers = {}, raw } = {}) {
  return app({
    requestContext: { http: { method: 'POST' } }, rawPath: '/api/score',
    headers: { 'content-type': 'application/json', 'cloudfront-viewer-address': `${ip}:4444`, origin: 'https://staging.example', 'sec-fetch-site': 'same-origin', ...headers },
    body: raw !== undefined ? raw : JSON.stringify(body), isBase64Encoded: false,
  });
}
function get(query, { ip = IP, method = 'GET', path = '/api/top' } = {}) {
  return app({ requestContext: { http: { method } }, rawPath: path, headers: { 'cloudfront-viewer-address': `${ip}:1` }, queryStringParameters: query });
}
const J = (r) => JSON.parse(r.body);

let r = await post({ ...good, score: 3000, stars: 2, name: 'Çağrı' });
check('POST: first score stored', r.statusCode === 200 && J(r).improved && J(r).rank === 1 && J(r).name === 'Çağrı' && J(r).top.length === 1, r.body);
check('POST: no-store', r.headers['cache-control'] === 'no-store');
clock += 1000;
r = await post({ ...good, score: 2000, stars: 1, name: 'Çağrı' });
check('POST: worse score keeps the best', r.statusCode === 200 && !J(r).improved && J(r).best.score === 3000 && J(r).rank === 1, r.body);
clock += 1000;
r = await post({ ...good, score: 4500, stars: 3, name: 'Çağrı' });
check('POST: better score replaces', J(r).improved && J(r).best.score === 4500 && J(r).best.stars === 3, r.body);
clock += 61000;   // next minute: fresh rate-limit bucket
r = await post({ ...good, sid: 'OtherPlayerKey_000001', score: 4500, stars: 3 }, { ip: '198.51.100.1' });
check('POST: tie → the earlier entry ranks first', J(r).rank === 2 && J(r).top[0].name === 'Çağrı' && J(r).top[1].name === null, r.body);
r = await post({ ...good, sid: 'ThirdPlayerKey_000001', score: 4999, stars: 3, name: 'a m k' }, { ip: '198.51.100.2' });
check('POST: offensive name dropped, score kept anonymous', r.statusCode === 200 && J(r).nameRejected && J(r).name === null && J(r).rank === 1, r.body);
r = await get({ mission: 'ggb-ring', n: '10' });
check('GET top: order and fields', r.statusCode === 200 && J(r).entries.map((e) => e.score).join() === '4999,4500,4500' && J(r).entries[0].rank === 1
  && 'ac' in J(r).entries[0] && 'stars' in J(r).entries[0] && !('sk' in J(r).entries[0]) && !('rk' in J(r).entries[0]), r.body);
check('GET top: edge-cacheable', /s-maxage=30/.test(r.headers['cache-control']));
r = await post({ ...good, sid: 'DailyPlayerKey_000001', day: '20260924', score: 1200, stars: 1 }, { ip: '198.51.100.3' });
check('POST daily: separate board', J(r).rank === 1 && J(r).top.length === 1, r.body);
const daily = [...db.items.values()].find((it) => it.pk === 'b#ggb-ring#20260924');
check('POST daily: expires 31 days after its day', daily && daily.exp === Date.UTC(2026, 8, 24) / 1000 + 31 * 86400);
check('POST: all-time entries do not expire', [...db.items.values()].filter((it) => it.pk === 'b#ggb-ring').every((it) => it.exp === undefined));
r = await post({ mission: 'selftest', score: 5, stars: 0, ac: 'uh60', sid: 'SelftestPlayer_000001' }, { ip: '198.51.100.4' });
check('POST selftest: expires after a day', r.statusCode === 200 && [...db.items.values()].find((it) => it.pk === 'b#selftest').exp === Math.floor(clock / 1000) + 86400);
r = await get({ mission: 'ggb-ring', day: '20260924' });
check('GET top daily', J(r).entries.length === 1 && J(r).day === '20260924');
{   // weekly boards through the handler: stored as their own board, expiring 35 days after the week
  const wApp = createApp({ db, salt: SALT, rules: { ...RULES, weekly: { back: 8, ttlDays: 35 } }, stage: 'staging', now: () => clock, limits: { post: 5, get: 8 } });
  const wev = (body) => ({ requestContext: { http: { method: 'POST' } }, rawPath: '/api/score', body: JSON.stringify(body), isBase64Encoded: false,
    headers: { 'content-type': 'application/json', 'cloudfront-viewer-address': '198.51.100.9:1', 'sec-fetch-site': 'same-origin' } });
  const week = istWeek(clock);
  let w = await wApp(wev({ ...good, mission: `w-${week}-ggb-ring`, sid: 'WeeklyPlayerKey_00001', score: 2600, stars: 2 }));
  const it = [...db.items.values()].find((x) => x.pk === `b#w-${week}-ggb-ring`);
  check('POST weekly: own board, expires 35 days after the week', w.statusCode === 200 && J(w).rank === 1 && it && it.exp === (weekStartMs(week) + 7 * 86400000 - 3 * 3600000) / 1000 + 35 * 86400, w.body);
  w = await wApp({ requestContext: { http: { method: 'GET' } }, rawPath: '/api/top', headers: { 'cloudfront-viewer-address': '198.51.100.9:1' }, queryStringParameters: { mission: `w-${week}-ggb-ring` } });
  check('GET top weekly', w.statusCode === 200 && J(w).entries.length === 1 && J(w).entries[0].score === 2600 && J(w).mission === `w-${week}-ggb-ring`, w.body);
  w = await wApp(wev({ ...good, mission: 'w-202601-ggb-ring', sid: 'WeeklyPlayerKey_00002', score: 2600, stars: 2 }));
  check('POST weekly: a past week → 400 week', w.statusCode === 400 && J(w).error === 'week', w.body);
  // assisted boards through the handler: separate from the base board, nickname added afterwards names the entry
  const aApp = createApp({ db, salt: SALT, rules: { ...RULES, weekly: { back: 8, ttlDays: 35 }, assisted: true }, stage: 'staging', now: () => clock, limits: { post: 5, get: 8 } });
  const aev = (body) => ({ ...wev(body), headers: { ...wev(body).headers, 'cloudfront-viewer-address': '198.51.100.10:1' } });
  let a = await aApp(aev({ ...good, mission: 'as-ggb-ring', sid: 'AssistedPlayerKey_001', score: 1500, stars: 1 }));
  const main = [...db.items.values()].filter((x) => x.pk === 'b#ggb-ring').length;
  check('POST assisted: own board as-<board>, ranked alone, the base board untouched', a.statusCode === 200 && J(a).rank === 1 && J(a).top.length === 1
    && [...db.items.values()].some((x) => x.pk === 'b#as-ggb-ring') && main === [...db.items.values()].filter((x) => x.pk === 'b#ggb-ring').length, a.body);
  a = await aApp(aev({ ...good, mission: 'as-ggb-ring', sid: 'AssistedPlayerKey_001', score: 1500, stars: 1, name: 'Pilot 1903' }));
  check('POST assisted: a nickname sent afterwards names the entry', J(a).name === 'Pilot 1903' && J(a).top[0].name === 'Pilot 1903', a.body);
  a = await aApp(aev({ ...good, mission: `w-${week}-as-ggb-ring`, sid: 'AssistedPlayerKey_001', score: 1500, stars: 1 }));
  const wit = [...db.items.values()].find((x) => x.pk === `b#w-${week}-as-ggb-ring`);
  check('POST assisted weekly: w-<week>-as-<base>, expires like the weekly board', a.statusCode === 200 && wit && wit.exp === it.exp, a.body);
  a = await aApp({ requestContext: { http: { method: 'GET' } }, rawPath: '/api/top', headers: { 'cloudfront-viewer-address': '198.51.100.10:1' }, queryStringParameters: { mission: 'as-ggb-ring' } });
  check('GET top assisted', a.statusCode === 200 && J(a).entries.length === 1 && J(a).entries[0].name === 'Pilot 1903' && J(a).mission === 'as-ggb-ring', a.body);
}

// bad requests
const status = async (p, expect, label) => { const x = await p; check(label, x.statusCode === expect, `${x.statusCode} ${x.body}`); return x; };
await status(post(null, { raw: '{"mission":' }), 400, 'POST: malformed JSON → 400');
await status(post({ ...good, stars: 9 }), 400, 'POST: invalid field → 400');
await status(post(null, { raw: JSON.stringify({ ...good, pad: 'x'.repeat(1100) }) }), 413, 'POST: body > 1 KB → 413');
await status(post(good, { headers: { 'content-type': 'text/plain' } }), 415, 'POST: text/plain (cross-site simple request) → 415');
await status(post(good, { headers: { origin: 'https://evil.example' } }), 403, 'POST: foreign Origin → 403');
await status(post(good, { headers: { 'sec-fetch-site': 'cross-site' } }), 403, 'POST: cross-site fetch → 403');
await status(get({ mission: 'ggb-ring' }, { method: 'POST' }), 405, 'POST /api/top → 405');
await status(get({}, { path: '/api/score' }), 405, 'GET /api/score → 405');
await status(get({}, { path: '/api/other' }), 404, 'unknown path → 404');
await status(get({ mission: 'ggb-ring', n: '7' }), 400, 'GET top: bad n → 400');
{   // error answers name the field only (no stack, no internals) and carry the JSON-only headers
  const e1 = await post(null, { raw: '{"mission":' });
  check('POST: malformed JSON → {"error":"json"} only', e1.body === '{"error":"json"}', e1.body);
  const e2 = await post({ ...good, day: ['20260924'] });
  check('POST: day as an array → 400 day', e2.statusCode === 400 && J(e2).error === 'day', e2.body);
  const e3 = await post({ ...good, score: 1e308 });
  check('POST: absurd score → 400 score', e3.statusCode === 400 && J(e3).error === 'score', e3.body);
  const e4 = await post(null, { raw: Buffer.from(JSON.stringify(good)).toString('base64') + 'x'.repeat(2000) });
  check('POST: oversized body refused before parsing (413)', e4.statusCode === 413, e4.body);
  const hdr = (x) => x.headers['content-security-policy'] === "default-src 'none'; frame-ancestors 'none'" && x.headers['x-content-type-options'] === 'nosniff'
    && x.headers['referrer-policy'] === 'no-referrer' && /^application\/json/.test(x.headers['content-type']);
  check('API answers: JSON-only security headers (200, 4xx)', hdr(e1) && hdr(await get({ mission: 'ggb-ring' }, { ip: '192.0.2.70' })) && hdr(await get({}, { path: '/x' })));
}
{   // junk costs no store write: malformed / invalid bodies are refused before the rate counter, and still hit the
    // per-container limit
  const jdb = createMemoryDb();
  let writes = 0;
  const counted = { ...jdb, hit: async (...a) => { writes++; return jdb.hit(...a); }, putBest: async (...a) => { writes++; return jdb.putBest(...a); } };
  const jApp = createApp({ db: counted, salt: SALT, rules: RULES, stage: 'staging', now: () => clock, limits: { post: 5, get: 8 } });
  const jev = (raw) => ({ requestContext: { http: { method: 'POST' } }, rawPath: '/api/score', body: raw, isBase64Encoded: false,
    headers: { 'content-type': 'application/json', 'cloudfront-viewer-address': '198.51.100.60:1', 'sec-fetch-site': 'same-origin' } });
  const codes = [];
  for (const raw of ['{', '[]', JSON.stringify({ ...good, stars: 9 }), JSON.stringify({ ...good, mission: 'nope' }), 'null', '{"a":1}', '{']) codes.push((await jApp(jev(raw))).statusCode);
  check('junk POSTs: 400 without any store write, 429 after the per-container limit', writes === 0 && codes.slice(0, 5).every((c) => c === 400) && codes.slice(5).every((c) => c === 429),
    `${writes} writes, ${codes.join()}`);
}
{   // a name stored before a filter change is hidden when the board is read (entry and score stay)
  const bdb = createMemoryDb();
  const bApp = createApp({ db: bdb, salt: SALT, rules: RULES, stage: 'staging', now: () => clock, limits: { post: 50, get: 50 } });
  const ev = (body, ip) => ({ requestContext: { http: { method: 'POST' } }, rawPath: '/api/score', body: JSON.stringify(body), isBase64Encoded: false,
    headers: { 'content-type': 'application/json', 'cloudfront-viewer-address': `${ip}:1`, 'sec-fetch-site': 'same-origin' } });
  await bApp(ev({ ...good, sid: 'StoredNamePlayer_0001', score: 4000, stars: 2, name: 'Deniz' }, '198.51.100.40'));
  await bApp(ev({ ...good, sid: 'StoredNamePlayer_0002', score: 3500, stars: 2, name: 'Kaan' }, '198.51.100.41'));
  for (const it of bdb.items.values()) if (it.n === 'Kaan') it.n = 'Øröspu';   // as if stored by an older filter
  const t = await bApp({ requestContext: { http: { method: 'GET' } }, rawPath: '/api/top', headers: { 'cloudfront-viewer-address': '198.51.100.42:1' }, queryStringParameters: { mission: 'ggb-ring' } });
  check('GET top: a stored name the filter now refuses is shown anonymous', J(t).entries.length === 2 && J(t).entries[0].name === 'Deniz' && J(t).entries[1].name === null
    && J(t).entries[1].score === 3500, t.body);
  const own = await bApp(ev({ ...good, sid: 'StoredNamePlayer_0002', score: 100, stars: 0 }, '198.51.100.43'));
  check('POST: the own entry\'s refused stored name is not echoed back', J(own).name === null && J(own).top[1].name === null, own.body);
}

// rate limits (POST: store counter per salted address+minute; GET: per container)
clock += 60000;
const burst = [];
for (let i = 0; i < 8; i++) burst.push((await post({ ...good, sid: `BurstPlayerKey_${String(i).padStart(6, '0')}`, score: 100 + i, stars: 0 }, { ip: '192.0.2.50' })).statusCode);
check('rate limit: POST burst → 429 after 5/min', burst.slice(0, 5).every((s) => s === 200) && burst.slice(5).every((s) => s === 429), burst.join());
const other = await post({ ...good, sid: 'OtherAddressKey_00001', score: 50, stars: 0 }, { ip: '192.0.2.51' });
check('rate limit: other address unaffected', other.statusCode === 200);
const v6a = await post({ ...good, sid: 'V6PlayerKey_000000001', score: 51, stars: 0 }, { ip: '2001:db8:1:2::1' });
check('rate limit: 429 carries Retry-After', (await post(good, { ip: '192.0.2.50' })).headers['retry-after'] > 0 && v6a.statusCode === 200);
for (let i = 0; i < 4; i++) await post({ ...good, sid: `V6PlayerKey_00000000${i + 2}`, score: 52 + i, stars: 0 }, { ip: `2001:db8:1:2::${i + 2}` });
check('rate limit: IPv6 counted per /64', (await post({ ...good, sid: 'V6PlayerKey_000000009', score: 60, stars: 0 }, { ip: '2001:db8:1:2:aaaa::9' })).statusCode === 429);
clock += 60000;
check('rate limit: next minute allowed again', (await post({ ...good, sid: 'BurstPlayerKey_000099', score: 99, stars: 0 }, { ip: '192.0.2.50' })).statusCode === 200);
const gets = [];
for (let i = 0; i < 10; i++) gets.push((await get({ mission: 'ggb-ring' }, { ip: '192.0.2.60' })).statusCode);
check('rate limit: GET burst → 429 after 8/min', gets.slice(0, 8).every((s) => s === 200) && gets.slice(8).every((s) => s === 429), gets.join());

// privacy: nothing identifying in the store
const dump = JSON.stringify([...db.items.values()]);
check('privacy: no address stored', !/203\.0\.113|198\.51\.100|192\.0\.2|2001:db8/.test(dump));
check('privacy: player keys stored only hashed', !dump.includes(SID) && !dump.includes('OtherPlayerKey'));
check('privacy: rate-limit keys are 20-bit buckets that differ per minute', (() => {
  const keys = [...db.items.values()].filter((it) => it.pk.startsWith('rl#')).map((it) => it.pk);
  return new Set(keys).size === keys.length && keys.length >= 4 && keys.every((k) => /^rl#\d+#[0-9a-f]{5}$/.test(k));
})());
const failing = createApp({ db: { ...db, putBest: async () => { throw Object.assign(new Error('boom 203.0.113.77'), { name: 'ProvisionedThroughputExceededException' }); } }, salt: SALT, rules: RULES, now: () => clock });
const logs = [];
const origError = console.error;
console.error = (...a) => logs.push(a.join(' '));
const fr = await failing({ requestContext: { http: { method: 'POST' } }, rawPath: '/api/score', headers: { 'content-type': 'application/json', 'cloudfront-viewer-address': '203.0.113.77:1' }, body: JSON.stringify(good) });
console.error = origError;
check('store failure → 503, log without request data', fr.statusCode === 503 && logs.length === 1 && !logs[0].includes('203.0.113') && !logs[0].includes(SID), logs.join('|'));
let threw = false;
try { createApp({ db, salt: 'short', rules: RULES }); } catch { threw = true; }
check('app refuses a missing/short salt', threw);

// ---- browser client (fake fetch, localStorage) --------------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, val) => store.set(k, String(val)), removeItem: (k) => store.delete(k) };
const calls = [];
let respond = null;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.includes('/api/')) return new Response('{}', { status: 404 });   // build.json in Node
  calls.push({ url: u, init });
  return respond(u, init);
};
const client = await import('../src/net/leaderboard.js');
// route the fake fetch into the real handler: the whole POST → store → response path
respond = async (url, init) => {
  const u = new URL(url, 'https://staging.example');
  const ev = {
    requestContext: { http: { method: init.method || 'GET' } }, rawPath: u.pathname,
    headers: { ...Object.fromEntries(Object.entries(init.headers || {}).map(([k, x]) => [k.toLowerCase(), x])), 'cloudfront-viewer-address': '203.0.113.200:1' },
    queryStringParameters: Object.fromEntries(u.searchParams), body: init.body, isBase64Encoded: false,
  };
  const res = await app(ev);
  return new Response(res.body, { status: res.statusCode, headers: res.headers });
};
clock += 60000;
const sub = await client.submitScore({ mission: 'ggb-ring', score: 4100.4, stars: 3, ac: 'f22', name: 'Deniz', sec: 70.26 });
check('client: submit → result', sub && sub.improved && sub.best.score === 4100 && sub.rank >= 1 && Array.isArray(sub.top), JSON.stringify(sub));
const sent = calls[calls.length - 1];
check('client: POST /api/score with JSON and the body SHA-256 (CloudFront OAC)', sent.url === '/api/score' && sent.init.method === 'POST'
  && sent.init.headers['content-type'] === 'application/json'
  && sent.init.headers['x-amz-content-sha256'] === createHash('sha256').update(sent.init.body).digest('hex'));
const key1 = JSON.parse(sent.init.body).sid;
await client.submitScore({ mission: 'ggb-ring', score: 10, stars: 0, ac: 'f22' });
check('client: player key persists in localStorage', key1 === store.get('gokyuzu.player') && JSON.parse(calls[calls.length - 1].init.body).sid === key1 && /^[A-Za-z0-9_-]{22}$/.test(key1));
check('client: accepted name remembered', client.savedName() === 'Deniz');
const tp = await client.topScores({ mission: 'ggb-ring', n: 15 });
check('client: top → entries, n rounded up to 20, fixed parameter order', tp && tp.entries.length >= 3 && calls[calls.length - 1].url === '/api/top?mission=ggb-ring&n=20', calls[calls.length - 1].url);
await client.topScores({ mission: 'ggb-ring', day: '2026-09-24' });
check('client: day normalized', calls[calls.length - 1].url === '/api/top?mission=ggb-ring&day=20260924&n=10');
{   // display livery: the flight's livery rides along for its aircraft only, comes back on the board entry
  client.setFlightLivery('f16', 'soloturk');
  const a = await client.submitScore({ mission: 'ggb-ring', score: 4990, stars: 3, ac: 'f16' });
  const body = JSON.parse(calls[calls.length - 1].init.body);
  check('client lv: sent with the flight\'s aircraft', body.lv === 'soloturk', JSON.stringify(body));
  check('client lv: stored and on the board entry + best', a && a.best.lv === 'soloturk' && a.top.some((e) => e.score === 4990 && e.lv === 'soloturk'), JSON.stringify(a));
  await client.submitScore({ mission: 'ggb-ring', score: 10, stars: 0, ac: 'f22' });
  check('client lv: not sent for another aircraft', !('lv' in JSON.parse(calls[calls.length - 1].init.body)));
  client.setFlightLivery('f16', '');
  await client.submitScore({ mission: 'ggb-ring', score: 10, stars: 0, ac: 'f16' });
  check('client lv: standard paint → none', !('lv' in JSON.parse(calls[calls.length - 1].init.body)));
  // a result kept from an earlier flight (a failed quiet submission offered again) sends its own livery, not the one
  // flown now: null = the standard paint (Codex P2: a standard F-16 score retried on a SoloTürk flight)
  client.setFlightLivery('f16', 'soloturk');
  await client.submitScore({ mission: 'ggb-ring', score: 11, stars: 1, ac: 'f16', lv: null });
  check('client lv: kept result with lv null → none even on a display-livery flight', !('lv' in JSON.parse(calls[calls.length - 1].init.body)));
  client.setFlightLivery('f16', '');
  await client.submitScore({ mission: 'ggb-ring', score: 12, stars: 1, ac: 'f16', lv: 'soloturk' });
  check('client lv: kept result with its own lv → sent on a standard-paint flight', JSON.parse(calls[calls.length - 1].init.body).lv === 'soloturk');
  const fl = await import('../src/net/flight-livery.js');
  client.setFlightLivery('f16', 'soloturk');
  check('flightLiveryFor: the flight\'s aircraft → its livery, another → null', fl.flightLiveryFor('f16') === 'soloturk' && fl.flightLiveryFor('nf5') === null);
  client.setFlightLivery('f16', '');
  check('flightLiveryFor: standard paint → null', fl.flightLiveryFor('f16') === null);
  const t = await client.topScores({ mission: 'ggb-ring' });
  check('client lv: old entries have no lv (shown as the aircraft)', t && t.entries.some((e) => !('lv' in e)) && t.entries.some((e) => e.lv === 'soloturk'), JSON.stringify(t && t.entries));
  const { acLabel } = await import('../src/missions/catalog.js');
  check('board label: livery team name, else the aircraft', acLabel('f16', 'soloturk') === 'SoloTürk' && acLabel('nf5', 'turkishstars') === 'Türk Yıldızları'
    && acLabel('f16') === 'F-16C' && acLabel('nf5', 'nope') === 'NF-5A' && acLabel('kaan') === 'KAAN' && acLabel('f35') === 'F-35A' && acLabel('f4', 'panterler') === 'F-4E 2020' && acLabel('zz') === 'zz');
}
check('client: invalid submission → null', (await client.submitScore({ mission: 'ggb-ring', score: 1, stars: 3, ac: 'f16' })) === null);
respond = async () => new Response('<html>404</html>', { status: 404, headers: { 'content-type': 'text/html' } });
check('client: no service (404 page) → null', (await client.submitScore({ mission: 'ggb-ring', score: 1, stars: 0, ac: 'f16' })) === null && (await client.topScores({ mission: 'ggb-ring' })) === null);
respond = async () => new Response('<Error/>', { status: 200, headers: { 'content-type': 'application/xml' } });
check('client: non-JSON 200 → null', (await client.topScores({ mission: 'ggb-ring' })) === null);
respond = async () => { throw new TypeError('Failed to fetch'); };
check('client: network error → null', (await client.topScores({ mission: 'ggb-ring' })) === null);
respond = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
const t0 = Date.now();
const slow = await client.topScores({ mission: 'ggb-ring' });
const waited = Date.now() - t0;
check('client: timeout after ~3 s → null', slow === null && waited >= 2900 && waited < 4000, `${waited} ms`);
store.clear();
globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
check('client: no localStorage → one key per page', client.playerKey() === client.playerKey() && /^[A-Za-z0-9_-]{22}$/.test(client.playerKey()));

// ---- report -------------------------------------------------------------------------------------------------------
const width = Math.max(...rows.map((x) => x.name.length));
for (const x of rows) console.log(`${x.ok ? 'PASS' : 'FAIL'}  ${x.name.padEnd(width)}  ${x.ok ? '' : x.detail}`);
const failed = rows.filter((x) => !x.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
