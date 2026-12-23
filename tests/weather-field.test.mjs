// The air in and around the clouds (src/flight/weather-field.js): the same for the same seed, rough where the picture has a cloud, sharp-edged
// draughts of real strength, calm over airports, no liquid rain high up. rust/gokyuzu-fdm/tests/weather_field.rs holds the same sums.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWeatherField, gripOf } from '../src/flight/weather-field.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8'), keep = (y) => [{ x: 10000, z: -5000, r: 14000, y }], KEEP = keep(0);
// ---- one weather everywhere: the sums stand in one file that the Rust twin's test reads too ----
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer), o = {};
for (const line of read('../rust/gokyuzu-fdm/tests/weather_field.txt').trim().split('\n')) {
  const [kind, seed, y, want] = line.split(' '), f = createWeatherField({ kind, seed: +seed, keepClear: keep(+y) }); let h = 2166136261;
  const add = (v) => { f64[0] = v; h = Math.imul(h ^ u32[0], 16777619); h = Math.imul(h ^ u32[1], 16777619); };
  for (let i = 0; i < 12000; i++) {
    const x = -90000 + i * 15, z = 60000 - i * 11; f.airAt(x, 150 + i * 37 % 12900, z, 100, o, i * 0.05); for (const v of [o.x, o.y, o.z, o.gx, o.gz, o.shake, o.cloud, o.rain, o.snow, o.ice]) add(v);
    const w = f.wetAt(x, z, 100); add(w); add(gripOf(w));
  }
  assert.equal(h >>> 0, +want, `${kind} ${seed} ${y}: the air has changed; if that was meant, write the new sum and run cargo test`);
}
const source = read('../src/flight/weather-field.js').replace(/\/\/.*|\/\*[^]*?\*\//g, '');
assert.ok([...new Set(source.match(/Math\.\w+/g))].every((m) => ['Math.floor', 'Math.max', 'Math.min', 'Math.sqrt'].includes(m)), 'nothing a Rust twin could round differently');

// ---- no history: a place has one air, however one came there ----
for (const kind of ['firtina', 'yagmur']) {
  const a = createWeatherField({ kind, seed: 3 }), b = createWeatherField({ kind, seed: 3 });
  for (let i = 0; i < 700; i++) { const x = (i * 7919) % 160000 - 80000, z = (i * 6131) % 160000 - 80000, y = i % 3 ? 200 + (i * 331) % 12000 : 60; b.airAt(x + 5000 * (i % 7) - 900, y, z - 700, 0, o); assert.deepEqual({ ...b.airAt(x, y, z, 0, {}) }, { ...a.airAt(x, y, z, 0, {}) }); }
}

// ---- high up nothing hangs on the ground below, which a page and its worker may know in different detail ----
for (const kind of ['firtina', 'yagmur', 'kapali']) {
  const f = createWeatherField({ kind, seed: 2 }); for (let i = 0; i < 1500; i++) { const x = (i * 7919) % 160000 - 80000, z = (i * 6131) % 160000 - 80000, y = 4300 + (i * 331) % 8000; assert.deepEqual({ ...f.airAt(x, y, z, 0, {}) }, { ...f.airAt(x, y, z, 371.7, {}) }); }
}

// ---- the slopes are those of the rising air ----
{
  const f = createWeatherField({ kind: 'firtina', seed: 1 }), q = {}, at = (x, y, z) => f.airAt(x, y, z, 0, q).y; let worst = 0, big = 0, n = 0;
  for (const c of f.field.cells(-60000, -60000, 60000, 60000)) if (c.kind === 'storm') for (let i = 0; i < 60; i++) {
    const x = c.x + ((i * 0.37) % 2 - 1) * c.r, z = c.z + ((i * 0.61) % 2 - 1) * c.r, y = 3500 + i * 40; f.airAt(x, y, z, 0, o); const { gx, gz } = o;
    // (left out of the slopes on purpose, being slow: how patchy a draught is, the shake that grows inwards)
    worst += Math.abs((at(x + 0.05, y, z) - at(x - 0.05, y, z)) / 0.1 - gx) + Math.abs((at(x, y, z + 0.05) - at(x, y, z - 0.05)) / 0.1 - gz); big += Math.abs(gx) + Math.abs(gz); n++;
  }
  assert.ok(n > 100 && worst / big < 0.12, `slopes off by ${(worst / big * 100).toFixed(1)} %`);
}

// ---- gusts by the measure of ICAO Annex 3: eddy dissipation rate light 0.10, moderate 0.20, severe 0.45 m^(2/3)/s ----
{
  const f = createWeatherField({ kind: 'firtina', seed: 1 }), q = {}, edr = {};
  for (const c of f.field.cells(-90000, -90000, 90000, 90000)) {
    const y = c.kind === 'storm' ? 6000 : (c.base + c.top) / 2; f.airAt(c.x, y, c.z, 0, q); if (q.cloud < 1) continue;
    let d2 = 0, n = 0; for (let i = 0; i < 24; i++) for (const r of [20, 40]) { const a = i * 0.7, x = c.x + (i % 5) * 31, z = c.z + (i % 7) * 23, u = f.airAt(x, y, z, 0, q).x, v = q.z, d = f.airAt(x + r * Math.cos(a), y, z + r * Math.sin(a), 0, q), w = -(d.x - u) * Math.sin(a) + (d.z - v) * Math.cos(a); d2 += w * w / (2.67 * r ** (2 / 3)); n++; }   // (across the line between the places: D = 4/3 x 2.0 (e r)^(2/3))
    (edr[c.kind] ||= []).push(Math.sqrt(d2 / n));
  }
  const mean = (k) => edr[k].reduce((a, b) => a + b, 0) / edr[k].length;
  assert.ok(mean('heap') > 0.1 && mean('heap') < 0.33 && mean('tower') > mean('heap') && mean('tower') < 0.45 && mean('storm') > 0.45 && mean('storm') < 0.8, `EDR ${['heap', 'tower', 'storm'].map((k) => `${k} ${mean(k).toFixed(2)}`).join(', ')}`);
}

// ---- a microburst (FAA AC 00-54: 45 kt of head wind lost on the mean; AIM 7-1-24: strongest within a few hundred feet of the ground): one flow, nothing lost in it, gone with the height ----
{
  const f = createWeatherField({ kind: 'yagmur', seed: 1 }), p = {}, q = {}; let n = 0;
  for (const c of f.field.cells(-90000, -90000, 90000, 90000)) {
    f.airAt(c.x, 60, c.z, 0, o); const m = c.air; if (!m || !(m.burst > 0)) continue; n++;
    const burst = m.burst, only = (x, y, z) => { m.burst = burst; f.airAt(x, y, z, 0, p); m.burst = 0; f.airAt(x, y, z, 0, q); m.burst = burst; return [p.x - q.x, p.y - q.y, p.z - q.z]; };
    const r = m.burstR, across = (y) => only(m.burstX + r, y, m.burstZ)[0] - only(m.burstX - r, y, m.burstZ)[0];
    assert.ok(Math.abs(across(60) / (2 * burst) - 1) < 0.02 && burst >= 5 && burst <= 8.01, `${across(60)} m/s across, ${burst}`); assert.ok(across(60) > across(25) && across(60) > across(140) && across(600) < 0.12 * across(60));
    assert.ok(only(m.burstX, 100, m.burstZ)[1] < -0.5 && only(m.burstX, 0, m.burstZ)[1] === 0, 'it sinks in the middle, not into the ground');
    for (const [dx, y] of [[0, 50], [0.5, 80], [1.2, 150], [2, 40]]) { const x = m.burstX + dx * r, z = m.burstZ, h = 1, div = (only(x + h, y, z)[0] - only(x - h, y, z)[0] + only(x, y + h, z)[1] - only(x, y - h, z)[1] + only(x, y, z + h)[2] - only(x, y, z - h)[2]) / 2; assert.ok(Math.abs(div) < 0.03 * burst / r, `air is lost: ${div}`); }
  }
  assert.ok(n >= 5, `${n} microbursts`);
}

// ---- strength and place ----
const range = { heap: [1.5, 8], tower: [4, 15], storm: [11, 26] }; let storms = 0, seen = 0, dry = 0;
for (const seed of [1, 2, 3]) {
  const f = createWeatherField({ kind: 'firtina', seed, keepClear: KEEP }), cells = f.field.cells(-90000, -90000, 90000, 90000);
  for (const c of cells) {
    if (c.kind === 'heap' && c.x % 7 > 1) continue;
    const y = c.base + (c.top - c.base) * 0.4, x0 = c.kind === 'storm' ? c.air?.upX ?? (f.airAt(c.x, y, c.z, 0, o), c.air.upX) : (f.airAt(c.x, y, c.z, 0, o), c.air.upX), z0 = c.air.upZ; let mean = 0, n = 0;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { mean += f.airAt(x0 + i * c.air.upR * 0.2, y, z0 + j * c.air.upR * 0.2, 0, o).y; n++; }
    mean /= n; if (c.kind === 'storm') { assert.ok(mean > range.storm[0] && mean < range.storm[1], `storm: ${mean} m/s`); storms++; } else { seen++; if (mean > range[c.kind][0] * 0.6) dry++; }
    assert.ok(f.airAt(x0, 0, z0, 0, o).y === 0, 'no wind out of the ground');
    if (c.kind === 'storm') {
      // its edge: most of the way from still to rising air within 400 m (the gusts, which are on top, taken out by an average over places)
      let rise = 0, still = 0; for (let k = -20; k <= 20; k++) { const w = k * 130; rise += f.airAt(x0 + c.air.upR * 0.9, y, z0 + w * 0.3, 0, o).y; still += f.airAt(x0 + c.air.upR * 1.12, y, z0 + w * 0.3, 0, o).y; }
      assert.ok(rise / 41 > still / 41 + 5, `edge: ${rise / 41} -> ${still / 41}`);
      // rough for 20 NM, less and less
      const at = (d) => { let m = 0; for (let k = 0; k < 4; k++) m = Math.max(m, f.airAt(c.x + (k & 1 ? d : -d) * (k < 2), 6400, c.z + (k & 1 ? d : -d) * (k > 1), 0, o).shake); return m; };
      assert.ok(at(c.r + 5000) > 1 && f.airAt(c.x, 6400, c.z, 0, o).shake > 2.5 && o.shake <= 6.01);
    }
  }
}
assert.ok(storms >= 6 && seen > 50 && dry / seen > 0.8, `${storms} storms, ${dry} of ${seen} small ones lift`);

// ---- with the picture: where a puff is, there the air is rough; clear air far from everything is still, to the last bit ----
const p = createWeatherField({ kind: 'parcali', seed: 4 }); let calm = 0, rough = 0;
for (const c of p.field.cells(-40000, -40000, 40000, 40000)) for (const q of c.puffs) { if (q.wisp > 0 || q.y < q.base + 60 || Math.min(q.rx, q.ry, q.rz) < 150) continue; p.airAt(q.x, q.y, q.z, 0, o); assert.ok(o.cloud > 0.9 && o.shake > 0.85, 'in the middle of a puff'); rough++; }
for (let x = -60000; x < 60000; x += 1500) { p.airAt(x, 8200, x * 0.7, 0, o); if (o.cloud === 0 && o.x === 0 && o.y === 0 && o.z === 0) calm++; }
assert.ok(rough > 300 && calm > 60, `${rough} ${calm}`);

// ---- airports: a light chop at most, however bad the weather around; high up only snow and ice ----
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const f = createWeatherField({ kind: 'firtina', seed, keepClear: KEEP });
  for (let d = 0; d < 9000; d += 450) for (const h of [20, 150, 600, 1500]) { f.airAt(10000 + d * 0.8, h, -5000 - d * 0.6, 0, o); assert.ok(o.shake < 1.5 && Math.abs(o.y) < 6 && o.cloud === 0, `seed ${seed} ${d} m, ${h} m: ${o.shake} ${o.y}`); }
  for (let i = 0; i < 300; i++) { f.airAt(i * 611 % 90000 - 45000, 6400, i * 347 % 90000 - 45000, 0, o); assert.equal(o.rain, 0, 'liquid rain at 21,000 ft'); assert.ok(o.snow >= 0 && o.ice >= 0 && o.ice <= 1); }
}
// ---- wet ground ----
const w = createWeatherField({ kind: 'yagmur', seed: 1 }); let wet = 0; for (let i = 0; i < 200; i++) { const v = w.wetAt(i * 700 - 70000, i * 300, 100); assert.ok(v >= 0 && v <= 2); wet += v > 0.5; } assert.ok(wet > 60, `${wet}`);
assert.equal(gripOf(0), 1); assert.ok(Math.abs(1 / gripOf(1) - 1.32) < 1e-12 && Math.abs(1 / gripOf(2) - 1.74) < 1e-12);
console.log('PASS weather field: one air per seed as in Rust, rough where the clouds stand by the measure of ICAO, sharp draughts and microbursts of real strength, calm airports, no rain at 21,000 ft');
