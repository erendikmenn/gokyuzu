// The highest ground along a planned World flight, known before any of it is drawn.
// Two sources: the 1.2 km relief pages around both fields and along a short route, and, where that relief shows hills
// close to a field, its 90 m survey cells. Only pages of the installed map are read, never a live gateway. Everything
// is reduced to block maxima. A missing page is unknown (-Infinity): the plan there stays as it is without this file.
import { runwayEnds } from '../../flight/fixedwing-autopilot.js';
import { primaryRegion } from './region-grid.js';
import { decodeHeights } from './survey-heights.js';

const M = 111195, RAD = Math.PI / 180;
const EDGE = 451, NODES = 90;                    // relief42: a 5° page, 90 intervals a degree
const SIDE = 1200, BLOCK = 3, FINE = SIDE / BLOCK; // survey cell: 1°, block maxima of about 280 m
const AROUND = 130e3, NEAR = 42e3, HILL = 220;   // m around a field: relief, survey cells; the relief that asks for them
const SHORT = 1000e3;                            // an airliner's longer flight cruises above every summit
const metres = Float32Array.from({ length: 256 }, (_, i) => 9000 * (i / 255) ** 2);

const half = h => {
  const e = h >> 10 & 31, f = h & 1023, v = e ? (1 + f / 1024) * 2 ** (e - 15) : f * 2 ** -24;
  return h & 0x8000 ? -v : v;
};

async function gunzip(bytes, size) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(stream).arrayBuffer();
  if (data.byteLength !== size) throw new Error('Elevation size');
  return data;
}

/** Block maxima (m) of a survey cell of 1200² half floats. */
export function surveyBlocks(buffer) {
  const src = new Uint16Array(buffer), out = new Int16Array(FINE * FINE);
  for (let j = 0, q = 0; j < SIDE; j++) {
    const row = (j / BLOCK | 0) * FINE;
    for (let i = 0; i < SIDE; i++, q++) {
      const h = half(src[q]), k = row + (i / BLOCK | 0);
      if (h > out[k]) out[k] = Math.ceil(h);
    }
  }
  return out;
}

/**
 * The degree (x, y) of a relief page as block maxima. The relief is smoothed: summits stand above its nodes, the more the
 * steeper the land is. A share of the height range around a block covers most of them
 * (all but 0.2 to 10 % of the blocks in twelve mountain areas); the clearance asked for takes the rest.
 */
export function reliefBlocks(page, x, y) {
  const out = new Int16Array(NODES * NODES), ox = (x % 5) * NODES, oy = (y % 5) * NODES;
  for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) {
    let top = 0, low = 255, near = 0;
    for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
      const u = Math.min(EDGE - 1, Math.max(0, ox + i + a)), v = Math.min(EDGE - 1, Math.max(0, oy + j + b)), h = page[v * EDGE + u];
      if (h > near) near = h;
      if (h < low) low = h;
      if (h > top && a >= 0 && a <= 1 && b >= 0 && b <= 1) top = h;
    }
    out[j * NODES + i] = Math.ceil(metres[top] + .6 * (metres[near] - metres[low]));
  }
  return out;
}

/** Cells (1°) → highest ground (m) within `r` m of a route point; -Infinity where nothing is known. */
export function groundTop(utm, cells) {
  const memos = new Map();
  return (x, z, r = 1000) => {
    let memo = memos.get(r);
    if (!memo) memos.set(r, memo = new Map());
    const id = (Math.round(x / 250) + 2 ** 20) * 2 ** 21 + Math.round(z / 250);
    let top = memo.get(id);
    if (top !== undefined) return top;
    top = -Infinity;
    const { lon, lat } = utm.inv(x, -z), dy = r / M, dx = dy / Math.max(.02, Math.cos(lat * RAD));
    const X = lon + 180, Y = 90 - lat;
    for (let cy = Math.floor(Y - dy); cy <= Math.floor(Y + dy); cy++) for (let cx = Math.floor(X - dx); cx <= Math.floor(X + dx); cx++) {
      const cell = cells.get((cx % 360 + 360) % 360 + '-' + cy);
      if (!cell) continue;
      const n = Math.sqrt(cell.length), at = v => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
      for (let j = at(Y - dy - cy); j <= at(Y + dy - cy); j++) for (let i = at(X - dx - cx); i <= at(X + dx - cx); i++)
        if (cell[j * n + i] > top) top = cell[j * n + i];
    }
    if (memo.size > 60000) memo.clear();
    memo.set(id, top);
    return top;
  };
}

/** Degrees within `r` m of a point. */
function around(utm, { x, z }, r, out = new Set()) {
  const { lon, lat } = utm.inv(x, -z), dy = r / M, dx = dy / Math.max(.05, Math.cos(lat * RAD)), X = lon + 180, Y = 90 - lat;
  for (let cy = Math.floor(Y - dy); cy <= Math.floor(Y + dy); cy++) for (let cx = Math.floor(X - dx); cx <= Math.floor(X + dx); cx++) {
    // the nearest point of the cell
    const u = Math.max(cx - X, 0, X - cx - 1) / dx, v = Math.max(cy - Y, 0, Y - cy - 1) / dy;
    if (cy >= 0 && cy < 180 && u * u + v * v <= 1) out.add((cx % 360 + 360) % 360 + '-' + cy);
  }
  return out;
}
// The relief shows the bed under the ice of Greenland and Antarctica (relief-pages.js).
const covered = (x, y) => y >= 5 && y < 150 && !(y < 31 && x >= 105 && x < 170);

