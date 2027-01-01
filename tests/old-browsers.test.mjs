// The oldest browsers the build is made for (tools/build/bundle.mjs) lack a few functions; src/core/old-browsers.js brings them before anything else runs.
// In Chrome 89-92 there is no Object.hasOwn: the Dogfight window did not open. In 89-91 no .at(): no ships, no tanker.   Run: node tests/old-browsers.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const real = Object.hasOwn, KINDS = [Array, String, Object.getPrototypeOf(Int8Array)], ats = KINDS.map((k) => k.prototype.at); delete Object.hasOwn; for (const k of KINDS) delete k.prototype.at; const wait = AbortSignal.timeout; delete AbortSignal.timeout;
assert.equal([].at, undefined);
await import('../src/core/old-browsers.js');
assert.ok(Object.hasOwn({ a: undefined }, 'a') && !Object.hasOwn({}, 'toString') && !Object.hasOwn(Object.create({ a: 1 }), 'a') && Object.hasOwn(Object.create(null, { b: { value: 1 } }), 'b'));
assert.ok(!Object.keys(Object).length, 'and does not show in a loop');
for (const v of [[1, 2, 3], 'abc', new Float32Array([4, 5, 6])]) for (const i of [0, 2, 3, -1, -3, -4, 1.9, NaN, undefined]) assert.equal(v.at(i), ats[typeof v === 'string' ? 1 : Array.isArray(v) ? 0 : 2].call(v, i), `${v}.at(${i})`);
{ const s = AbortSignal.timeout(20); assert.equal(s.aborted, false); await new Promise((r) => setTimeout(r, 60)); assert.equal(s.aborted, true, 'a server that says nothing is given up'); }
for (const k in [7]) assert.equal(k, '0');
const rules = await import('../src/duel/rules.js'); assert.ok(Object.keys(rules).length);
Object.hasOwn = real; AbortSignal.timeout = wait; KINDS.forEach((k, i) => { k.prototype.at = ats[i]; }); await import('../src/core/old-browsers.js?again'); assert.equal(Object.hasOwn, real, 'a browser that has it keeps its own'); assert.equal(AbortSignal.timeout, wait); KINDS.forEach((k, i) => assert.equal(k.prototype.at, ats[i]));
assert.match(readFileSync(new URL('../src/app/start.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/gm, ''), /^import '\.\.\/core\/old-browsers\.js';/, 'the first import of the page');
assert.match(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/gm, ''), /^import '\.\.\/core\/old-browsers\.js';/, 'and of the game');
assert.match(readFileSync(new URL('../src/sim/worker.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/gm, ''), /^import '\.\.\/core\/old-browsers\.js';/, 'and of the worker');
console.log('PASS what an old browser lacks is there before the page needs it');
