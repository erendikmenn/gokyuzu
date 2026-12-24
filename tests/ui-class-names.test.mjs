// Two interface parts must not share a class: one's look would cover the other (the combat box once took the camera bar's
// name and put its frosted glass over the whole screen). Every root class `gk?` is styled by one file only.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('../src/', import.meta.url).pathname, files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } })(root);
const by = new Map();
for (const p of files) for (const m of readFileSync(p, 'utf8').matchAll(/^\s*\.(gk[a-z])\s*\{/gm)) { if (!by.has(m[1])) by.set(m[1], new Set()); by.get(m[1]).add(p.slice(root.length)); }
let bad = 0;
for (const [c, s] of by) if (s.size > 1) { bad++; console.log(`FAIL  .${c} is styled in ${[...s].join(' and ')}`); }
if (by.size < 5) { bad++; console.log('FAIL  the root classes were not found'); }
console.log(bad ? `${bad} FAILED` : `${by.size} root classes, each in one file: all passed`);
process.exit(bad ? 1 : 0);