/**
 * Read what the plan between the two fields of `runways` needs. source: { has(key), read(key, signal) }, the installed
 * map's pages. → { top(x, z, r), lost } or null when the map has no relief. early(relief): the relief pages alone, a few
 * hundred kB, while the survey cells still load. all: the whole way, however long it is.
 */
export async function routeRelief(runways, utm, source, signal, early, all = false) {
  const fields = runways.airports.slice(0, 2);
  if (fields.length < 2 || !source?.has?.('relief42/0-1')) return null;
  const [a, b] = fields.map(f => f.center), length = Math.hypot(b.x - a.x, b.z - a.z);
  const wanted = new Set();
  for (const p of [a, b]) around(utm, p, AROUND, wanted);
  // hills nobody knows: no relief around a field (Iceland, where survey cells reach 42 km at most), or a page that did not come
  let lost = [...wanted].some(key => !covered(...key.split('-').map(Number)));
  if (all || length < SHORT) for (let s = 100e3; s < length; s += 50e3)
    around(utm, { x: a.x + (b.x - a.x) * s / length, z: a.z + (b.z - a.z) * s / length }, 40e3, wanted);

  const pages = new Map(), cells = new Map();
  await Promise.all([...wanted].map(async key => {
    const [x, y] = key.split('-').map(Number), id = 'relief42/' + Math.floor(x / 5) + '-' + Math.floor(y / 5);
    if (!covered(x, y) || !source.has(id)) return;
    if (!pages.has(id)) pages.set(id, source.read(id, signal).then(bytes => bytes && gunzip(bytes, EDGE * EDGE)).then(d => d && new Uint8Array(d)));
    const page = await pages.get(id).catch(() => null);
    if (page) cells.set(key, reliefBlocks(page, x, y)); else lost = true;
  }));
  signal?.throwIfAborted();

  // hills near a field: the exact heights
  if (cells.size) early?.({ top: groundTop(utm, new Map(cells)), lost });
  const coarse = groundTop(utm, cells), exact = new Set();
  for (const f of fields) for (const key of around(utm, f.center, NEAR)) {
    const cell = cells.get(key), level = f.elevation + HILL;
    if (!cell || cell.some(h => h > level) && coarse(f.center.x, f.center.z, NEAR) > level) exact.add(key);
  }
  await Promise.all([...exact].map(async key => {
    const survey = 'h52/' + key, dem = 'v1/dem/' + key.replace('-', '/') + '.gz';
    try {
      const id = source.has(survey) ? survey : source.has(dem) ? dem : null, bytes = id && await source.read(id, signal);
      if (bytes) cells.set(key, surveyBlocks(id === survey ? await decodeHeights(bytes) : await gunzip(bytes, SIDE * SIDE * 2)));
    } catch (error) { if (signal?.aborted) throw error; }     // (the relief of that cell stays)
  }));
  return cells.size ? { top: groundTop(utm, cells), lost } : null;
}

const STEEPEST = 4.5;                            // degrees, the most runwayEnds() takes for an end's `glideslope`
/**
 * A hill in the 3° glide path of a landing end: the lowest steeper path over it, in tenths of a degree, as such a field
 * has in reality. An end whose hill no path clears stays as it is, and so do the surveyed regions with their own data.
 */
export function clearSlopes(runways, top) {
  for (const e of runwayEnds(runways)) {
    if (!e.landing || primaryRegion(e.airport)) continue;
    let tan = 0;
    for (let s = 3000; s <= 13000; s += 200) {
      const h = top(e.x - e.dx * s, e.z - e.dz * s, 300);
      if (h > 0) tan = Math.max(tan, (h + Math.min(60, 20 + (s - 3000) * .01) - e.elevation) / (s + 300));
    }
    const deg = Math.ceil(Math.atan(tan) / RAD * 10) / 10;
    if (deg <= e.gsDeg || deg > STEEPEST) continue;
    const field = runways.airports.find(a => a.icao === e.airport);
    for (const r of field.runways) for (const end of r.ends) if (end.ident === e.ident && end.x === e.px && end.z === e.pz) end.glideslope = deg;
    Object.assign(e, { gsDeg: deg, gs: deg * RAD, gsTan: Math.tan(deg * RAD) });
  }
}

/**
 * Read the relief of a World route for at most `wait` ms and put to use what has come by then, before the world is built.
 * all: for a fighter or a helicopter, whose cruise is not above every summit. Where some of it is missing the route is
 * planned as over flat land and the player is told (game-route.js routeWarning).
 */
export async function prepareRoute(runways, utm, { wait = 6000, all = false } = {}, source = { has: globalThis.irtifaHasAsset, read: globalThis.irtifaSurface }) {
  if (!source.has?.('relief42/0-1') || !source.read) return;
  const stop = new AbortController();
  let relief = null, timer;
  const read = routeRelief(runways, utm, source, stop.signal, early => { relief = early; }, all).then(r => { relief = r || relief; }, () => {});
  await Promise.race([read, new Promise(done => { timer = setTimeout(done, wait); })]);
  clearTimeout(timer);
  stop.abort();
  if (relief) useRelief(runways, relief);
  // (a page that did not come counts too, and a field without all of its pages)
  if (!relief || relief.lost || runways.airports.some(a => relief.top(a.center.x, a.center.z) === -Infinity)) Object.defineProperty(runways, 'reliefLate', { value: true, configurable: true });
}
export function useRelief(runways, relief) {
  clearSlopes(runways, relief.top);
  Object.defineProperty(runways, 'relief', { value: relief, configurable: true });   // (not enumerable: never in a save or a clone)
}
