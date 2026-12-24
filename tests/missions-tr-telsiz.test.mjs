// The radio of the missions (src/missions/systems/sound/radio.js, radio-lines.js): what is said and when. One channel, the important first,
// old news dropped, no word over a warning, captions with and without sound. Run: node tests/missions-tr-telsiz.test.mjs  (nothing sounds)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRadio } from '../src/missions/systems/sound/radio.js';
import { EVENTS, GROUPS, SPEAKERS, BEARINGS, HOW, RECORDED, castOf, fileOf, groupsOf, takes, turnsOf, eventsOf, words } from '../src/missions/systems/sound/radio-lines.js';
import { MISSIONS, buildMission, useRunways } from '../src/missions/tr/catalog.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = [], check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const D = { who: 'lider', dir: 'sag', clock: 2, n: 2, brg: 18, km: 55, ft: 18000 };
const TAKES = takes(), BY = new Map(TAKES.map((t) => [t.file, t]));

// ---- the words ---------------------------------------------------------------------------------------------------------------------------
check('every take has a file of its own', BY.size === TAKES.length, `${TAKES.length} takes`);
{ const seen = new Set(), twice = TAKES.filter((t) => { const k = `${t.who} ${t.text}`; const had = seen.has(k); seen.add(k); return had; }); check('nobody has the same words for two things', !twice.length, twice.map((t) => t.text).join(' | ')); }
{ const few = Object.entries(GROUPS).filter(([, by]) => Math.max(...Object.values(by).map((l) => l.length)) < 3).map(([g]) => g); check('three ways to say everything', !few.length, few.join(' '));
  const often = ['iki/kilit', 'lider/kilit', 'iki/kacti', 'lider/kir-sag', 'lider/kir-sol', 'iki/kirdi-sag', 'iki/kirdi-sol', 'iki/kirdi-asagi', 'iki/kirdi-yukari'].filter((g) => Object.values(GROUPS[g]).flat().length < 6); check('six for what is heard often', !often.length, often.join(' ')); }
check('everybody who speaks has a name on the screen', TAKES.every((t) => SPEAKERS[t.who]));
{ const lone = Object.entries(GROUPS).filter(([, by]) => Object.values(by).some((l) => l.length < 2)).map(([g]) => g); check('nothing has only one way to be said', !lone.length, lone.join(' ')); }
{ const thin = []; for (const [name, E] of Object.entries(EVENTS)) for (const turns of Array.isArray(E.turns) ? [E.turns] : Object.values(E.turns)) { let n = 1; for (const p of turns.filter((x) => !x.endsWith('?'))) for (const q of p.split('+')) { const g = q.replace('mate/', 'uc/').replace('{six}', 'kir').replace('{er}', '').replace('{far}', '').replace('{dir}', 'sag').replace('{clock}', 2).replace('{n}', 'iki'); if (GROUPS[g]) n *= Object.values(GROUPS[g]).reduce((k, l) => k + l.length, 0); } if (n < 2) thin.push(name); } check('every event has more than one course', !thin.length, thin.join(' ')); }
{ const no = /füze|missile|fox|ateş|atış|vur(?!g)|düşür|öldür|yunan|türk|düşman|(?<!\p{L})lan(?!\p{L})|aptal|salak/iu, bad = TAKES.filter((t) => no.test(t.text)); check('no missile, no launch, no shot at anybody, no nation, no insult', !bad.length, bad.map((t) => t.text).join(' | ')); }
{ const long = TAKES.filter((t) => t.text.length > (t.who === 'bhm' ? 92 : t.who === 'f4' ? 66 : 52)); check('short sentences, as on a real channel', !long.length, long.map((t) => t.text).join(' | ')); }
{ const strain = TAKES.filter((t) => t.how === 'yuk' && t.text.length > 34); check('under load: a few words at a time', !strain.length, strain.map((t) => t.text).join(' | ')); }

