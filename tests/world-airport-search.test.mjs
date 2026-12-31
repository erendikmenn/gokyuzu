// The airport search by city: Turkish and English names, any capitals and accents, the main airport first.
// A small directory in the format of tools/geo/world/build.py; the same table again on the full local directory where there is one.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { CITIES } from '../src/maps/world-airports/cities.js';

// city's names → its airports, the main one first
const BIG = [
  ['Roma, Rome', 'LIRF LIRA'], ['Londra, London', 'EGLL EGKK'], ['Viyana, Vienna, Wien', 'LOWW'], ['Atina, Athens', 'LGAV'],
  ['Kahire, Cairo', 'HECA HESX'], ['Milano, Milan', 'LIMC LIML'], ['Venedik, Venice', 'LIPZ'], ['Floransa, Florence', 'LIRQ'], ['Napoli, Naples', 'LIRN'],
  ['Cenevre, Geneva', 'LSGG'], ['Zürih, Zurich', 'LSZH'], ['Brüksel, Brussels', 'EBBR'], ['Münih, Munich', 'EDDM EDJA'], ['Köln, Cologne', 'EDDK'],
  ['Kopenhag, Copenhagen', 'EKCH'], ['Stokholm, Stockholm', 'ESSA'], ['Varşova, Warsaw', 'EPWA'], ['Prag, Prague', 'LKPR'],
  ['Budapeşte, Budapest', 'LHBP'], ['Bükreş, Bucharest', 'LROP'], ['Sofya, Sofia', 'LBSF'], ['Belgrad, Belgrade', 'LYBE'], ['Üsküp, Skopje', 'LWSK'],
  ['Saraybosna, Sarajevo', 'LQSA'], ['Selanik, Thessaloniki', 'LGTS'], ['Lizbon, Lisbon', 'LPPT'], ['Barselona, Barcelona', 'LEBL'],
  ['Marsilya, Marseille', 'LFML'], ['Paris', 'LFPG LFPO'], ['Moskova, Moscow', 'UUEE UUDD UUWW'], ['Tiflis, Tbilisi', 'UGTB'], ['Bakü, Baku', 'UBBB'],
  ['Şam, Damascus', 'OSDI'], ['Bağdat, Baghdad', 'ORBI'], ['Tahran, Tehran', 'OIIE OIII'], ['Beyrut, Beirut', 'OLBA'], ['Riyad, Riyadh', 'OERK'],
  ['Cidde, Jeddah', 'OEJN'], ['Pekin, Beijing', 'ZBAA ZBAD'], ['Şanghay, Shanghai', 'ZSPD ZSSS'], ['Seul, Seoul', 'RKSI RKSS'], ['Tokyo', 'RJTT RJAA'],
  ['Singapur, Singapore', 'WSSS'], ['Sidney, Sydney', 'YSSY'], ['Cezayir, Algiers', 'DAAG'], ['Tunus, Tunis', 'DTTA'],
  ['Kazablanka, Casablanca', 'GMMN'], ['Şikago, Chicago', 'KORD KMDW'], ['Havana', 'MUHA'], ['İstanbul, Istanbul', 'LTFM LTFJ LTBA'], ['İzmir, Izmir', 'LTBJ'],
  ['New York', 'KJFK KEWR KLGA'], ['Los Angeles', 'KLAX KBUR'], ['Washington', 'KIAD KDCA'], ['San Francisco', 'KSFO KOAK'], ['Meksiko, Mexico City', 'MMMX MMSM'],
  ['Sao Paulo', 'SBGR SBSP'], ['Rio de Janeiro', 'SBGL SBRJ'], ['Buenos Aires', 'SAEZ SABE'], ['Dubai', 'OMDB OMDW'], ['Abu Dabi, Abu Dhabi', 'OMAA'],
  ['Yeni Delhi, New Delhi, Delhi', 'VIDP'], ['Bangkok', 'VTBS VTBD'], ['Hong Kong', 'VHHH'], ['Osaka', 'RJBB RJOO'], ['Johannesburg', 'FAOR FALA'],
  ['Ankara', 'LTAC'], ['Antalya', 'LTAI'], ['Trabzon', 'LTCG'], ['Konya', 'LTAN'], ['Çanakkale', 'LTBH'], ['Muş', 'LTCK'], ['Niş, Nis', 'LYNI'], ['Chengdu', 'ZUTF ZUUU'], ['Kobe', 'RJBE'], ['Frankfurt', 'EDDF EDFH'], ['Toronto', 'CYYZ CYTZ'], ['Miami', 'KMIA KFLL'], ['Houston', 'KIAH KHOU'], ['Dallas', 'KDFW KDAL'], ['Doha', 'OTHH OTBD'],
  ['Kuala Lumpur', 'WMKK WMSA'], ['Cakarta, Jakarta', 'WIII WIHH'], ['Taipei', 'RCTP RCSS'], ['Gaziantep', 'LTAJ'], ['Manastır, Bitola', 'LWOH'], ['Oş, Osh', 'UAFO'], ['New York City', 'KJFK KEWR'], ['Brazilya, Brasilia', 'SBBR'], ['Vuhan, Wuhan', 'ZHHH'],
].map(([names, ids]) => ({ names: names.split(', '), ids: ids.split(' ') }));

