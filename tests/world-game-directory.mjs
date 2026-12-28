// Small gzip directory in the same range format that loadWorldAssets reads.
// Only the transport is local to the test. Use the game's reader and catalog.
import { gzipSync } from 'node:zlib';
import { sample } from './world-airfield-fixtures.mjs';

export function gameDirectory() {
  const fields = [
    { id: 'LTFM', iata: 'IST', name: 'İstanbul', lat: 41.275, lon: 28.732, runways: [{
      aIdent: '17L', bIdent: '35R', a: { lat: 41.298828, lon: 28.727039 }, b: { lat: 41.261921, lon: 28.727760 },
      lengthM: 4100, widthM: 60, geometry: 'precise', surface: 'CON',
    }] },
    { ...sample('KJFK'), iata: 'JFK', name: 'John F Kennedy' },
    { ...sample('RJTT'), iata: 'HND', name: 'Tokyo Haneda' },
    { ...sample('YSSY'), iata: 'SYD', name: 'Sydney' },
    // regionCatalog supplies KSFO's native thresholds when the menu loads them.
    { id: 'KSFO', iata: 'SFO', name: 'San Francisco', lat: 37.619, lon: -122.375, runways: [] },
    { ...sample('EGLL'), iata: 'LHR', name: 'London Heathrow' },
    { id: 'LTFD', name: 'Edremit', lat: 39.554, lon: 27.013, runways: [] },
  ];
  const revision = 'b'.repeat(64), codes = new Map(), names = [], tiles = {};
  const index = {}, ranges = new Map(), hash = '1'.repeat(24);
  let offset = 0;
  function store(path, value) {
    const data = gzipSync(JSON.stringify(value));
    index['/.cache/world-airports/' + path] = [hash, offset, data.length];
    ranges.set('bytes=' + offset + '-' + (offset + data.length - 1), { path, data });
    offset += data.length;
  }
  for (const f of fields) {
    const key = String(Math.floor((f.lat + 90) / 4) * 90 + Math.floor((f.lon + 180) / 4));
    const row = label => [label, f.id, 'XX', key, 0];
    for (const code of [f.id, f.iata].filter(Boolean)) {
      if (!codes.has(code[0])) codes.set(code[0], []);
      codes.get(code[0]).push(row(code));
    }
    names.push(row(f.name));
    tiles[key] = 1;
    store(revision + '/tiles/' + key + '.json', [{ ...f, icao: f.id, elevationM: 40,
      runways: f.runways.map(r => ({ ...r, lengthSource: 'reported' })) }]);
  }
  for (const [letter, rows] of codes) store(revision + '/codes/' + letter + '.json', rows);
  store(revision + '/names.json', names);
  store('manifest.json', { schema: 1, revision, tileDegrees: 4, codes: [...codes.keys()], countries: {}, tiles });

  const reads = [];
  async function respond(path, range, beforeRead) {
    const root = '/js/dunya-2712-v1/';
    if (path === root + 'map.json') return Response.json(index);
    if (path === root + 'data/tr/airfields.json') return Response.json({ airfields: [] });
    if (path !== root + 'map/' + hash + '.bin' || !ranges.has(range)) throw Error('Unexpected request ' + path);
    const entry = ranges.get(range);
    reads.push(entry.path);
    const failure = await beforeRead?.(entry.path);
    if (failure) return new Response(null, { status: failure });
    return new Response(entry.data, { status: 206, headers: { 'Content-Range': 'bytes ' + range.slice(6) + '/' + offset } });
  }
  return { reads, respond };
}