// ---- events and their values ----------------------------------------------------------------------------------------------------------------
{ const mute = Object.keys(EVENTS).filter((e) => ![D, { ...D, who: 'iki' }, { ...D, who: 'mavi' }].some((d) => turnsOf(e, d, () => 0))); check('every event can be said', !mute.length, mute.join(' ')); }
for (const dir of ['sag', 'sol']) check(`check-six ${dir}: he is told to break to that side`, turnsOf('check-six', { dir }, () => 0)[0][0] === `lider/kir-${dir}` && GROUPS[`lider/kir-${dir}`].telas.every((t) => (dir === 'sag' ? /sağa/i : /sola/i).test(t) && !(dir === 'sag' ? /sola/i : /sağa/i).test(t)));
{ const wrong = []; for (let h = 1; h <= 12; h++) { const g = turnsOf('visual', { clock: h }, () => 0)[0][0]; if (!GROUPS[g] || !GROUPS[g].telas.every((t) => t.includes(`Saat ${words(h)}!`))) wrong.push(h); } check('a clock position is the one that was seen', !wrong.length, wrong.join(' ')); }
{ const text = (d) => turnsOf('contact', d, () => 0)[0].map((p) => (typeof p === 'string' ? GROUPS[p].sakin[0] : p.text)).join(' ');
  check('a contact says bearing, miles, height as they are', text({ brg: 18, km: 55, ft: 18200, n: 2 }) === 'Poyraz, BHM. İki tanımsız uçak. İstikamet 020, 30 mil (56 km), irtifa 18.000 ft. Sınıra yaklaşıyorlar.', text({ brg: 18, km: 55, ft: 18200, n: 2 }));
  check('north is 360, 4° too, 356° too', [0, 4, 356, 360, -3].every((brg) => /İstikamet 360,/.test(text({ brg, km: 20, ft: 9000, n: 1 }))));
  check('what nobody measured is left out', text({ n: 1 }) === 'Poyraz, BHM. Bir tanımsız uçak. Sınıra yaklaşıyor.' && text({ n: 1, brg: NaN, km: null, ft: undefined }) === text({ n: 1 }), text({ n: 1 }));
  check('… and what there is no take for: 200 km, 300 ft, 60,000 ft; nobody counted them: no number', !/mil|ft/.test(text({ n: 1, km: 200, ft: 300 })) && !/ft/.test(text({ n: 1, ft: 60000 })) && text({}).startsWith('Poyraz, BHM. Tanımsız temas.'), text({ n: 1, km: 200, ft: 300 }));
  let worst = 0; for (let km = 6; km <= 110; km++) { const m = +/(\d+) mil/.exec(text({ brg: 10, km, ft: 9000, n: 1 }))[1]; worst = Math.max(worst, Math.abs(m * 1.852 - km) / km); } check('the miles are right within an eighth', worst < 0.125, `${(worst * 100).toFixed(1)} %`); check('every bearing has a take', BEARINGS.length === 36 && BEARINGS.every((b) => BY.has(`missions/radio/bhm/yon-${String(b).padStart(3, '0')}`))); }
check('a break nobody saw the side of is not said', turnsOf('breaks', { dir: null }) === null && turnsOf('visual', { clock: null }) === null);
check('how many are left decides the word at the line', turnsOf('crossed', { n: 1 }, () => 0)[0][0] === 'lider/gecti-var' && turnsOf('crossed', { n: 0 }, () => 0)[0][0] === 'lider/gecti-son');
check('nobody knows it: false, no error', createRadio().say('no-such-event') === false && turnsOf('no-such-event') === null);

