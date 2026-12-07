// Snapshot schema tests (src/sim/schema.js, docs/arch/sim-split.md): the generated offsets are deterministic, every
// field has its own slots, flag bits never overlap or straddle a word, the regions follow each other without gaps, and
// the string / reference tables keep their ids. Run: node tests/sim-schema.test.mjs
// No framework: prints a PASS/FAIL table, exits 1 on failure.
import { layout, GROUPS, H, SLOT, CMD, EV, INPUT_FIELDS, SCHEMA_VERSION, STRING_SEEDS, StringTable, RefTable, createBuffer, bitAddress, DERIVED } from '../src/sim/schema.js';

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }

const L = layout(), L2 = layout();
check('Layout is a pure function of the schema (two calls give the same offsets)', JSON.stringify(L) === JSON.stringify(L2), `${L.size} Float64 (${(L.size * 8 / 1024).toFixed(1)} KB), slot ${L.slotSize}`);

// every group: header slots, shape, data; regions contiguous and inside the slot
{
  let off = SLOT.size, ok = true, why = '';
  for (const g of L.groups) {
    if (g.present !== off || g.count !== off + 1 || g.shapeLen !== off + 2 || g.shape !== off + 3 || g.data !== off + 3 + g.nFields) { ok = false; why = g.id; }
    off = g.data + g.elements * g.elemSize;
  }
  check('Group regions follow each other without gaps or overlaps (present, count, shape, data)', ok && off === L.slotSize, why || `${L.groups.length} groups`);
}
// values: every field its own slots inside its element; flag bits unique, never straddling a word for two-bit fields
{
  let ok = true, why = '';
  for (const g of L.groups) {
    const used = new Set(), bits = new Set();
    for (const f of g.fields) {
      const n = f.type === 'v3' ? 3 : f.type === 'q4' ? 4 : f.type[0] === 'a' ? 1 + f.max : f.type === 'b' ? 0 : 1;
      for (let i = 0; i < n; i++) { const s = f.val + i; if (used.has(s) || s < 0) { ok = false; why = `${g.id}.${f.name}`; } used.add(s); }
      const nb = f.type === 'b' ? 1 : f.type === 'n' ? 2 : 0;
      if (nb && f.val < 0 && f.type === 'n') { ok = false; why = `${g.id}.${f.name} value`; }
      for (let i = 0; i < nb; i++) { const b = f.bit + i; if (bits.has(b)) { ok = false; why = `${g.id}.${f.name} bit`; } bits.add(b); }
      if (nb === 2 && (f.bit >> 5) !== ((f.bit + 1) >> 5)) { ok = false; why = `${g.id}.${f.name} straddles`; }
      if (nb === 0 && f.bit !== -1) { ok = false; why = `${g.id}.${f.name} has a bit`; }
    }
    const vals = g.fields.reduce((a, f) => a + (f.type === 'v3' ? 3 : f.type === 'q4' ? 4 : f.type[0] === 'a' ? 1 + f.max : f.type === 'b' ? 0 : 1), 0);
    if (g.elemSize !== g.words + vals + (g.map ? 1 : 0)) { ok = false; why = `${g.id} element size`; }
    if (g.words > 4) { ok = false; why = `${g.id} words`; }
  }
  check('Fields: own value slots, unique flag bits, an `n` field\'s two bits in one word, ≤ 4 flag words per element', ok, why);
}
{
  let ok = true, why = '';
  const known = /^(f|n|b|s|r|v3|q4|a\d+)$/;
  for (const g of GROUPS) {
    const names = new Set();
    for (const f of g.fields) { if (!known.test(f.type)) { ok = false; why = `${g.id}.${f.name}:${f.type}`; } if (names.has(f.name)) { ok = false; why = `${g.id}.${f.name} twice`; } names.add(f.name); }
    if (g.parent && !GROUPS.some((p) => p.id === g.parent)) { ok = false; why = `${g.id} parent`; }
    if (g.parent && GROUPS.findIndex((p) => p.id === g.parent) > GROUPS.indexOf(g)) { ok = false; why = `${g.id} before its parent`; }
  }
  for (const k in DERIVED) if (!GROUPS[0].fields.some((f) => f.name === k)) { ok = false; why = `derived ${k}`; }
  check('Schema: known types, unique names per group, parents listed before children, derived fields are root fields', ok, why);
}
check('Visual groups come last (an event republish carries them over as one block)', (() => {
  const i = L.groups.findIndex((g) => g.source === 'visual');
  return i > 0 && L.groups.slice(i).every((g) => g.source === 'visual' || L.groups[g.parentIndex].source === 'visual' || (g.parentIndex >= i));
})());
// whole buffer
check('Buffer: header, two slots, input block, command ring, event ring in this order, nothing overlaps',
  L.slotBase[0] === H.size && L.slotBase[1] === H.size + L.slotSize && L.input === H.size + 2 * L.slotSize
  && L.cmd === L.input + INPUT_FIELDS.length && L.ev === L.cmd + CMD.records * CMD.size && L.size === L.ev + EV.records * EV.size,
  `header ${H.size}, slots ${L.slotSize} × 2, input ${INPUT_FIELDS.length}, commands ${CMD.records} × ${CMD.size}, events ${EV.records} × ${EV.size}`);
