// Patterns every browser can read. A pattern a browser cannot read is a syntax error of the whole file, before a line of it runs, and the build
// does not translate patterns: with one lookbehind in a file of the first screen an old Safari shows an empty page and reports nothing (page logs up
// to Dec 2026: 40 pages of Safari before 16.4, none of them started the game). Not tried on such a device: this only keeps the known obstacle out.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { keyGroups } from '../src/ui/util.js';

const root = new URL('../', import.meta.url);
const files = readdirSync(new URL('src', root), { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => 'src/' + f).concat('index.html', 'ada.html');
assert.ok(files.length > 200, files.length + ' files');
const bad = [];
for (const f of files) {
  const text = readFileSync(new URL(f, root), 'utf8');
  for (const m of text.matchAll(/\(\?<[=!]/g)) bad.push(`${f}:${text.slice(0, m.index).split('\n').length} lookbehind`);   // Safari 16.4
  for (const m of text.matchAll(/new RegExp\([^\n]*,\s*'[a-z]*v[a-z]*'\)/g)) bad.push(`${f}:${text.slice(0, m.index).split('\n').length} flag v`);   // Chrome 112, Safari 17, Firefox 116
}
assert.deepEqual(bad, []);

// the key texts of the help and pause screens, split without a lookbehind
const keys = [
  ['W / S  ·  ↑ / ↓', [['W', 'S'], ['↑', '↓']]], ['A, B', [['A'], ['B']]], ['A , B', [['A'], ['B']]], ['A,B', [['A,B']]],
  ['C  ·  , / .', [['C'], [',', '.']]], [', / .', [[',', '.']]], ['F1/F2 veya H', [['F1', 'F2'], ['H']]], ['1 … 9  ·  0', [['1 … 9'], ['0']]], ['', []], [undefined, []],
];
for (const [text, want] of keys) assert.deepEqual(keyGroups(text), want, String(text));
console.log(`PASS patterns every browser can read: ${files.length} files, ${keys.length} key texts`);
