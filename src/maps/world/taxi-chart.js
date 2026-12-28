// One immutable centre-line chart per airport, independent of the camera,
// the graphics preset and the residency of the neighbouring scenery tiles.
const MAX_BYTES = 512 * 1024;
const MAX_POINTS = 24000;

export function projectTaxiChart(data, gate, utm) {
  if (data?.v !== 1 || data.id !== gate.icao || !Array.isArray(data.lines) || !data.lines.length ||
      data.lines.length > 4096) throw Error('Invalid taxi chart');
  let count = 0;
  function project(line, min) {
    if (!Array.isArray(line) || line.length < min || line.length % 2 ||
        (count += line.length / 2) > MAX_POINTS) throw Error('Invalid taxi path');
    const path = [];
    for (let i = 0; i < line.length; i += 2) {
      const lon = line[i], lat = line[i+1];
      if (!Number.isInteger(lon) || !Number.isInteger(lat) || Math.abs(lon) > 180e7 ||
          Math.abs(lat) > 85e7) throw Error('Invalid taxi point');
      const [x, n] = utm.fwd(lon / 1e7, lat / 1e7);
      if (!(Math.hypot(x - gate.x, n + gate.z) <= 9000)) throw Error('Taxi path outside airport');
      path.push({ x, z: -n });
    }
    return path;
  }
  const paths=data.lines.map(line=>project(line,4));
  // Optional survey from the same z14 slices. Do not infer concrete from
  // the stand box. A missing outer ring or a bad hole invalidates the page.
  if (data.aprons !== undefined) {
    if (!Array.isArray(data.aprons) || data.aprons.length>512) throw Error('Invalid apron count');
    paths.aprons=data.aprons.map(polygon=>{
      if (!Array.isArray(polygon) || !polygon.length || polygon.length>32) throw Error('Invalid apron rings');
      return polygon.map(ring=>project(ring,6));
    });
  }
  return paths;
}

async function decode(bytes) {
  if (!bytes?.byteLength || bytes.byteLength > MAX_BYTES) throw Error('Bad taxi data');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader(), text = new TextDecoder();
  let size = 0, json = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(json + text.decode());
    size += value.length;
    if (size > 2 * MAX_BYTES) { await reader.cancel(); throw Error('Oversize taxi data'); }
    json += text.decode(value, { stream: true });
  }
}

export function attachTaxiChart(gate, utm) {
  if (!utm?.fwd) return;
  let paths, loading, retry = 0;
  async function read() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const bytes = await globalThis.irtifaTaxi(gate.icao, controller.signal);
      if (!bytes) { retry = Infinity; return; }
      paths = projectTaxiChart(await decode(bytes), gate, utm);
    } catch {
      // A partial chart can never authorize movement. Retain the normal
      // live path / manual taxi choices after a missing or failed read.
      retry = Date.now() + 30000;
    } finally { clearTimeout(timer); }
  }
  function prepareTaxi() {
    if (paths || !globalThis.irtifaTaxi || Date.now() < retry) return;
    return loading ??= read().finally(() => { loading = null; });
  }
  Object.defineProperties(gate, {
    prepareTaxi: { value: prepareTaxi },
    chartPaths: { value: () => paths },
  });
}