// ---- the channel -----------------------------------------------------------------------------------------------------------------------------
/** A voice that keeps a list: { file(s), t, end } */
function booth({ here = () => true, recorded = true, seed = 3, sec = 2 } = {}) {
  const b = { t: 0, air: [], shown: [], under: [], asked: new Set(), o: { g: 1, alarm: false, tone: 0, lock: 0, still: false } };
  const voice = { load: (f) => b.asked.add(f), ready: (f) => b.asked.has(f) && here(f), drop: (f) => b.asked.delete(f), talk() {}, under: (k) => { if (k !== b.under.at(-1)) b.under.push(k); },
    start(files) { const s = typeof sec === 'function' ? sec(files) : sec; b.air.push({ files, who: files[0].split('/')[2], t: b.t, end: b.t + s, prio: 0 }); return s; }, cut() { const a = b.air.at(-1); if (a.end > b.t + 1e-6) a.cut = true; a.end = Math.min(a.end, b.t); }, get on() { return !b.dead && b.air.length > 0 && b.air.at(-1).end > b.t - 0.1; } };
  b.r = createRadio({ voice, recorded, random: rnd(seed), show: (text, s) => b.shown.push({ t: b.t, text, s }) });
  b.go = (s, each, dt = 1 / 60) => { for (let i = 0; i < Math.round(s / dt); i++) { b.t += dt; if (each) each(b.t); b.r.step(dt, b.o); } };
  b.group = (a) => a.files[0].replace(/^missions\/radio\//, '').replace(/_[sty]\d+$/, ''); b.said = () => b.air.map(b.group);
  return b;
}
{ const b = booth(); b.r.say('sort', D); b.go(8); check('leader, then his number two', b.said().join() === 'lider/bolus,iki/iki-bende'); const q = b.air[1].t - b.air[0].end; check('… an answer comes after a breath', q > 0.2 && q < 0.7, q.toFixed(2)); check('… both are written, with their names', /^Lider: /.test(b.shown[0].text) && /^Sen: /.test(b.shown[1].text)); }
{ const b = booth(); b.r.say('sort', D); b.go(0.5); b.r.say('check-six', { dir: 'sol' }); b.go(0.2); check('somebody behind the player: cuts what is being said', b.air[0].cut && b.said()[1] === 'lider/kir-sol' && b.air[1].t - 0.5 < 0.4, b.said().join()); b.go(8); check('… and the other exchange is not taken up again', !b.said().includes('iki/iki-bende')); }
{ const b = booth(); b.r.say('check-six', { dir: 'sag' }); b.go(0.3); b.r.say('lock', { who: 'iki' }); b.go(1); check('the lesser one waits', b.air.length === 1 && !b.air[0].cut); }
{ const b = booth({ sec: 5 }); b.r.say('turning', D); b.go(0.3); b.r.say('lock', { who: 'lider' }); b.go(20); check('waited longer than two seconds: not said any more, not written', b.air.length === 1 && b.shown.every((x) => !/kilit|arkas/i.test(x.text)), b.said().join()); }
{ const b = booth({ sec: 5 }); b.r.say('recall', D); b.go(0.3); b.r.say('turning', D); b.go(20); check('… but what the player has to know is written', !b.said().includes('lider/donuyor') && b.shown.some((x) => GROUPS['lider/donuyor'].telas.includes(x.text.replace('Lider: ', ''))), b.shown.map((x) => x.text).join(' | ')); }
{ const b = booth(); b.o.alarm = true; b.r.say('back', D); b.go(1.5); const quiet = b.air.length === 0; b.o.alarm = false; b.go(1); check('the aircraft warns: nobody begins, afterwards he does', quiet && b.air.length === 1); }
{ const b = booth(); b.r.say('back', D); b.go(0.2); b.o.tone = 1; b.go(0.2); b.o.alarm = true; b.go(0.2); b.o.alarm = false; b.o.tone = 0; b.go(0.2); check('a warning during a word: he goes on, below an alert of the aircraft', b.under.join() === '1,0.8,0.4,1', b.under.join()); b.r.reset(); b.under.length = 0; b.r.say('back', D); b.go(0.3); b.o.lock = 0.3; b.go(0.2); b.o.lock = 0.7; b.go(0.2); check('… so does a lock that is nearly there', b.under.join() === '1,0.8', b.under.join()); }
{ const b = booth(); b.o.still = true; b.r.say('back', D); b.go(10); check('near a monument: not a word', !b.air.length); }
{ const b = booth(); b.r.say('contact', D); b.go(6); b.r.say('breaks', { dir: 'sag' }); b.go(0.5); const early = b.said().includes('iki/kirdi-sag'); check('what need not be said is said only into silence', !early); }
{ const b = booth(); b.o.g = 6; b.r.say('lock-lost'); b.go(3); b.r.say('check-six', { dir: 'sag' }); b.go(9); const mine = b.air.filter((a) => a.who === 'iki'), lead = b.air.filter((a) => a.who === 'lider'); check('at six g the pilot strains, his leader speaks as always', mine.length && mine.every((a) => /_y\d$/.test(a.files[0])) && lead.every((a) => /_t\d$/.test(a.files[0])), b.air.map((a) => a.files[0].slice(15)).join(' ')); }
{ const b = booth(); b.o.g = 1; for (let i = 0; i < 6; i++) { b.r.say('lock', { who: 'iki' }); b.go(12); } check('at one g he does not', b.air.length === 6 && b.air.every((a) => /_t\d$/.test(a.files[0]))); let same = 0; for (let i = 1; i < b.air.length; i++) if (b.air[i].files[0] === b.air[i - 1].files[0]) same++; check('never the same words twice running', same === 0); }
{ const b = booth(); for (let i = 0; i < 10; i++) { b.r.say('lock', { who: 'iki' }); b.go(1); } check('the same news again and again: once', b.air.length <= 2, b.air.length); }
{ const b = booth({ here: () => false }); b.r.say('back', D); b.go(1.5); const wait = b.shown.length === 0; b.go(0.5); check('its file is late: written before it is old news, not said over later', wait && b.shown.length === 1 && !b.air.length); }
{ const a = booth(), c = booth({ recorded: false }); for (const b of [a, c]) { b.r.say('sort', D); b.go(10); } check('without voices the same words are written, one after the other', c.shown.length === a.shown.length && !c.air.length && !c.asked.size && c.shown[1].t - c.shown[0].t > 1.2, c.shown.map((x) => `${x.t.toFixed(1)} ${x.text}`).join(' | ')); }
{ const b = booth({ sec: 7 }); b.r.say('contact', D); b.go(9); const p = b.shown.filter((x) => /^BHM/.test(x.text)); check('a long report is written in pages, as it is spoken', p.length >= 2 && p.every((x) => x.text.length <= 70) && p[1].t - p[0].t > 1.5, p.map((x) => `${x.t.toFixed(1)} ${x.text}`).join(' | ')); }
{ const b = booth(); b.r.say('home', D); b.r.say('lock', { who: 'iki' }); b.r.say('landed', D); b.r.finish(); b.go(9); check('the run is over: the last words are still said, the fight\'s are not', b.said().includes('kule/yerde') && !b.said().includes('iki/kilit') && b.r.say('back', D) === false, b.said().join()); }
{ const b = booth(); b.r.say('hit', { who: 'mavi' }); b.r.say('over', { who: 'mavi' }); b.r.finish(); b.go(12); check('… the referee says who has won', b.said().includes('hakem/mavi-kazandi'), b.said().join()); }
{ const b = booth(); b.r.say('contact', D); b.go(1); b.r.reset(); b.go(5); check('a new start: silence, the channel is free', b.air[0].cut && b.air.length === 1 && b.r.say('contact', D) && !b.r.speaking); }

// what the referee found (24 December)
{ const b = booth({ sec: 3 }); b.r.say('turning', D); b.go(0.5); b.r.say('check-six', { dir: 'sag' }); b.go(0.5); check('"behind you" cuts also what is nearly as important', b.said().join() === 'lider/donuyor,lider/kir-sag' && b.air[0].cut, b.said().join()); }
{ const b = booth({ sec: 3 }); b.r.say('help', D); b.go(2.9); b.r.say('check-six', { dir: 'sag' }); b.go(0.8); check('… and goes before an answer', b.said()[1] === 'lider/kir-sag', b.said().join()); }
{ const b = booth({ sec: 3 }); b.r.say('recall', D); b.go(0.5); b.r.say('low'); b.go(0.6); check('"too low" is said at once', b.said()[1] === 'lider/topla', b.said().join()); }
{ const b = booth(); b.o.alarm = true; b.r.say('low'); b.go(0.3); check('… and written at once while the aircraft itself warns', b.shown.length === 1 && !b.air.length); }
{ const b = booth({ sec: 9 }); b.r.say('low'); b.go(0.1); b.r.say('check-six', { dir: 'sag' }); b.go(12); check('a warning that is old is not even written', b.shown.length === 1, b.shown.map((x) => x.text).join(' | ')); }
{ const b = booth({ sec: 4 }); b.r.say('wing-out', D); b.go(0.3); b.r.say('low'); b.go(9); check('who was cut short at once is written afterwards', b.shown.filter((x) => GROUPS['lider/ayriliyor'].sakin.includes(x.text.slice(7))).length === 2 && b.air.length === 2, b.shown.map((x) => x.text).join(' | ')); }
{ const b = booth({ sec: 4 }); b.r.say('contact', D); b.go(1); b.dead = true; b.go(0.1); const off = b.air[0].cut && !b.r.heard; b.go(3); b.dead = false; b.go(1); check('silenced in the middle of a word: that voice does not come back, the words go on', off && b.shown.length > 1); }
{ const b = booth(); b.r.say('home', D); b.go(0.4); b.r.finish(true); b.go(1); check('won: the last words at once, without an answer', b.said().join() === 'lider/eve', b.said().join()); b.go(6); check('… then nobody waits any more', !b.r.speaking && !b.r.waiting && b.air.length === 1); }
{ const b = booth(); b.r.say('check-six', { dir: 'sag' }); b.r.say('recall', D); b.go(0.5); b.r.finish(false); b.go(6); check('lost: nobody speaks on', b.air.length === 1 && b.air[0].cut && !b.r.speaking && !b.r.waiting, b.said().join()); }
{ const b = booth(); b.r.say('lock', { who: 'lider' }); b.go(3); b.r.say('lock', { who: 'iki' }); b.go(3); check('his lock does not keep the player from telling his own', b.said().join() === 'lider/kilit,iki/kilit', b.said().join()); }
{ const r = createRadio({ recorded: false, only: ['back'] }); check('a mission\'s own list holds for everything', r.say('back', D) && r.say('low') === false); }

{ const b = booth(), heads = []; for (let i = 0; i < 12; i++) { b.r.say('contact', D); b.go(14); } for (const a of b.air) if (/temas-/.test(a.files[0])) heads.push(a.files[0], a.files.at(-1)); check('a joined sentence begins and ends differently every time', heads.length === 24 && heads.every((f, i) => i < 2 || f !== heads[i - 2]), heads.length); }

// ---- ten evenings of everything ----------------------------------------------------------------------------------------------------------------
{ let over = 0, same = 0, busy = 0, total = 0, n = 0, late = 0, warned = 0, order = 0, long = 0, under = 0; const names = Object.keys(EVENTS), kept = [], WORDS = new Map(TAKES.map((t) => [`${SPEAKERS[t.who]}: ${t.text}`, t])), LONG = [...WORDS.keys()]; let found = 0;
  for (let seed = 1; seed <= 10; seed++) { const r = rnd(seed * 77), b = booth({ seed, sec: (f) => f.length * 0.8 + 0.9 }), at = new Map(), lastOf = new Map(); let next = 1;
    b.go(600, (t) => { if (t > next) { next = t + 0.3 + r() * 8; const e = names[Math.floor(r() * names.length)]; b.r.say(e, { ...D, who: r() < 0.5 ? 'lider' : 'iki', dir: ['sag', 'sol', 'asagi', 'yukari'][Math.floor(r() * 4)], clock: 1 + Math.floor(r() * 12), n: Math.floor(r() * 4) }); at.set(e, t); } b.o.g = 1 + 6 * r(); b.o.alarm = t % 60 < 4; b.o.tone = t % 23 < 1 ? 1 : 0; });
    for (let i = 0; i < b.air.length; i++) { const a = b.air[i]; n++; busy += a.end - a.t; if (i && a.t < b.air[i - 1].end - 1e-6) over++; if (a.t % 60 < 4) warned++; if (a.files.some((f) => !BY.has(f))) long++; }
    for (let i = 0; i < b.shown.length; i++) { let text = b.shown[i].text; while (!WORDS.has(text) && i + 1 < b.shown.length && text.length < 200 && LONG.some((w) => w.startsWith(`${text} `))) text += ` ${b.shown[++i].text.replace(/^\S+: /, '')}`;      // (a long one is written in pages)
      const t = WORDS.get(text); if (!t || t.edge) continue; found++; const l = t.file.replace(/\d+$/, ''); if (lastOf.get(l) === t.file) same++; lastOf.set(l, t.file); }      // (what is only written counts too)
    total += 600; kept.push(b.asked.size); }
  check('two never speak at once', over === 0, `${n} sentences`); check('nobody begins over the aircraft\'s own warning', warned === 0, warned); check('no words twice running', same === 0 && found > 900, `${same} of ${found}`); check('only takes there are', long === 0);
  check('there is quiet on the channel', busy / total < 0.62, `${Math.round(100 * busy / total)} % of a test that never stops asking`); check('few takes are kept in memory at a time', Math.max(...kept) < 130, Math.max(...kept)); }

// ---- who is there ------------------------------------------------------------------------------------------------------------------------------
{ const lead = { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] } }, alone = { systems: ['air'], air: {} }, mate = { systems: ['air'], air: { cast: [{ wing: true }] } }, sober = { systems: ['air'], air: { refuel: true, cast: [{ wing: true }] } }, match = { combat: { shots: true, first: 2, units: [{ side: 'red' }] } };
  const who = (m, e, d = {}) => (turnsOf(e, d, () => 0, castOf(m)) || []).map((t) => t[0]).join();
  check('too close: the second man says it, or the centre, or the leader', who(mate, 'too-close') === 'uc/yakin' && who(sober, 'too-close') === 'dort/yakin' && who(alone, 'too-close') === 'bhm/yakin' && who(lead, 'too-close') === 'bhm/yakin');
  check('… and how far to stay from an airliner', who(mate, 'too-close', { n: 300 }) === 'uc/yakin-300' && who(alone, 'too-close', { n: 300 }) === 'bhm/yakin-300' && who(alone, 'too-close', { n: 45 }) === 'bhm/yakin');
  check('nobody says "komutanım" where there is none', who(alone, 'recall') === 'bhm/geri-don,iki/anlasildi' && who(alone, 'home') === 'bhm/eve' && who(mate, 'home') === 'uc/eve' && who(lead, 'home') === 'lider/eve,iki/sag-olun', who(alone, 'recall'));
  check('one against one: the referee sees to height and area', who(match, 'low') === 'hakem/topla' && who(match, 'edge').startsWith('hakem/saha') && who(match, 'back') === '' && who(match, 'check-six', { dir: 'sag' }) === '');
  const reach = new Set(), seen = (m, ev) => { for (const g of groupsOf(ev, castOf(m))) for (const how in GROUPS[g]) GROUPS[g][how].forEach((x, i) => { if (!(how === 'telas' && GROUPS[g].sakin) && !(how === 'sakin' && GROUPS[g].telas)) reach.add(fileOf(g, how, i)); }); };
  for (const m of [lead, alone, mate, sober, match, { combat: { steps: [1], units: [] } }]) seen(m, Object.keys(EVENTS));
  const never = TAKES.filter((t) => !t.part && !reach.has(t.file)); check('nothing is spoken for the drawer: every take can be heard somewhere', !never.length, never.slice(0, 8).map((t) => t.file).join(' ')); }

