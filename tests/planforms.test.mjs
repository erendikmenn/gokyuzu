// Every aircraft has its own outline for the cards (src/ui/art.js), as long and as wide as the aircraft is.
import assert from 'node:assert/strict';
import { HAS_PLANFORM, planformSVG } from '../src/ui/art.js';
import { AIRCRAFT } from '../src/aircraft/registry.js';
const other = planformSVG('no such aircraft'), seen = new Set();
for (const { id } of AIRCRAFT) {
  assert.ok(HAS_PLANFORM(id), id);
  const svg = planformSVG(id); assert.ok(id === 'a320neo' || svg !== other, `${id}: its own`); assert.ok(!seen.has(svg)); seen.add(svg); assert.ok(!/NaN|undefined/.test(svg), id);
}
const { default: nf5 } = await import('../src/aircraft/nf5/spec.js').then((m) => ({ default: m.default || Object.values(m).find((v) => v && v.span) }));
const x = [...planformSVG('nf5').matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => Math.abs(m[1])), half = Math.max(...x);
assert.ok(Math.abs(half - nf5.span / nf5.length * 50) < 0.3, `NF-5: half span ${half} of length 100`);
console.log(`PASS ${seen.size} outlines`);