// What a player has typed so far. Enter takes the first result, so a Turkish city must not give way to a foreign one.
const TYPED = { anta: 'LTAI', trab: 'LTCG', kon: 'LTAN', gazi: 'LTAJ', çana: 'LTBH', lond: 'EGLL', viya: 'LOWW', vien: 'LOWW', 'new y': 'KJFK', york: 'KJFK', 'new york c': 'KJFK' };

async function table(db) {
  for (const [typed, id] of Object.entries(TYPED)) assert.equal((await db.search(typed, { limit: 6 }))[0]?.id, id, typed);
  for (const { names, ids } of BIG) for (const name of names)
    for (const typed of [name, name.toUpperCase(), name.toLocaleUpperCase('tr'), name.toLocaleLowerCase('tr'), name.normalize('NFKD').replace(/\p{M}/gu, '')]) {
      const found = (await db.search(typed, { limit: 6 })).map(f => f.id);
      assert.deepEqual(found.slice(0, ids.length), ids, `${typed}: ${found}`);
    }
}

// Names that do not hold the city, and places that share its name. The rest are called after their ident.
const NAMES = {
  LIRF: 'Rome–Fiumicino Leonardo da Vinci International Airport', LIRA: 'Ciampino–G. B. Pastine International Airport', EGLL: 'London Heathrow Airport',
  EGKK: 'London Gatwick Airport', LFPG: 'Charles de Gaulle International Airport', VOGA: 'Manohar International Airport', VOGO: 'Goa Dabolim International Airport',
  LIMJ: 'Genoa Cristoforo Colombo Airport', ENTC: 'Tromsø Airport', KRMG: 'Rome Regional Airport', CYXU: 'London Airport', YROM: 'Roma Airport',
  SAM: 'Salamo Airport', LTFM: 'İstanbul Airport', KSAN: 'San Diego International Airport', KSFO: 'San Francisco International Airport', KOAK: 'Oakland Airport',
};
const IATA = { LIMJ: 'GOA', LIRF: 'FCO' };
const revision = 'c'.repeat(64), all = [...new Set([...BIG.flatMap(c => c.ids), ...Object.keys(NAMES)])].sort((a, b) => (a === 'CYXU' ? -1 : b === 'CYXU' ? 1 : a < b ? -1 : 1));
const rows = all.map(id => ({ id, icao: id.length === 4 ? id : null, iata: IATA[id] || null, name: NAMES[id] || `${id} Airport`,
  country: id.startsWith('LI') ? 'IT' : 'XX', lat: 1, lon: 1, elevationM: null, runways: [] }));
const codes = {};
for (const f of rows) for (const code of new Set([f.id, f.iata].filter(Boolean))) (codes[code[0]] ??= []).push([code, f.id, f.country, 2025, 0]);
const files = { 'tiles/2025.json': rows, 'names.json': rows.map(f => [f.name, f.id, f.country, 2025]),
  ...Object.fromEntries(Object.entries(codes).map(([letter, list]) => [`codes/${letter}.json`, list])) };
