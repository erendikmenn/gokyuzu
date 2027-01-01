import { loadCode } from '../../core/load-code.js';
// Opt-in reader for tools/geo/world/build.py. No registry hooks, background work or data until the first query.
import { completeRunway } from './runway-survey.js';
import { RAD, R, validPoint, deltaLon, distanceM } from './geo.js';
export { distanceM };
export { runwaySuitability, runwayStart } from './runways.js';

// Bounding box of a spherical cap. At a pole all longitudes meet. Test tile centres modulo 360 at the date line.
function nearbyTiles(index, point, radiusM, country) {
  const step = index.tileDegrees, cols = 360 / step, arc = radiusM / R;
  const dy = arc / RAD;
  const dx = Math.abs(point.lat) + dy >= 90 ? 180 : Math.asin(Math.min(1, Math.sin(arc) / Math.cos(point.lat * RAD))) / RAD;
  const keys = country ? index.countries[country] || [] : Object.keys(index.tiles);
  return keys.filter(key => {
    const lat = (Math.floor(key / cols) + 0.5) * step - 90, lon = (key % cols + 0.5) * step - 180;
    return Math.abs(lat - point.lat) <= dy + step / 2 && Math.abs(deltaLon(lon, point.lon)) <= dx + step / 2;
  });
}

async function fetchJSON(path, { signal } = {}) {
  if (globalThis.irtifaStage) return globalThis.irtifaStage.catalog(path, signal);
  const response = await fetch(path, { signal });
  if (!response.ok) {
    response.body?.cancel().catch(() => {});
    throw new Error(`World airports: ${response.status} ${path}`);
  }
  return response.json();
}

function countryCode(country) {
  if (country == null) return null;
  if (typeof country !== 'string' || !/^[a-z]{2}$/i.test(country)) throw new RangeError('Invalid country');
  return country.toUpperCase();
}

function checkLimit(limit) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid result limit');
}

const PLAIN = { ı: 'i', ø: 'o', đ: 'd', ð: 'd', ł: 'l', æ: 'ae', œ: 'oe', ß: 'ss', ə: 'e' };   // letters that do not decompose
const fold = text => text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[ıøđðłæœßə]/g, c => PLAIN[c]);
const words = text => fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function nameRank(label, needle) {
  const pos = label.indexOf(needle);
  return pos < 0 ? 4 : label === needle ? 0 : pos === 0 ? 1 : label[pos - 1] === ' ' ? 2 : 3;
}

// The idents of the cities (cities.js) a search names, in buckets like the names: whole name, its start, the start of a word in it.
// Several cities take turns, so each one's main airport is seen. 'roma fiumicino', 'new york jfk': [ident, 'fiumicino'], for that airport only.
// The word for an airport says nothing more, nor does its beginning while it is typed.
const AIRPORT = ['havalimani', 'hava limani', 'havaalani', 'hava alani', 'airport'];
const beyond = text => (AIRPORT.some(word => word.startsWith(text)) ? '' : AIRPORT.reduce((t, word) => t.replace(word, ''), text).trim());
let cities;
async function cityIdents(needle) {
  cities ??= (await loadCode(() => import('./cities.js'))).CITIES.map(c => ({ ids: c.ids, names: c.names.map(words) }));
  const found = [[], [], []], buckets = [[], [], []];
  for (const { ids, names } of cities) {
    const rank = Math.min(...names.map(name => nameRank(name, needle)));
    const own = names.filter(name => needle.startsWith(name + ' ')).sort((a, b) => b.length - a.length)[0];
    if (rank < 3) found[rank].push(ids.map(id => [id]));
    else if (own) {
      const rest = beyond(needle.slice(own.length + 1));
      found[0].push(ids.map(id => [id, rest]));
    }
  }
  for (const [rank, lists] of found.entries())
    for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (l[i]) buckets[rank].push(l[i]);
  return buckets;
}

