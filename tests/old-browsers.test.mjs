// The oldest browsers the build is made for (tools/build/bundle.mjs) lack a few functions; src/core/old-browsers.js brings them before anything else runs.
// In Chrome 89-92 there is no Object.hasOwn: the Dogfight window did not open.   Run: node tests/old-browsers.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const real = Object.hasOwn; delete Object.hasOwn;
await import('../src/core/old-browsers.js');
assert.ok(Object.hasOwn({ a: undefined }, 'a') && !Object.hasOwn({}, 'toString') && !Object.hasOwn(Object.create({ a: 1 }), 'a') && Object.hasOwn(Object.create(null, { b: { value: 1 } }), 'b'));
assert.ok(!Object.keys(Object).length, 'and does not show in a loop');
const rules = await import('../src/duel/rules.js'); assert.ok(Object.keys(rules).length);
Object.hasOwn = real; await import('../src/core/old-browsers.js?again'); assert.equal(Object.hasOwn, real, 'a browser that has it keeps its own');
assert.match(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/gm, ''), /^import '\.\.\/core\/old-browsers\.js';/, 'the first import of the page');
console.log('PASS what an old browser lacks is there before the page needs it');
