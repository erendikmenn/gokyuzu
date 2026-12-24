// What pulses over the flight moves by opacity and transform alone. Any other property (a border, a shadow) makes the browser paint the
// whole layer again for every frame: on a Galaxy A54 the "use the stick" glow alone took the first flight from 60 to 15 fps.
import assert from 'node:assert/strict'; import { readdirSync, readFileSync, statSync } from 'node:fs'; import { join } from 'node:path';
const root = new URL('../src/', import.meta.url).pathname, files = []; const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.js')) files.push(p); } };
walk(root); const NOT_IN_FLIGHT = /\/ui\/(menu|loading|baymap)\.js$/; const text = new Map(files.filter((f) => !NOT_IN_FLIGHT.test(f)).map((f) => [f, readFileSync(f, 'utf8')]));
const body = (s, i) => { let n = 0; for (let j = s.indexOf('{', i); j < s.length; j++) { if (s[j] === '{') n++; else if (s[j] === '}' && !--n) return s.slice(s.indexOf('{', i) + 1, j); } return ''; };
const frames = new Map(); for (const s of text.values()) for (const m of s.matchAll(/@keyframes ([\w-]+)/g)) frames.set(m[1], body(s, m.index));
let seen = 0; const bad = [];
for (const [f, s] of text) for (const m of s.matchAll(/animation:\s*([^;}]*\binfinite\b[^;}]*)/g)) for (const name of m[1].split(/[\s,]+/)) {   // (the name may stand anywhere)
  const k = frames.get(name); if (!k) continue; seen++;
  for (const p of k.matchAll(/([a-z-]+)\s*:/g)) if (!['opacity', 'transform'].includes(p[1])) bad.push(`${f.slice(root.length)}: ${name} moves ${p[1]}`);
}
assert.ok(seen >= 6, `only ${seen} pulsing rules found`); assert.deepEqual(bad, []); console.log(`PASS ui-glow: ${seen} pulsing rules, opacity and transform only`);