check('Header indices are unique and inside the header', (() => {
  const v = Object.entries(H).filter(([k]) => k !== 'size').map(([, v]) => v);
  return new Set(v).size === v.length && v.every((x) => x >= 0 && x < H.size);
})());
{
  const f64 = createBuffer(L);
  check('createBuffer: schema version, layout size, no aircraft yet', f64.length === L.size && f64[H.schemaVersion] === SCHEMA_VERSION && f64[H.layoutSize] === L.size && f64[H.aircraftId] === -1);
  const shared = createBuffer(L, { shared: true });
  check('createBuffer({ shared }): a SharedArrayBuffer where the runtime has one', typeof SharedArrayBuffer !== 'function' || shared.buffer instanceof SharedArrayBuffer);
}
{
  const g = L.byId.warnings, f = g.fields.find((x) => x.name === 'pullUp');
  const a = bitAddress(g, f, 0);
  check('bitAddress: word inside the element, single-bit mask', a.word >= g.data && a.word < g.data + g.words && (a.mask & (a.mask - 1)) === 0 && a.mask !== 0);
}
// string / reference tables
{
  const t = new StringTable();
  const seeded = STRING_SEEDS.every((s, i) => t.id(s) === i);
  const announced = [];
  t.onIntern = (i, s) => announced.push([i, s]);
  const id = t.id('Golden Gate Köprüsü\'ne çarptı');
  check('StringTable: seeds keep fixed ids, new strings interned once and announced, null / undefined ids', seeded && t.id('Golden Gate Köprüsü\'ne çarptı') === id
    && announced.length === 1 && t.str(id) === 'Golden Gate Köprüsü\'ne çarptı' && t.id(null) === -1 && t.id(undefined) === -2 && t.str(-1) === null && t.str(-2) === undefined, `${STRING_SEEDS.length} seeds`);
  const remote = new StringTable();
  remote.set(id, 'x');
  check('StringTable.set: a remote reader learns an interned id', remote.str(id) === 'x');
  const r = new RefTable(), o = {};
  check('RefTable: same object → same id, null / undefined, clear()', r.id(o) === r.id(o) && r.ref(r.id(o)) === o && r.id(null) === -1 && r.ref(-2) === undefined && (r.clear(), r.list.length === 0));
}
// schema summary (the Rust struct is generated from the same list; printed for review)
const counts = L.groups.map((g) => `${g.id} ${g.fields.length}${g.array ? `×${g.array}` : g.map ? `×${g.map.length}` : ''}`).join(', ');
check('Schema summary', true, `v${SCHEMA_VERSION}: ${counts}`);

let failed = 0;
console.log('\n=== sim snapshot schema ' + '='.repeat(70));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
