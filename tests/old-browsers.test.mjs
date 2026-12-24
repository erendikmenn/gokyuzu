// The oldest browsers the build is made for (tools/build/bundle.mjs) lack a few functions; src/core/old-browsers.js brings them before anything else runs.
// In Chrome 89-92 there is no Object.hasOwn: the Dogfight window did not open. In 89-91 no .at(): no ships, no tanker.   Run: node tests/old-browsers.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const real = Object.hasOwn, KINDS = [Array, String, Object.getPrototypeOf(Int8Array)], ats = KINDS.map((k) => k.prototype.at); delete Object.hasOwn; for (const k of KINDS) delete k.prototype.at;
assert.equal([].at, undefined);
await import('../src/core/old-browsers.js');
assert.ok(Object.hasOwn({ a: undefined }, 'a') && !Object.hasOwn({}, 'toString') && !Object.hasOwn(Object.create({ a: 1 }), 'a') && Object.hasOwn(Object.create(null, { b: { value: 1 } }), 'b'));
assert.ok(!Object.keys(Object).length, 'and does not show in a loop');
for (const v of [[1, 2, 3], 'abc', new Float32Array([4, 5, 6])]) for (const i of [0, 2, 3, -1, -3, -4, 1.9, NaN, undefined]) assert.equal(v.at(i), ats[typeof v === 'string' ? 1 : Array.isArray(v) ? 0 : 2].call(v, i), `${v}.at(${i})`);
for (const k in [7]) assert.equal(k, '0');
const rules = await import('../src/duel/rules.js'); assert.ok(Object.keys(rules).length);
Object.hasOwn = real; KINDS.forEach((k, i) => { k.prototype.at = ats[i]; }); await import('../src/core/old-browsers.js?again'); assert.equal(Object.hasOwn, real, 'a browser that has it keeps its own'); KINDS.forEach((k, i) => assert.equal(k.prototype.at, ats[i]));
assert.match(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/gm, ''), /^import '\.\.\/core\/old-browsers\.js';/, 'the first import of the page');
assert.match(readFileSync(new URL('../src/sim/worker.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/gm, ''), /^import '\.\.\/core\/old-browsers\.js';/, 'and of the worker');
// A browser without :has() (Chrome before 105, Firefox before 121: the last ones for Windows 7 and 8) drops the whole rule it stands in, the other selectors of its list
// as well: the Dogfight's first card stayed over the fight. No rule may ask for :has() beside a selector without it.
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(new URL(`${e.name}/`, d)) : /\.(js|css|html)$/.test(e.name) ? [new URL(e.name, d)] : [])), root = new URL('../', import.meta.url), bad = []; let seen = 0;
for (const u of [...files(new URL('src/', root)), new URL('index.html', root), new URL('ada.html', root)]) for (const [, list] of readFileSync(u, 'utf8').matchAll(/(?:^|[{}*/`])([^{}`;]*:has\([^{}`;]*)\{/gm)) {
  let depth = 0, parts = ['']; for (const c of list) { depth += c === '(' ? 1 : c === ')' ? -1 : 0; if (c === ',' && !depth) parts.push(''); else parts[parts.length - 1] += c; }
  seen++; if (parts.length > 1 && parts.some((p) => !p.includes(':has('))) bad.push(`${u.pathname.split('/src/').at(-1)}: ${list.trim().slice(0, 120)}`);
}
assert.ok(seen >= 4, `${seen} rules with :has()`); assert.deepEqual(bad, []);
console.log('PASS what an old browser lacks is there before the page needs it');
