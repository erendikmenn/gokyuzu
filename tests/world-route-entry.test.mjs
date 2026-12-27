// node tests/world-route-entry.test.mjs [--snapshot | --all] [--chrome]
// --chrome needs the snapshot and node tools/serve.mjs 5822 --loopback.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { configureWidths, routeEntry, searchAirports } from '../src/maps/world/catalog.js';
import { cellAt } from '../src/maps/world/cells.js';
import { regionalWidths } from '../src/maps/world/widths.js';

const origin = { id: 'XX-01', icao: 'ABCD', iata: 'ABC', lat: 41, lon: 29, runways: [] };
const target = { id: '00A', lat: -33, lon: 151, runways: [], type: 'heliport' };
const fields = [origin, target, { ...target, id: 'ABC' }, { ...target, id: 'BAD', lat: 95 },
  { ...origin, id: 'PAD', icao: null, iata: 'DUO' }, { ...target, id: 'HUB', iata: 'DUO' }];
let reads = 0;
const directory = {
  async get(id) { reads++; return fields.find(f => f.id === id); },
  async search(code, options) {
    reads++;
    assert.deepEqual(options, { by: 'code', limit: 2 });
    return fields.filter(f => f.icao === code || f.iata === code);
  },
};
const open = (query, db = directory) => routeEntry(new URLSearchParams(query), db);
for (const query of ['from=ABC', 'to=ABC', 'from=&to=ABC', 'from=A&from=B&to=C', 'from=A&to=B&to=B',
  'from=../XX&to=00A', 'from=X--Y&to=ABC', 'from=New+York&to=ABC', 'from=' + 'A'.repeat(17) + '&to=B'])
  assert.match((await open(query)).error, /geçerli meydan kodu/);
assert.equal(reads, 0);
function ids({ route, error }) {
  assert.ok(route, error);
  return route.fields.map(f => f.id);
}
assert.deepEqual(ids(await open('from=+xx-01+&to=00a')), ['XX-01', '00A']);
assert.deepEqual(ids(await open('from=abcd&to=ABC')), ['XX-01', 'ABC']);
assert.match((await open('from=ABCD&to=XX-01')).error, /iki farklı/);
assert.match((await open('from=00A&to=ABC')).error, /iki farklı/); // same coordinates
for (const code of ['BAD', 'DUO', 'NONE'])
  assert.match((await open('from=' + code + '&to=00A')).error, /bulunamadı/);
assert.match((await open('from=XX-01&to=00A', { get() { throw Error('offline'); } })).error, /okunamadı/);
console.log('PASS  exact idents, ICAO, collisions, non-runway fields and invalid route links');

const all = process.argv.includes('--all');
if (all || process.argv.includes('--snapshot')) {
  const baseURL = '.cache/world-airports';
  const codes = new Map();
  const loadJSON = async path => {
    assert.ok(!path.endsWith('/names.json'));
    // The full sweep visits tiles in geographic order. Avoid repeatedly
    // parsing the same code shards as they rotate out of the reader cache.
    if (codes.has(path)) return codes.get(path);
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (all && path.includes('/codes/')) codes.set(path, data);
    return data;
  };
  const db = createWorldAirports({ baseURL, loadJSON });
  configureWidths(regionalWidths((await loadJSON('data/tr/airfields.json')).airfields));
  const { route } = await open('from=LTFM&to=KJFK', db);
  assert.deepEqual(ids({ route }), ['LTFM', 'KJFK']);
  assert.deepEqual((await open('from=ist&to=jfk', db)).route.fields, route.fields);
  for (const field of route.fields) {
    assert.deepEqual(route.inCell(cellAt(field)), [field]);
    assert.deepEqual(field, (await searchAirports(field.id, db))[0]);
    assert.ok(field.runways.length > 0);
  }
  assert.ok(route.fields[0].runways.some(r => r.widthM === 60));
  assert.deepEqual(ids(await open('from=RJTT&to=SYD', db)), ['RJTT', 'YSSY']);
  assert.deepEqual(ids(await open('from=IS-0016&to=LTBJ', db)), ['IS-0016', 'LTBJ']);
  assert.match((await open('from=NO-SUCH-ID&to=LTBJ', db)).error, /bulunamadı/);
  console.log('PASS  local snapshot, global destinations, IATA, chart cells and enriched runway widths');

  if (all) {
    const { revision, tiles, stats } = await db.manifest();
    let count = 0;
    for (const key of Object.keys(tiles)) {
      const rows = await loadJSON(baseURL + '/' + revision + '/tiles/' + key + '.json');
      for (const { id, lon } of rows) {
        const to = lon < 0 ? 'LTFM' : 'KJFK'; // avoid colocated endpoints
        const result = await open({ from: id, to }, db);
        assert.ok(result.route, id + ' ' + result.error);
        assert.deepEqual(ids(result), [id, to]);
        count++;
      }
    }
    assert.equal(count, stats.airports.kept);
    console.log('PASS  all', count, 'catalog idents resolve to their own records');
  }
}