const manifest = { schema: 1, revision, provenance: {}, tileDegrees: 4, codes: Object.keys(codes), tiles: { 2025: rows.length }, countries: { IT: [2025], XX: [2025] } };
const db = createWorldAirports({ baseURL: 'x', loadJSON: async path => structuredClone(path === 'x/manifest.json' ? manifest : files[path.slice(`x/${revision}/`.length)]) });
const ids = async (query, options) => (await db.search(query, { limit: 6, ...options })).map(f => f.id);

await table(db);
console.log(`PASS  ${BIG.length} big cities by their Turkish and English names, the main airport first`);

assert.deepEqual(await ids('Rome'), ['LIRF', 'LIRA', 'KRMG']);
assert.deepEqual(await ids('roma'), ['LIRF', 'LIRA', 'YROM']);
assert.deepEqual((await ids('Londra')).slice(0, 2), ['EGLL', 'EGKK']);
assert.equal((await ids('London')).at(-1), 'CYXU');
assert.deepEqual(await ids('rom', { limit: 2 }), ['LIRF', 'LIRA']);
assert.deepEqual((await ids('san f')).slice(0, 2), ['KSFO', 'KOAK']);
assert.deepEqual((await ids('mo')).slice(0, 2), ['UUEE', 'UUDD']);
assert.deepEqual((await ids('to', { limit: 9 })).filter(id => ['RJTT', 'RJAA'].includes(id)), ['RJTT', 'RJAA']);
assert.deepEqual(await ids('ba', { limit: 3 }), ['LEBL', 'UBBB', 'ORBI']);
assert.deepEqual(await ids('Roma havalimanı'), ['LIRF', 'LIRA']);
for (const typed of ['roma h', 'roma hava', 'ROMA HAVA LİMANI', 'rome air']) assert.deepEqual((await ids(typed)).slice(0, 2), ['LIRF', 'LIRA'], typed);
assert.deepEqual(await ids('roma FCO'), ['LIRF']);
assert.deepEqual(await ids('Roma Fiumicino'), ['LIRF']);
assert.deepEqual(await ids('londra gatwick'), ['EGKK']);
assert.deepEqual(await ids('Londra', { country: 'IT' }), []);
assert.deepEqual(await ids('tromso'), ['ENTC']);
console.log('PASS  namesakes after the city, beginnings, the city with the airport, one country');

assert.deepEqual(await ids('FCO'), ['LIRF']);
assert.deepEqual(await ids('goa'), ['VOGA', 'VOGO', 'LIMJ']);
assert.deepEqual(await ids('GOA', { by: 'code' }), ['LIMJ']);
assert.equal((await ids('şam'))[0], 'OSDI');
assert.deepEqual(await ids('SAM', { by: 'id' }), ['SAM']);
assert.deepEqual(await ids('roma', { by: 'code' }), []);
console.log('PASS  codes stay exact; a code that is a city\'s name gives the city first');

const local = new URL('../.cache/world-airports/', import.meta.url);
if (existsSync(new URL('manifest.json', local))) {
  const read = path => JSON.parse(readFileSync(new URL(path, local)));
  const full = createWorldAirports({ baseURL: '', loadJSON: async path => read(path.replace(/^\//, '')) });
  await table(full);
  const known = new Set(read(`${read('manifest.json').revision}/names.json`).map(r => r[1]));
  assert.deepEqual(CITIES.flatMap(c => c.ids).filter(id => !known.has(id)), []);
  const seen = new Set();   // Osaka's airport is Kyoto's too, but a name belongs to one city
  for (const c of CITIES) for (const name of c.names) {
    assert.ok(!seen.has(name), `${name} is there twice`);
    seen.add(name);
    const found = (await full.search(name, { limit: 6 })).map(f => f.id);
    assert.deepEqual(found.slice(0, c.ids.length), c.ids, name);
  }
  console.log(`PASS  all ${CITIES.length} cities in the full directory`);
} else console.log('SKIP  no full directory in .cache/world-airports');
