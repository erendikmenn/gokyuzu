// The two languages (src/i18n/): every text the game shows has its English, nothing Turkish is shown without going through the table, and the
// page opens in the right one of the two.   Run: node tests/i18n.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { transform } from 'esbuild';
import { $t, tr, setEnglish, LANG, LOCALE, DECIMAL, THOUSANDS } from '../src/i18n/index.js';
import * as en from '../src/i18n/en.js';
import { crashText } from '../src/i18n/crash.js';
import { countryLanguage, browserLanguage, pickLanguage, chooseLanguage, reloadPage } from '../src/i18n/language.js';
import { brakeHint } from '../src/ground/atc-panel.js';
import { GROUPS, SPEAKERS } from '../src/missions/systems/sound/radio-lines.js';

const SRC = new URL('../src/', import.meta.url);
const files = readdirSync(SRC, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js') && !f.startsWith('i18n/'));

// ---- the texts in the source: $t('…'), $t('…', 'context') and $t`…${…}…`, and every other string, also those inside a template's values
const plainText = (raw) => raw.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|n|.)/gs,
  (all, c, h1, h2, h3) => (h1 || h2 || h3 ? String.fromCodePoint(parseInt(h1 || h2 || h3, 16)) : c === 'n' ? '\n' : c));
const BEFORE_REGEX = /(^|[(,=:[!&|?{};+\-*%~^<>\n]|\breturn|\btypeof|\bcase)$/;
/** Reads code (without comments) from s[i] to its end, or to the } that closes a template's value; say(kind, text, end) for each string. */
function readCode(s, i, say) {
  const more = () => { if (i >= s.length) throw new Error('the reader of this test lost its way: a "/" it took for a regular expression?'); return true; };
  for (let deep = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") {
      const from = i;
      for (i++; more() && s[i] !== c; i++) if (s[i] === '\\') i++;
      say(s.slice(from - 3, from) === '$t(' ? 'text' : 'string', plainText(s.slice(from + 1, i)), i + 1);
    } else if (c === '`') {
      const mine = s.slice(i - 2, i) === '$t', given = s.slice(i - 3, i) === '$t(';      // (a text with a line break comes out like this)
      let key = '', n = 0;
      for (i++; more() && s[i] !== '`'; i++) {
        if (s[i] === '\\') { key += s[i] + s[++i]; continue; }
        if (s[i] !== '$' || s[i + 1] !== '{') { key += s[i]; continue; }
        key += `$${n++}`;
        i = readCode(s, i + 2, say);
      }
      say(mine ? 'template' : given && !n ? 'text' : 'string', plainText(key), i + 1);
    } else if (c === '/' && !/(\+\+|--)$/.test(s.slice(i - 2, i)) && BEFORE_REGEX.test(s.slice(Math.max(0, i - 8), i).trimEnd())) {
      for (let set = false; more();) {
        const r = s[++i];
        if (r === '\\') i++;
        else if (r === '[') set = true;
        else if (r === ']') set = false;
        else if (r === '/' && !set) break;
      }
    } else if (c === '{') deep++;
    else if (c === '}' && !deep--) return i;
  }
  return i;
}
const LETTERS = /[çğışöüÇĞİŞÖÜ]/;
const SAME = new Set(['Türkiye', '1914: Yeşilköy', '1914: Eskişehir']);      // (names)
const used = new Map(), unwrapped = [], unreadable = [];
for (const f of files) {
  const source = readFileSync(new URL(f, SRC), 'utf8');
  if (!/\$t|[çğışöüÇĞİŞÖÜ]/.test(source)) continue;
  const { code } = await transform(source, { charset: 'utf8', legalComments: 'none', minifyWhitespace: true });      // (without the comments)
  let calls = 0;
  const hear = (kind, text, end) => {
    if (kind === 'string') { unwrapped.push([f, text]); return; }
    if (kind === 'text') {
      calls++;
      const context = /^,\s*["']([^"']*)["']\)/.exec(code.slice(end, end + 40));
      if (context) text += `|${context[1]}`;
    }
    if (!used.has(text)) used.set(text, f);
  };
  try { readCode(code, 0, hear); } catch (e) { throw new Error(`${f}: ${e.message}`); }
  if (calls !== (code.match(/(?<![\w$])\$t\(/g) || []).length) unreadable.push(f);
}
assert.deepEqual(unreadable, [], '$t() takes a text written there, not a variable: use tr() for a text that comes from somewhere else');
assert.ok(used.size > 3000, `${used.size} texts found`);
for (const by of Object.values(GROUPS)) for (const lines of Object.values(by)) for (const l of lines) if (!used.has(l)) used.set(l, 'radio-lines.js');
for (const v of [...Object.values(SPEAKERS), 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on', 'on bir', 'on iki']) if (!used.has(v)) used.set(v, 'radio-lines.js');
used.set(/<title>(.*?)<\/title>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))[1], 'index.html');

setEnglish(en);
assert.deepEqual([LANG, LOCALE, DECIMAL, THOUSANDS], ['en', 'en-GB', '.', ',']);
// ($t() looks in the table only: a name or a pattern of en-names.js that fits does not help it. The radio lines are shown with tr().)
const missing = [...used].filter(([k, f]) => !Object.hasOwn(en.texts, k) && (f !== 'radio-lines.js' || tr(k) === k))
  .map(([k, f]) => `${f}: ${k}`);
assert.deepEqual(missing, [], 'texts without an English entry in src/i18n/en.js');
assert.deepEqual(Object.keys(en.texts).filter((k) => !used.has(k)), [], 'entries of src/i18n/en.js that nothing shows any more');
console.log(`PASS  each of the ${used.size} texts of the source has its English, and the table holds nothing else`);

const same = Object.entries(en.texts).filter(([k, e]) => e === k.split('|')[0] && LETTERS.test(k)).map(([k]) => k);
assert.deepEqual(same.filter((k) => !SAME.has(k)), [], 'English entries that are still Turkish');
// ---- an entry says the same things as its key: the values and the buttons
const marks = (s, re) => [...new Set(s.match(re) || [])].sort().join(' '), count = (s, c) => s.split(c).length;
const uneven = Object.entries(en.texts).filter(([k, v]) => marks(k, /\$\d/g) !== marks(v, /\$\d/g) || marks(k, /\{[a-z]\w*\}/g) !== marks(v, /\{[a-z]\w*\}/g)
  || count(k, '{') !== count(v, '{') || !v.trim() !== !k.trim());
assert.deepEqual(uneven, [], 'the values ($0) and buttons ({X}) of an entry are those of its key');
const spaces = Object.entries(en.texts).filter(([k, v]) => (/^\s/.test(k) && !/^[\s,.;:]/.test(v)) || (/\s$/.test(k) && !/\s$/.test(v)));
assert.deepEqual(spaces, [], 'a text that is joined to another keeps its space');
console.log('PASS  values, buttons and spaces are the same on both sides');

// ---- Turkish in a string that does not go through $t()
// Data (names of places, texts of the flight model: tr() translates them where they are shown), and files the game does not show.
const DATA = /^(flight\/(?!input)|sim\/|nav\/|ada\/|world-sf\/|maps\/(ist|tr|tr-fields|tr-starts|tr-places)\.js|maps\/world\/(chart-cities-data|widths)\.js|maps\/world-airports\/|aircraft\/|missions\/systems\/sound\/radio-lines\.js)/;
const NAMES = new Set([
  'İrtifa', 'İRTİFA', 'SoloTürk', 'GÖK-01', 'GÖK-01 · $0', 'registration TC-KUŞ', 'registration TC-GÖK', 'ACİL SAĞLIK',        // the game, call signs, the ambulance's paint
  'Bozdoğan', 'Gökdoğan', 'Gökdoğan ve Bozdoğan', 'İç yuvalar',                                                 // missiles; two presets the menu names itself (ui/loadout.js)
  'Türkçe', 'Dil, sayfa yeniden yüklenince değişir; süren uçuş sona erer. ', 'Şimdi yenile',                     // the language switch speaks both
  'Marmara Adası', 'Sabiha Gökçen', 'Sabiha Gökçen 06L', 'Sabiha Gökçen 06R', 'Atatürk', 'Atatürk 05', 'Anıtkabir', 'Kızılay', 'Kaleiçi', 'Ovacık', 'Göreme', 'Çavuşin',
  'Balıkesir', 'Çorlu', 'Çiğli', 'Eskişehir', 'Sarıkamış', 'Yenikapı', 'Kısıklı', 'Çamlıca', 'Dolmabahçe', 'Süleymaniye',        // places without another name
  'off Kadıköy', 'Türkiye missions: runway $0 not loaded', 'Antalya · Kaleiçi', 'Ankara · Kızılay', 'Ölüdeniz · Belcekız',
  'Kapı ', 'ikmal uçağı', 'çarptın', 'boşluk',                                                                 // compared with data, not shown
]);
// (the İstanbul missions also carry an English text of their own, which nothing shows)
const plain = unwrapped.map(([f, text]) => [f, text.replace(/\/\*.*?\*\/|^ *\/\/.*$/gms, '')])      // (style sheets and shaders keep their comments)
  .filter(([f, text]) => LETTERS.test(text) && !DATA.test(f) && !NAMES.has(text) && !(f === 'missions/ist/catalog.js' && /[a-z] (the|of|off|at|landing|ILS)\b/.test(text)))
  .map(([f, text]) => `${f}: ${text}`);
assert.deepEqual(plain, [], 'Turkish that an English visitor would see: wrap it in $t(), or list the name here');
assert.deepEqual(unwrapped.filter(([, text]) => /^[+-]?\d+,\d+ ?(m|km|ft|kg|t|G|kN|kt)$/.test(text)).map(([f, text]) => `${f}: ${text}`), [], 'a decimal comma that an English visitor would see');
const news = JSON.parse(readFileSync(new URL('../src/data/changelog.json', import.meta.url), 'utf8')).entries;
for (const e of news) assert.ok(e.en && e.en.title && e.en.items.length === e.items.length && ![e.en.title, ...e.en.items].some((s) => /[ğşıİ]/.test(s)), `the news of ${e.id} in English: src/data/changelog.json`);
// The world's landmarks: a Turkish name without a Turkish letter (Kolezyum) looks like any other, so each name without $t() is listed.
const OWN = new Set(['Golden Gate', 'San Francisco', 'Oakland', 'One World Trade Center', 'Empire State Building', 'Chrysler Building', 'U.S. Bank Tower', 'Wilshire Grand Center', 'Crypto.com Arena',
  'Big Ben', 'Notre-Dame de Paris', 'Catedral da Sé', 'MASP', 'Edifício Copan', 'Altino Arantes', 'Edifício Itália', 'Edifício Martinelli', 'London Eye', 'The Shard', 'The Gherkin', 'Tower Bridge', 'Westminster Abbey', 'Pantheon', 'Reichstag', 'Rijksmuseum', 'Westerkerk', 'Amsterdam Centraal', 'Atomium', 'Burj Khalifa', 'International Commerce Centre', 'Bank of China Tower', 'Two International Finance Centre', 'Central Plaza', 'Sensō-ji', 'Marina Bay Sands', 'Singapore Flyer',
  'Burj Al Arab', 'Dubai Frame', 'Emirates Office Tower', 'Jumeirah Emirates Towers', 'Tornado Tower', 'Kingdom Centre', 'Al Faisaliah', 'Tokyo Skytree', 'Wat Arun', 'Wat Phra Kaew', 'MahaNakhon', 'Crown Sydney', 'Australia 108', 'Zōjō-ji', 'Anıtkabir', 'Atakule', 'Konak Pier', 'Folkart Towers', 'Yivli Minare', 'Sagrada Família', 'Parthenon', 'Christiansborg', 'Avicii Arena', 'Cristo Rei', 'Notre-Dame de la Garde', 'Vélodrome', 'Carlton Cannes', 'Paris', 'Seine', 'Manhattan', 'Hudson', 'Empty local chart', 'Maracanã', 'Copacabana Palace', 'Ponte Estaiada', 'Casa Rosada', 'La Bombonera', 'Torre Latinoamericana',
  'Rockefeller Center', 'Hudson Yards', 'Flatiron Building', 'Rogers Centre', 'Willis Tower', 'John Hancock Center', 'Marina City', 'Gateway Arch', 'Space Needle', 'Freedom Tower', 'Capitol Records', 'NECOM House', 'KICC', 'Hillbrow Tower', 'Ponte City', 'Rashtrapati Bhavan', 'Taj Mahal Palace', 'Antilia']);
assert.deepEqual(unwrapped.filter(([f, text]) => f === 'maps/world/game-chart.js' && /^\p{Lu}[\p{L}\d.’' -]{2,}$/u.test(text) && !OWN.has(text)).map(([, text]) => text), [], 'names of src/maps/world/game-chart.js: in $t(), or in this list when English says the same');
// What the flight models say about a crash
const reasons = new Set(), VERB = /(çarptı|düştü|kırıldı|çöktü|vurdu|inildi|çakıldı|döndü|devrilme\)|hata)$/;
for (const f of files.filter((x) => /^flight\//.test(x) || /^aircraft\//.test(x))) {
  const source = readFileSync(new URL(f, SRC), 'utf8');
  for (const [, , text] of source.matchAll(/(['"])((?:(?!\1)[^\\\n])+)\1/g)) if (VERB.test(text) && /^\p{Lu}/u.test(text)) reasons.add(text);
  for (const [, args] of source.matchAll(/_crash\(([^;]*?)\);/g)) for (const [, text] of args.matchAll(/'([^']{9,})'/g)) if (text !== 'obstacle') reasons.add(text);
}
assert.ok(reasons.size > 20, `${reasons.size} crash reasons found`);
setEnglish(en);
assert.deepEqual([...reasons].filter((r) => crashText(r) === r || LETTERS.test(crashText(r))), [], 'crash reasons without English: src/i18n/en-names.js');
// The first script loads nothing that keeps texts in its constants
assert.deepEqual([...readFileSync(new URL('app/start.js', SRC), 'utf8').matchAll(/^import\s[^;]*?'([^']+)';/gm)].map((m) => m[1]), ['../core/old-browsers.js', '../core/load-code.js', '../i18n/index.js', '../i18n/language.js']);
console.log('PASS  no Turkish text is left outside $t(), the news are in both languages');

// ---- the two functions
const [ident, km] = ['35L', 3];
assert.equal($t('Kalkış', 'departure'), en.texts['Kalkış|departure']);
assert.notEqual($t('Kalkış', 'departure'), $t('Kalkış'));
assert.equal($t('Kalkış', 'a context without an entry'), $t('Kalkış'));
assert.equal($t`%${50}`, '50%');
assert.equal($t('toString'), 'toString');
assert.equal(tr('Karadeniz'), 'Black Sea');
assert.equal(tr('Kalkan'), 'Kalkan', 'the town, not the shield');
assert.equal(tr('Kadıköy'), 'Kadıköy');
assert.equal(tr('Ay yıldızlı kaplan'), 'Crescent-star tiger', 'a paint of the asset build');
assert.deepEqual([tr(undefined), tr(''), tr(7)], [undefined, '', 7]);
assert.match(crashText("Galata Kulesi'ne çarptı"), /^The aircraft hit Galata Tower$/);
assert.match(crashText("Galata Köprüsü'ne çarptı"), /^The aircraft hit the Galata Bridge$/);
assert.equal(crashText("Osmangazi Köprüsü'ne çarptı"), 'The aircraft hit the Osmangazi Bridge');
for (const [part, said] of [['Ana rotor', 'main rotor'], ['Gövde', 'fuselage'], ['Kuyruk', 'tail'], ['Kuyruk rotoru', 'tail rotor']]) assert.equal(crashText(`${part} çarpması: bina`), `The ${said} hit a building`);
assert.deepEqual(["Grace Katedrali'ne", "Kapalıçarşı'ya", 'Elektrik direğine'].map((d) => crashText(`${d} çarptı`)), ['The aircraft hit Grace Cathedral', 'The aircraft hit the Grand Bazaar', 'The aircraft hit an electricity pylon']);
assert.equal(crashText("İstanbul Havalimanı kulesi 2'ye çarptı"), 'The aircraft hit the Istanbul Airport tower 2');
assert.equal(crashText('Kolektif çok düşük, gövde çarpması: bina'), 'The collective was too low and the fuselage hit a building');
assert.deepEqual([tr('Güney Kıbrıs'), tr('İzmir Adnan Menderes'), tr('İzmir Körfezi')], ['Southern Cyprus', 'Izmir Adnan Menderes', 'Gulf of Izmir']);
assert.equal(crashText('Uçak suya düştü'), 'The aircraft went into the water');
assert.doesNotMatch(crashText('Hız çok düştü (stall), uçak yere çakıldı'), LETTERS);
setEnglish(null);
assert.deepEqual([LANG, LOCALE, DECIMAL, THOUSANDS], ['tr', 'tr-TR', ',', '.']);
assert.equal($t`Pist ${ident} · ${km} km`, 'Pist 35L · 3 km');
assert.deepEqual([$t('Kalkış', 'departure'), $t('Kalkış'), $t`%${50}`, tr('Karadeniz'), crashText('Uçak suya düştü')], ['Kalkış', 'Kalkış', '%50', 'Karadeniz', 'Uçak suya düştü']);
// The tower's hint after landing names what brakes on this device
const brakes = 'B ile yavaşla. İniş kartında kapı seçeneğini kontrol et.';
assert.equal(brakeHint(brakes, () => 'L2'), brakes.replace('B', 'L2'));
assert.equal(brakeHint(en.texts[brakes], () => 'L2'), en.texts[brakes].replace(' B.', ' L2.'));
assert.match(brakeHint(en.texts[brakes], () => 'L2'), /^Slow down with L2\./); assert.equal(brakeHint(undefined, () => 'L2'), undefined);
console.log('PASS  $t(), tr() and crashText() in both languages');

// ---- which language the page opens in
assert.deepEqual(['h=x\nloc=TR\ntls=TLSv1.3\n', 'loc=DE\n', 'loc=XX\n', 'loc=T1\n', 'colo=IST\n', '<!doctype html>', '', null].map(countryLanguage), ['tr', 'en', null, null, null, null, null, null]);
assert.deepEqual([{ languages: ['tr-TR', 'en'] }, { languages: ['en-US', 'tr'] }, { language: 'tr' }, {}, null].map((n) => browserLanguage(n)), ['tr', 'en', 'tr', 'en', 'en']);
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); } };
const tab = new Map();
globalThis.sessionStorage = { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => { tab.set(k, String(v)); }, removeItem: (k) => { tab.delete(k); } };
const asked = [];
const from = (country) => async (url, o) => { asked.push([url, o.credentials]); return { ok: true, text: async () => `ip=192.0.2.1\nloc=${country}\n` }; };
const down = async () => { throw new TypeError('Failed to fetch'); }, slow = (url, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
const EN = { languages: ['en-US'] }, TR = { languages: ['tr-TR'] };
const open = (fetcher, nav, search = '') => pickLanguage({ fetcher, nav, search, wait: 20, later: 60 });
const visit = async (...a) => { const l = await open(...a); await new Promise((r) => setTimeout(r, 1)); return l; };
assert.equal(await visit(from('TR'), EN), 'tr', 'Türkiye with an English browser');
assert.equal(store.get('gokyuzu.langSeen'), 'tr');
assert.ok(![...store.values()].some((v) => v.includes('192.0.2.1')), 'no address is kept');
assert.deepEqual(asked, [['/cdn-cgi/trace', 'omit']]);
assert.equal(await visit(from('DE'), TR), 'tr', 'the last answer opens the page at once');
assert.equal(await visit(from('DE'), TR), 'en', 'and the visit after a move is right');
assert.equal(await visit(down, TR), 'en', 'without a network: as last time');
store.clear();
assert.equal(await visit(from('DE'), TR), 'en', 'abroad with a Turkish browser');
for (const f of [down, slow, from('XX'), async () => ({ ok: false }), async () => ({ ok: true, text: async () => '<!doctype html>' })]) {
  store.clear();
  assert.deepEqual([await visit(f, TR), await visit(f, EN)], ['tr', 'en'], 'no country: the browser decides');
  assert.equal(store.size, 0);
}
store.clear();
const late = async (url, o) => { await new Promise((r) => setTimeout(r, 40)); return from('TR')(url, o); };
assert.equal(await visit(late, EN), 'en', 'a slow answer does not hold the page up');
await new Promise((r) => setTimeout(r, 40));
assert.equal(await visit(late, EN), 'tr', 'and is there for the next page');
store.clear();
const seen = [];
globalThis.location = { href: 'https://example.org/?map=ist&lang=tr#x', reload: () => seen.push('reload') };
globalThis.history = { state: null, replaceState: (a, b, u) => { location.href = String(u); seen.push(String(u)); } };
chooseLanguage('xx'); assert.equal(store.size, 0);
chooseLanguage('en'); asked.length = 0;
assert.deepEqual(seen, ['https://example.org/?map=ist#x'], 'the choice clears ?lang= from the address, for F5 too');
assert.equal(await visit(from('TR'), TR), 'en', 'the choice of the settings wins');
assert.equal(asked.length, 0, 'and nothing is asked');
assert.deepEqual([await visit(from('TR'), TR, '?lang=tr'), await visit(from('TR'), TR, '?mission=x')], ['tr', 'tr'], 'the address wins over the choice, also on the next pages of this visit');
tab.clear();
assert.equal(await visit(from('TR'), TR, '?lang=de'), 'en');
await visit(from('TR'), TR, '?lang=tr'); chooseLanguage('en');
assert.equal(await visit(from('TR'), TR), 'en', 'a choice made during such a visit wins');
assert.equal(store.get('gokyuzu.lang'), 'en');
globalThis.sessionStorage = globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
assert.deepEqual([await visit(from('TR'), EN), await visit(from('DE'), TR)], ['tr', 'en'], 'without storage: by country');
seen.length = 0; location.href = 'https://example.org/?map=ist&lang=tr#x';
reloadPage();
assert.deepEqual(seen, ['https://example.org/?map=ist#x', 'reload']);
seen.length = 0; chooseLanguage('tr'); reloadPage();
assert.deepEqual(seen, ['https://example.org/?map=ist&lang=tr#x', 'reload'], 'a choice that cannot be stored stays in the address');
console.log('PASS  Türkiye opens in Turkish, elsewhere in English; the player’s choice stays');
