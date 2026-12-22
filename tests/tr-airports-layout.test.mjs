// What stands on the airfields of the Türkiye map: fences go round the pavement, parked aircraft keep clear of one another,
// of buildings, masts and taxiing traffic, invented bases have what a base needs, and neighbours leave each other's ground free.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const file = path => new URL('../' + path, import.meta.url), read = path => JSON.parse(readFileSync(file(path), 'utf8'));
const DIR = 'assets/tr/airports/';
if (!existsSync(file(DIR + 'manifest.json'))) { console.log('SKIP tr-airports-layout: airfields not built'); process.exit(0); }
const table = new Map(read('data/tr/runways.json').airports.map(a => [a.icao, a]));
const use = new Map(read('data/tr/airfields.json').airfields.map(a => [a.icao, a.use]));
const useOf = icao => use.get(icao);
const ARMY = /asker|komutan|military|nizamiye|kışla|karargah|garnizon|jandarma/, plain = s => s.replaceAll('I', 'ı').replaceAll('İ', 'i').toLowerCase().replaceAll('mılıtary', 'military');
let bases = 0;

// [metres forward of the nose wheel, half length, half width] as in src/world-sf/airports_props.js
const BODY = { narrow: [[-13.7, 18.8, 2], [-13, 3.6, 17.9]], wide: [[-24.6, 31.4, 3], [-22, 6, 30]], fighter: [[-2.5, 7.6, 4.8]], heli: [[-2.2, 7.7, 2]],
  ga: [[-2.6, 3.7, .6], [-1.3, .8, 5.5]], trainer: [[-2.9, 4.9, .7], [-2.4, 1.1, 5.2]], transport: [[-9.5, 14.9, 2.3], [-7.8, 2.4, 20.1]] };
BODY.remote = BODY.small = BODY.narrow;
const body = s => BODY[s.cls].map(([at, long, half]) => {
  const h = s.h * Math.PI / 180, f = [Math.sin(h), -Math.cos(h)], r = [Math.cos(h), Math.sin(h)];
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [s.x + f[0] * (at + a * long) + r[0] * b * half, s.z + f[1] * (at + a * long) + r[1] * b * half]);
});
const inside = (x, z, poly) => {
  let yes = false;
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const [ax, az] = poly[k], [bx, bz] = poly[i];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) yes = !yes;
  }
  return yes;
};
const cross = (p, q, a, b) => {
  const s = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return s(p, q, a) !== s(p, q, b) && s(a, b, p) !== s(a, b, q);
};
const meet = (p, q) => inside(...p[0], q) || inside(...q[0], p) || p.some((a, i) => q.some((c, k) => cross(a, p[(i + 1) % p.length], c, q[(k + 1) % q.length])));

function field(id) {
  const m = read(DIR + id + '.json'), b = readFileSync(file(DIR + id + '.bin')), cell = 30, grid = new Map();
  const arr = k => { const [o, n, t] = m.arrays[k], T = { f32: Float32Array, u16: Uint16Array, u32: Uint32Array }[t]; return new T(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * T.BYTES_PER_ELEMENT)); };
  for (const k of ['runway', 'runway2', 'taxiway', 'apron', 'pad']) {
    if (!m.arrays[`surf.${k}.p`]) continue;
    const p = arr(`surf.${k}.p`), i = arr(`surf.${k}.i`);
    for (let n = 0; n < i.length; n += 3) {
      const t = [0, 1, 2].map(j => [p[i[n + j] * 2], p[i[n + j] * 2 + 1]]), xs = t.map(q => q[0]), zs = t.map(q => q[1]);
      for (let a = Math.floor(Math.min(...xs) / cell); a <= Math.floor(Math.max(...xs) / cell); a++)
        for (let c = Math.floor(Math.min(...zs) / cell); c <= Math.floor(Math.max(...zs) / cell); c++) {
          const key = a + ',' + c;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(t);
        }
    }
  }
  const [ox, oz] = m.origin, roll = m.arrays['surf.taxiway.p'] ? [arr('surf.taxiway.p'), arr('surf.taxiway.i')] : [[], []];
  /** Is a place of the map on this field's pavement? */
  const paved = (x, z) => (grid.get(Math.floor((x - ox) / cell) + ',' + Math.floor((z - oz) / cell)) || []).some(t => inside(x - ox, z - oz, t));
  return { m, paved, roll };
}