/** A reader pins a single revision. The loader takes a URL and returns parsed JSON as in loadMap. */
export function createWorldAirports({ baseURL = '/.cache/world-airports/', loadJSON = fetchJSON } = {}) {
  const root = String(baseURL).replace(/\/?$/, '/');
  const cache = new Map(), pending = new Map(), attempts = new WeakMap();
  let index;

  // Both ends of a saved route share one signal. Share finished reads with
  // everyone, but never tie a retry or a menu search to that signal's socket.
  async function read(path, decode, signal) {
    signal?.throwIfAborted();
    if (cache.has(path)) {
      const value = cache.get(path);
      cache.delete(path);
      cache.set(path, value);
      return value;
    }
    if (signal && !attempts.has(signal)) attempts.set(signal, new Map());
    const jobs = signal ? attempts.get(signal) : pending;
    if (!jobs.has(path)) {
      const job = Promise.resolve().then(async () => {
        signal?.throwIfAborted();
        const data = await loadJSON(root + path, { signal });
        signal?.throwIfAborted();
        const value = decode ? await decode(data) : data;
        signal?.throwIfAborted();
        if (cache.has(path)) return cache.get(path);
        cache.set(path, value);
        if (cache.size > 16) cache.delete(cache.keys().next().value);
        return value;
      }).finally(() => jobs.delete(path));
      jobs.set(path, job);
    }
    return jobs.get(path);
  }

  async function manifest(signal) {
    signal?.throwIfAborted();
    if (index) return index;
    const data = await read('manifest.json', data => {
      if (data?.schema !== 1 || !/^[0-9a-f]{64}$/.test(data.revision) || data.tileDegrees !== 4 ||
          !data.tiles || !data.countries || !Array.isArray(data.codes)) throw new Error('Invalid world airport manifest');
      return data;
    }, signal);
    return index ??= data;
  }

  function tile(key, signal) {
    if (!/^\d+$/.test(key) || !Object.prototype.hasOwnProperty.call(index.tiles, key)) throw new Error('Invalid airport tile key');
    return read(`${index.revision}/tiles/${key}.json`, async rows => {
      if (!Array.isArray(rows) || rows.length !== index.tiles[key]) throw new Error('Invalid airport tile');
      const local = index.countries.TR?.includes(+key) ? await loadCode(() => import('./turkiye.js')) : null;
      const fields = new Map();
      for (const f of rows) {
        if (!validPoint(f) || !f.id || fields.has(f.id) || !Array.isArray(f.runways)) throw new Error('Invalid airport');
        const airport = completeRunway({ ...f, provenance: index.provenance }, index.revision);
        fields.set(f.id, local ? local.applyAip(airport, index.revision) : airport);
      }
      return fields;
    }, signal);
  }

  // The compact directories share [label, id, country, tile, localOnly?]. Resolve just the visible results.
  async function resolve(rows, limit, signal, accept) {
    const found = [];
    for (let i = 0; i < rows.length && found.length < limit;) {
      const batch = rows.slice(i, i + Math.min(4, limit - found.length));
      const fields = await Promise.all(batch.map(async ([, id, , key]) => (await tile(key, signal)).get(id)));
      if (fields.some(f => !f)) throw new Error('Missing airport in indexed tile');
      for (const [j, f] of fields.entries()) if (!accept || accept(f, batch[j])) found.push(f);
      i += batch.length;
    }
    return found;
  }

  /**
   * Exact IATA, ICAO or ident first. A miss falls through to the names of cities and airports unless by is specified.
   * A code that is also a city's whole name (Goa, Kos) gives the city's airports first, then the code's.
   */
  async function search(query, { country, limit = 10, by = 'auto', signal } = {}) {
    const iso = countryCode(country);
    checkLimit(limit);
    if (!['auto', 'code', 'id', 'name'].includes(by)) throw new RangeError('Invalid airport search mode');
    const needle = typeof query === 'string' && words(query);
    if (!needle) return [];
    const code = fold(query.trim()).toUpperCase(), letter = code[0];
    const data = await manifest(signal);
    if (iso && !data.countries[iso]) return [];
    // Asked for beside the code's file: a code is found without the cities too.
    const asked = by === 'auto' || by === 'name' ? cityIdents(needle) : null;
    asked?.catch(() => {});
    let coded = [];
    const includeTR = (!iso || iso === 'TR') && data.countries.TR;
    if (by !== 'name' && /^[A-Z0-9-]+$/.test(code) && data.codes.includes(letter)) {
      const rows = await read(`${data.revision}/codes/${letter}.json`, undefined, signal);
      const hits = rows.filter(([label, id, c]) => label === code && (!iso || c === iso) && (by !== 'id' || id === code));
      coded = hits.sort((a, b) => a[4] - b[4]);
      if (coded.length && !(await asked?.catch(() => null))?.[0].length) return resolve(coded, limit, signal);
      // Keşan has a separate stable ident. Resolve that same row and
      // require the tile's ownership checks to have accepted its ICAO.
      if (!coded.length && includeTR && by !== 'id' && /^LT[A-Z]{2}$/.test(code)) {
        const id = (await loadCode(() => import('./turkiye.js'))).localIdent(code, data.revision);
        const field = id && await get(id, { signal });
        if (field?.provenance?.aipOwner?.icao === code) return [field];
      }
    }
    if (by === 'id' || by === 'code') return [];

    const names = await read(`${data.revision}/names.json`, rows => rows.map(([name, id, c, key]) => [words(name), id, c, key]), signal);
    const local = includeTR ? await loadCode(() => import('./turkiye.js')) : null;
    const named = await asked, idents = new Set(named.flat().map(([id]) => id)), cityRows = new Map();
    const buckets = [[], [], [], []];
    for (const row of names) {
      if (iso && row[2] !== iso) continue;
      if (idents.has(row[1])) cityRows.set(row[1], row);
      let rank = nameRank(row[0], needle);
      const f = row[2] === 'TR' && local?.localAirport(row[1], data.revision);
      if (f) rank = Math.min(rank, nameRank(words(f.name), needle), nameRank(words(f.city), needle));
      if (rank === 4) continue;
      if (buckets[rank].length < limit) buckets[rank].push(row);
    }
    const city = named.map(list => list.filter(([id]) => cityRows.has(id)).map(([id]) => cityRows.get(id)));
    const rests = new Map(named.flat()), byName = new Set(buckets.flat()), rows = new Map();
    for (const row of [city[0], coded, buckets[0], city[1], city[2], buckets[1], buckets[2], buckets[3]].flat())
      if (!rows.has(row[1])) rows.set(row[1], row);
    return resolve([...rows.values()], limit, signal, (field, row) => {
      if (coded.includes(row)) return true;
      if (idents.has(row[1])) {
        const rest = rests.get(row[1]);
        if (!rest || nameRank(row[0], rest) < 3 || [field.icao, field.iata].includes(rest.toUpperCase())) return true;
      }
      // A local-only name must pass the very same tile join as its runway.
      return byName.has(row) && (row[2] !== 'TR' || field.provenance?.aipOwner || nameRank(row[0], needle) < 4);
    });
  }

  async function get(id, { signal } = {}) {
    const [field] = await search(id, { by: 'id', limit: 1, signal });
    return field || null;
  }

  /** Nearest reference points, ordered by great-circle distance, with distanceM on each result. */
  async function nearby({ lat, lon, radiusKm = 50, limit = 20, country } = {}) {
    const point = { lat, lon }, radiusM = radiusKm * 1000, iso = countryCode(country);
    if (!validPoint(point) || !Number.isFinite(radiusKm) || radiusKm < 0 || radiusKm > 500) throw new RangeError('Invalid nearby query');
    checkLimit(limit);
    const keys = nearbyTiles(await manifest(), point, radiusM, iso), found = [];
    for (let i = 0; i < keys.length; i += 4) {
      const batch = await Promise.all(keys.slice(i, i + 4).map(key => tile(key)));
      for (const fields of batch) for (const f of fields.values()) {
        if (iso && f.country !== iso) continue;
        const d = distanceM(point, f);
        if (d <= radiusM) found.push({ ...f, distanceM: d });
      }
    }
    found.sort((a, b) => a.distanceM - b.distanceM || a.id.localeCompare(b.id, 'en'));
    return found.slice(0, limit);
  }

  // A nearest-neighbour search for a sparse class of airfields. Do not cap the number
  // of civil neighbours or the distance. A spherical tile cannot extend farther from
  // its centre than half a diagonal measured with unscaled (equatorial) longitude.
  async function nearestMatching(point, accept, signal) {
    if (!validPoint(point)) return null;
    const index = await manifest(signal), step = index.tileDegrees, cols = 360 / step;
    const extent = step * RAD * R / Math.SQRT2;
    const keys = Object.keys(index.tiles).map(key => {
      const lat = (Math.floor(key / cols) + .5) * step - 90, lon = (key % cols + .5) * step - 180;
      return { key, bound: distanceM(point, { lat, lon }) - extent };
    }).sort((a,b) => a.bound - b.bound);
    let found = null, best = Infinity;
    for (const { key, bound } of keys) {
      if (bound > best) break;
      for (const f of (await tile(key, signal)).values()) {
        const d = distanceM(point, f);
        if (d < best && accept(f)) { found = f; best = d; }
      }
    }
    return found && { ...found, distanceM: best };
  }
  return { manifest, nearby, nearestMatching, search, get };
}
