// The coverage list (tools/qa/kapsam.mjs): states survive a refresh, evidence is required, every pair of values is there.
// Run: node tests/kapsam.test.mjs
import assert from 'node:assert/strict';
import { toCSV, fromCSV, merge, pairs, apply, counts, match, produce, keyOf, MACHINES, NEW, CLEAN, FIXED } from '../tools/qa/kapsam.mjs';

const r = (ad, o = {}) => ({ alan: 'kod', ad, senaryo: 's', makine: '', sahip: 'kod', durum: NEW, tarih: '', commit: '', 'kanıt': '', not: '', ...o });

// CSV: commas, quotes and line breaks in a cell come back as one cell
const odd = [r('a,b', { not: 'he said "no", then', 'kanıt': 'x\ny' }), r('ş')];
assert.deepEqual(fromCSV(toCSV(odd)), [{ ...odd[0], 'kanıt': 'x y' }, odd[1]]);

// refresh: states stay, an untouched row of a file that is gone goes, a judged one and a hand-made one stay
const old = [r('a', { durum: CLEAN, 'kanıt': 't', not: '5 satır' }), r('gone'), r('gone2', { durum: FIXED, 'kanıt': 't' }), r('hand', { not: '[elle]' })];
const m = merge([r('a', { not: '6 satır' }), r('new'), r('new')], old);
assert.deepEqual(m.map((x) => [x.ad, x.durum]), [['a', CLEAN], ['new', NEW], ['gone2', FIXED], ['hand', NEW]]);
assert.match(m[2].not, /kaynağı kalktı/);
assert.equal(merge([], m).find((x) => x.ad === 'gone2').not.match(/kaynağı/g).length, 1, 'the note is written once');

// states: evidence required, unknown states refused, a pattern only touches what it names
const rows = [r('src/a.js', { not: '10 satır' }), r('src/a.jsx'), r('src/b/c.js')], stamp = { tarih: 't', commit: 'c' };
assert.throws(() => apply(rows, { alan: 'kod', ad: 'src/a.js', durum: 'temiz' }, stamp), /kanıt/);
assert.throws(() => apply(rows, { alan: 'kod', ad: 'src/a.js', durum: 'iyi', kanit: 'x' }, stamp), /bilinmiyor/);
assert.equal(apply(rows, { alan: 'kod', ad: 'src/a.js', durum: 'temiz', kanit: 'x', not: 'n' }, stamp), 1);
assert.equal(rows[0].not, '10 satır; n');
assert.equal(apply(rows, { alan: 'kod', ad: 'src/*', durum: 'denenemez (neden)' }, stamp), 3);
assert.equal(match(rows, { ad: 'src/*.js' }).length, 2);
assert.equal(counts(rows).denenemez, 3);

// pairs: every pair that can exist is there, none that cannot
const dims = { a: [1, 2, 3], b: [1, 2, 3], c: [1, 2], d: [1, 2] }, ok = (x) => !(x.a === 1 && x.b === 2);
const table = pairs(dims, ok), names = Object.keys(dims);
for (const x of table) assert.ok(ok(x));
for (const p of names) for (const q of names) if (p < q) for (const v of dims[p]) for (const w of dims[q]) assert.equal(table.some((x) => x[p] === v && x[q] === w), ok({ [p]: v, [q]: w }), `${p}${v} ${q}${w}`);
assert.deepEqual(pairs(dims, ok), table, 'the same table every time');

// the real list: no two rows with one key, every machine and every source file is there
const all = await produce();
assert.equal(new Set(all.map(keyOf)).size, all.length);
for (const k of Object.keys(MACHINES)) assert.ok(all.some((x) => x.alan === 'matris: ikili' && x.makine === k), k);
for (const f of ['src/app/main.js', 'src/core/gpu-guard.js', 'rust/gokyuzu-fdm/src/lib.rs', 'tools/deploy/deploy.sh', 'index.html']) assert.ok(all.some((x) => x.alan === 'kod' && x.ad === f), f);
console.log(`kapsam: ${all.length} rows OK`);
