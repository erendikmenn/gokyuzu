// Opt-in reader for tools/geo/world/build.py. No registry hooks, background work or data until the first query.
const RAD = Math.PI / 180, R = 6371008.8;
const validPoint = p => Number.isFinite(p?.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
const deltaLon = (a, b) => (a - b + 540) % 360 - 180;

export function distanceM(a, b) {
  if (Math.abs(a.lat) === 90 || Math.abs(b.lat) === 90) return Math.abs(a.lat - b.lat) * RAD * R;
  const dy = (b.lat - a.lat) * RAD, dx = deltaLon(b.lon, a.lon) * RAD;
  const h = Math.sin(dy / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dx / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
}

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

async function fetchJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`World airports: ${response.status} ${path}`);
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

/** A reader pins a single revision. The loader takes a URL and returns parsed JSON as in loadMap. */
export function createWorldAirports({ baseURL = '/.cache/world-airports/', loadJSON = fetchJSON } = {}) {
  const root = String(baseURL).replace(/\/?$/, '/');
  const cache = new Map(), pending = new Map();
  let index;

  // Coalesce concurrent requests, allow retries and bound the number of resident tiles on long flights.
  async function read(path, decode) {
    if (cache.has(path)) {
      const value = cache.get(path);
      cache.delete(path);
      cache.set(path, value);
      return value;
    }
    if (!pending.has(path)) {
      const job = Promise.resolve().then(() => loadJSON(root + path)).then(decode).then(value => {
        cache.set(path, value);
        if (cache.size > 16) cache.delete(cache.keys().next().value);
        return value;
      }).finally(() => pending.delete(path));
      pending.set(path, job);
    }
    return pending.get(path);
  }

  async function manifest() {
    if (!index) index = await read('manifest.json', data => {
      if (data?.schema !== 1 || !/^[0-9a-f]{64}$/.test(data.revision) || data.tileDegrees !== 4 ||
          !data.tiles || !data.countries || !Array.isArray(data.codes)) throw new Error('Invalid world airport manifest');
      return data;
    });
    return index;
  }

  function tile(key) {
    if (!/^\d+$/.test(key) || !Object.hasOwn(index.tiles, key)) throw new Error('Invalid airport tile key');
    return read(`${index.revision}/tiles/${key}.json`, rows => {
      if (!Array.isArray(rows) || rows.length !== index.tiles[key]) throw new Error('Invalid airport tile');
      const fields = new Map();
      for (const f of rows) {
        if (!validPoint(f) || !f.id || fields.has(f.id) || !Array.isArray(f.runways)) throw new Error('Invalid airport');
        fields.set(f.id, { ...f, provenance: index.provenance });
      }
      return fields;
    });
  }

  /** Nearest reference points, ordered by great-circle distance, with distanceM on each result. */
  async function nearby({ lat, lon, radiusKm = 50, limit = 20, country } = {}) {
    const point = { lat, lon }, radiusM = radiusKm * 1000, iso = countryCode(country);
    if (!validPoint(point) || !Number.isFinite(radiusKm) || radiusKm < 0 || radiusKm > 500) throw new RangeError('Invalid nearby query');
    checkLimit(limit);
    const keys = nearbyTiles(await manifest(), point, radiusM, iso), found = [];
    for (let i = 0; i < keys.length; i += 4) {
      const batch = await Promise.all(keys.slice(i, i + 4).map(tile));
      for (const fields of batch) for (const f of fields.values()) {
        if (iso && f.country !== iso) continue;
        const d = distanceM(point, f);
        if (d <= radiusM) found.push({ ...f, distanceM: d });
      }
    }
    found.sort((a, b) => a.distanceM - b.distanceM || a.id.localeCompare(b.id, 'en'));
    return found.slice(0, limit);
  }

  return { manifest, nearby };
}
