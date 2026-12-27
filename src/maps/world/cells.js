// Sparse cells of the geodetic normal on a cube. No longitude seam, no special polar tiles.
// Face order +X, -X, +Y, -Y, +Z, -Z. Within a face u and v follow the other two ECEF axes in cyclic order.
const N = 128, AREA = N * N, RAD = Math.PI / 180;
const index = t => Math.min(N - 1, Math.max(0, Math.floor((1 + t) * N / 2)));

function key(x, y, z) {
  const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z);
  if (a >= b && a >= c) return (x < 0 ? AREA : 0) + index(z / a) * N + index(y / a);
  if (b >= c) return (y < 0 ? 3 : 2) * AREA + index(x / b) * N + index(z / b);
  return (z < 0 ? 5 : 4) * AREA + index(y / c) * N + index(x / c);
}

export function cellAt({ lat, lon }) {
  const c = Math.abs(lat) === 90 ? 0 : Math.cos(lat * RAD);
  return key(c * Math.cos(lon * RAD), Math.abs(lon) === 180 ? 0 : c * Math.sin(lon * RAD), Math.sin(lat * RAD));
}

function sample(id, i, j, read) {
  const face = Math.floor(id / AREA), sign = face % 2 ? -1 : 1;
  const u = (id % N + i) * 2 / N - 1, v = (Math.floor(id / N) % N + j) * 2 / N - 1;
  return face < 2 ? read(sign, u, v) : face < 4 ? read(v, sign, u) : read(u, v, sign);
}

const degrees = (x, y, z) => ({ lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD });
/** Fractional cell coordinates, (0,0) to (1,1). */
export const cellPoint = (id, i, j) => sample(id, i, j, degrees);

export function neighborhood(id) {
  const ids = new Set([id]);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) ids.add(sample(id, i + .5, j + .5, key));
  return ids;
}

/** load(id, signal) → a bounded payload or null. Swap whole windows; the previous one stays at its
 * own coordinates until the replacement is ready. At most 9 visible + 9 staged + 3 requests, including
 * cancelled requests still settling. No queue of old positions, even if the provider ignores abort. */
export function createCellStream(load, release = () => {}) {
  let center = null, showing = null, wanted = new Set(), visible = new Map(), closed = false;
  const staged = new Map(), jobs = new Map(), failed = new Set();

  function pump() {
    if (closed || showing === center) return;
    for (const id of wanted) {
      if (jobs.size >= 3) return;
      if (visible.has(id) || staged.has(id) || jobs.has(id) || failed.has(id)) continue;
      const job = new AbortController();
      jobs.set(id, job);
      request(id, job.signal);
    }
    if (failed.size) return;
    for (const id of wanted) if (!visible.has(id) && !staged.has(id)) return;
    const next = new Map();
    for (const id of wanted) next.set(id, visible.get(id) ?? staged.get(id));
    for (const [id, data] of visible) if (!wanted.has(id)) release(data);
    staged.clear();
    visible = next;
    showing = center;
  }

  async function request(id, signal) {
    let data;
    try { data = await load(id, signal); } catch { /* unavailable, or cancelled */ }
    jobs.delete(id);
    if (closed || signal.aborted) {
      if (data != null) release(data);
    } else if (data == null) failed.add(id);
    else staged.set(id, data);
    pump();
  }

  function update(point) {
    const id = cellAt(point);
    if (closed || center === id) return;
    center = id;
    wanted = neighborhood(id);
    failed.clear();
    for (const [k, job] of jobs) if (!wanted.has(k)) job.abort();
    for (const [k, data] of staged) if (!wanted.has(k)) { staged.delete(k); release(data); }
    pump();
  }

  function dispose() {
    closed = true;
    for (const job of jobs.values()) job.abort();
    for (const data of visible.values()) release(data);
    for (const data of staged.values()) release(data);
    visible.clear();
    staged.clear();
    failed.clear();
    center = showing = null;
  }

  return {
    update, dispose,
    retry() { failed.clear(); pump(); },
    get visible() { return visible; },
    get center() { return center; },
    get current() { return showing === center ? visible.get(center) : undefined; },
    get pending() { return jobs.size; },
    get missing() { return failed.size; },
  };
}