const ids = readdirSync(file(DIR)).filter(f => /^(lt|lc)\w\w\.json$/.test(f)).map(f => f.slice(0, 4));
const fields = new Map(ids.map(id => [id, field(id)]));
const wrong = [], say = (id, text) => wrong.push(id.toUpperCase() + ' ' + text);
let aircraft = 0, fences = 0;
for (const [id, { m, paved, roll }] of fields) {
  const icao = id.toUpperCase(), [ox, oz] = m.origin, base = useOf(icao) === 'askeri';
  const near = [...fields.values()].filter(f => Math.hypot(f.m.origin[0] - ox, f.m.origin[1] - oz) < 12000);
  const onPavement = (x, z) => near.some(f => f.paved(x + ox, z + oz));
  const strips = table.get(icao).runways.map(r => ({ a: [r.ends[0].x - ox, r.ends[0].z - oz], b: [r.ends[1].x - ox, r.ends[1].z - oz], w: r.width }));
  const onStrip = (x, z) => strips.some(({ a, b, w }) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], s = (x - a[0]) * u[0] + (z - a[1]) * u[1], o = Math.abs((z - a[1]) * u[0] - (x - a[0]) * u[1]);
    return s > -60 && s < L + 60 && o < w / 2 + 30;
  });
  const solid = m.buildings.filter(b => b.poly?.length > 2 && b.kind !== 'has');

  for (const line of m.fence || []) {
    fences++;
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
      let hit = null;
      for (let j = 0; j <= n && !hit; j++) {
        const x = a[0] + (b[0] - a[0]) * j / n, z = a[1] + (b[1] - a[1]) * j / n;
        hit = onStrip(x, z) ? 'a runway strip' : onPavement(x, z) ? 'pavement' : solid.some(q => inside(x, z, q.poly)) ? 'a building' : null;
        if (hit) say(id, `fence on ${hit} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  }

  const parked = m.stands.filter(s => s.occ && BODY[s.cls]).map(s => ({ s, parts: body(s) }));
  aircraft += parked.length;
  const masts = m.props.filter(p => p.t === 'floodlight');
  parked.forEach(({ s, parts }, i) => {
    const name = `${s.cls} on stand ${s.ref || i}`;
    for (const o of parked.slice(i + 1)) if (Math.hypot(o.s.x - s.x, o.s.z - s.z) < 90 && parts.some(p => o.parts.some(q => meet(p, q)))) say(id, `${name} stands in the aircraft on ${o.s.ref || 'the next one'}`);
    for (const q of solid) if (Math.hypot(q.poly[0][0] - s.x, q.poly[0][1] - s.z) < 600 && parts.some(p => meet(p, q.poly))) say(id, `${name} stands in ${q.name || q.kind}`);
    for (const p of masts) if (parts.some(q => inside(p.x, p.z, q))) say(id, `${name} has a mast through it`);
    if (!paved(s.x + ox, s.z + oz)) say(id, `${name} is off the pavement`);
  });
  for (const car of m.props) if (car.t === 'family_car') {
    if (masts.some(p => Math.hypot(p.x - car.x, p.z - car.z) < 1.5)) say(id, 'a mast through a car');
    if (onPavement(car.x, car.z)) say(id, `a car on an apron at ${car.x}, ${car.z}`);
  }
  // a taxiway leads round a terminal, never through it (up to 150 m² of a hall's edge lies over one on the map)
  for (const b of solid) if (b.kind === 'terminal' && roll[1].length) {
    let area = 0;
    for (let n = 0; n < roll[1].length; n += 3) {
      const t = [0, 1, 2].map(j => [roll[0][roll[1][n + j] * 2], roll[0][roll[1][n + j] * 2 + 1]]);
      if (inside((t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, b.poly)) area += Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) / 2;
    }
    if (area > 150) say(id, `${area.toFixed(0)} m² of taxiway inside ${b.name || b.kind}`);
  }
  // cars park on the land side, signs stand beside the pavement
  const toRunway = p => Math.min(...strips.map(({ a, b }) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], s = Math.max(0, Math.min(L, (p.x - a[0]) * u[0] + (p.z - a[1]) * u[1]));
    return Math.hypot(p.x - a[0] - u[0] * s, p.z - a[1] - u[1] * s);
  }));
  const close = m.props.filter(p => p.t === 'family_car' && toRunway(p) < 110);
  if (close.length) say(id, `${close.length} cars within 110 m of a runway`);
  if (id !== 'ltac' && id !== 'ltbj') for (const s of m.signs) if (paved(s.x + ox, s.z + oz)) say(id, `a sign on the pavement at ${s.x}, ${s.z}`);
  // what stands on the military side of a shared field is ours: no building of the map with a military name
  if (useOf(icao) !== 'sivil') for (const b of m.buildings) if (/\(/.test(b.name || '') && ARMY.test(plain(b.name.split('(').slice(1).join('(')))) say(id, `${b.id} is a military building of the map`);
  if (id !== 'ltac' && id !== 'ltbj') for (const b of solid) if (!['pier'].includes(b.kind)) {
    const x = b.poly.reduce((n, p) => n + p[0], 0) / b.poly.length, z = b.poly.reduce((n, p) => n + p[1], 0) / b.poly.length;
    if (inside(x, z, b.poly) && near.some(f => f.m !== m && f.paved(x + ox, z + oz))) say(id, `${b.name || b.kind} stands on the pavement next door`);
  }
  assert.ok(!m.floods || m.floods.length || !m.arrays['surf.apron.p'], icao + ': no light on the apron');
  if (base) {
    bases++;
    assert.ok(parked.length + m.stands.filter(s => s.occ && s.cls === 'fighter_has').length >= 2, icao + ': an empty base');
    assert.ok(m.buildings.filter(b => b.kind === 'hangar_mil').length >= 1, icao + ': no hangar');
    assert.ok(m.arrays['surf.road.p'] && m.props.some(p => p.t === 'family_car'), icao + ': no roads or cars');
    assert.ok(m.structures.some(s => s.kind === 'tower_generic'), icao + ': no tower');
  }
}
assert.deepEqual(wrong.slice(0, 60), [], `${wrong.length} faults`);
assert.equal(bases, 20, 'every military field was looked at');
console.log(`PASS tr-airports-layout: ${fields.size} fields, ${aircraft} parked aircraft, ${fences} pieces of fence, ${bases} bases`);