// ---- the missions --------------------------------------------------------------------------------------------------------------------------------
useRunways(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tr/runways.json'), 'utf8')));
{ const talk = [], wrong = [], own = [], man = fs.existsSync(path.join(ROOT, 'assets/audio/manifest.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/manifest.json'), 'utf8')) : {}; let most = 0, which = '';
  for (const m of MISSIONS) { const b = buildMission(m.id), ev = eventsOf(b); if (Array.isArray(m.radio) && ev.join() !== m.radio.join()) own.push(m.id); if (ev.length) talk.push(m.id); if ((b.tribute || m.tribute) && ev.length) wrong.push(m.id); if (ev.some((e) => !EVENTS[e])) wrong.push(m.id);
    if (ev.length) { const by = castOf(b), groups = groupsOf(ev, by), kb = TAKES.filter((t) => t.part ? ev.some((e) => /contact|target|drone$/.test(e)) : groups.has(t.group)).reduce((k, t) => k + (man[t.file] ? man[t.file].m4a : 0), 0); if (kb > most) { most = kb; which = m.id; }
      for (const e of ev) { const T = EVENTS[e].turns; if (!['wing-up', 'join'].includes(e) && !(Array.isArray(T) ? ['lider'] : Object.keys(T)).some((who) => turnsOf(e, { ...D, who }, () => 0, by))) wrong.push(`${m.id}: ${e}`); } } }
  check('a mission\'s own list comes through', !own.length, own.join(' '));
  check('nobody speaks on a commemorative flight', !wrong.length, wrong.join(' ')); check('the eight fights and the alert force have a radio', ['tr-ege-onleme', 'tr-ege-it-dalasi', 'tr-ege-kesif', 'tr-kilitten-kurtul', 'tr-kartal-1e1', 'tr-kartal-2ye2', 'tr-alcak-hedef', 'tr-iha', 'tr-alarm', 'tr-nobet'].filter((x) => !talk.includes(x)).every((x) => /^tr-ege/.test(x)), talk.join(' ')); check('a mission\'s voices stay under 3 MB', most < 3072, `${which} ${Math.round(most)} KB`);
  if (RECORDED) { const gone = TAKES.filter((t) => !man[t.file]); check('every take is there', !gone.length, gone.slice(0, 5).map((t) => t.file).join(' ')); }
  const old = Object.keys(man).filter((f) => f.startsWith('missions/radio/') && !BY.has(f)); check('no take is there that nobody says any more', !old.length, old.slice(0, 5).join(' ')); }

const bad = rows.filter((r) => !r.ok);
for (const r of rows) if (!r.ok || process.argv.includes('--all')) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail !== '' ? ` (${r.detail})` : ''}`);
console.log(`missions-tr-telsiz: ${rows.length - bad.length}/${rows.length}`);
process.exit(bad.length ? 1 : 0);