if (process.argv.includes('--chrome')) {
  const { mkdir } = await import('node:fs/promises');
  const { resolve } = await import('node:path');
  const { chromium } = await import('playwright');
  const { newSilentPage } = await import('../tools/qa/silent-page.mjs');
  const base = 'http://127.0.0.1:5822';
  const url = base + '/src/maps/world/?map=world&experimental=1&telemetry=0';
  const staging = '&catalog=1&worldSurface=1&runway=1&widebody=1&view=terrain';
  const scratch = resolve('.cache/world-route-entry-browser');
  await mkdir(scratch, { recursive: true });
  process.env.TMPDIR = scratch;
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    env: { HOME: scratch, TMPDIR: scratch, PATH: process.env.PATH },
    args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  try {
    const page = await newSilentPage(browser, { serviceWorkers: 'block', viewport: { width: 960, height: 720 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/*', r => {
      const { origin, pathname } = new URL(r.request().url());
      if (origin !== base || pathname === '/_e' || pathname.endsWith('/names.json')) {
        errors.push(origin + pathname);
        return r.abort();
      }
      if (pathname.startsWith('/surface/'))
        return r.continue({ url: base + pathname.replace('/surface/', '/.cache/global/') });
      return r.continue();
    });
    const wait = (id, text) => page.locator('#' + id).filter({ hasText: text }).waitFor();
    const saves = {
      'gokyuzu.world-route': JSON.stringify({ v: 1, id: 'date',
        state: { alongM: 1234, altitudeM: 10668, directFrom: null, manual: null } }),
      'irtifa.world.service.1': JSON.stringify({ v: 1, mode: 'full', from: 'LTAC', to: 'LTBJ', ticks: 0 }),
    };
    const unchanged = async () => assert.deepEqual(await page.evaluate(keys =>
      Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), Object.keys(saves)), saves);
    await page.goto(url + '&route=pole&from=IST&to=JFK');
    await wait('leg', 'KUZEY KUTBU');
    await page.click('#pause');
    await page.evaluate(values => {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    }, saves);
    await page.route(base + '/.cache/world-airports/manifest.json',
      r => r.fulfill({ status: 503, body: '' }), { times: 1 });
    await page.goto(url + '&catalog=1&route=LTFM-KJFK&from=LTFM&to=KJFK');
    await wait('catalog-info', 'kataloğu okunamadı');
    await wait('mode', 'Duraklatıldı');
    assert.equal(await page.inputValue('#route'), 'LTFM-KJFK');
    await unchanged();

    await page.goto(url + staging + '&route=pole&from=ist&to=jfk#old');
    await wait('leg', 'LTFM → KJFK');
    await page.locator('#surface[aria-pressed="true"]').waitFor();
    await wait('mode', 'Duraklatıldı');
    await wait('catalog-info', /LTFM · [1-9]\d* pist → KJFK · [1-9]\d* pist/);
    await wait('trip-resume', 'LTAC → LTBJ');
    await wait('save-status', 'TARİH ÇİZGİSİ');
    assert.equal(await page.inputValue('#route'), 'catalog');
    assert.equal(await page.inputValue('#progress'), '0');
    assert.ok(await page.isVisible('#full-trip'));
    await unchanged();
    await page.click('#catalog');
    const link = page.getByLabel('Rota bağlantısı');
    assert.ok((await link.inputValue()).includes('from=LTFM&to=KJFK'));
    await page.fill('#arrival', 'syd');
    assert.ok(await link.isHidden());
    await page.press('#arrival', 'Enter');
    await page.locator('.results button').filter({ hasText: 'YSSY' }).click();
    await link.click();
    const copied = new URL(await link.inputValue());
    assert.ok(await link.evaluate(el => el.readOnly && el.selectionStart === 0 && el.selectionEnd === el.value.length));
    assert.equal(copied.origin + copied.pathname, base + '/src/maps/world/');
    assert.equal(copied.hash, '');
    assert.deepEqual(Object.fromEntries(copied.searchParams),
      Object.fromEntries(new URL(url + staging + '&from=LTFM&to=YSSY').searchParams));
    await page.keyboard.press('Escape');
    await page.goto(copied.href);
    await wait('leg', 'LTFM → YSSY');
    await wait('mode', 'Duraklatıldı');
    await unchanged();
    console.log('PASS  paused terrain preview, canonical picker link and protected chart and A350 saves');

    await page.goto(url + staging + '&route=pole&from=LTFM&to=IST');
    await wait('leg', 'KUZEY KUTBU');
    await wait('catalog-info', 'iki farklı');
    await wait('mode', 'Duraklatıldı');
    await unchanged();
    await page.click('#resume');
    await wait('leg', 'TARİH ÇİZGİSİ');
    assert.ok(await page.isHidden('#catalog-info'));
    assert.ok(Number(await page.inputValue('#progress')) > 0);
    await page.locator('#surface[aria-pressed="true"]').waitFor();
    await page.click('#trip-resume');
    await wait('leg', 'LTAC → LTBJ');
    await page.locator('#exit-trip').waitFor();
    await wait('mode', 'Duraklatıldı');
    assert.deepEqual(errors, []);
    console.log('PASS  invalid link keeps preset, Turkish feedback and both explicit resume actions');
  } finally {
    await browser.close();
  }
}
