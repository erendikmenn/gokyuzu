// Code that is loaded later (src/core/load-code.js): a chunk lost on the way is asked for again, at another address where the browser
// remembers the failure, and every late import of the game goes through it.
//   node tests/load-code.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCode } from '../src/core/load-code.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail === '' ? '' : `  (${detail})`}`); };
const CHROME = (url) => `Failed to fetch dynamically imported module: ${url}`;
const FIREFOX = (url) => `error loading dynamically imported module: ${url}`;
const SAFARI = () => 'Importing a module script failed.';
let files = 0;
const waits = [1, 1, 1, 1];

/** A browser whose requests fail `lost` times; `keeps` = it remembers a failed address (all of them until 2026). */
function browser({ message, lost, keeps }) {
  const asked = [], bad = new Set(), url = `https://example.org/js/landing-AB12CD${++files}.js`;
  const get = async (at) => {
    asked.push(at.slice(url.length));
    if (keeps && bad.has(at)) throw new TypeError(message(at));
    if (lost-- > 0) { bad.add(at); throw new TypeError(message(at)); }
    return { here: at };
  };
  return { asked, load: () => get(url), again: get };
}

for (const [name, text, keeps] of [['Chrome', CHROME, true], ['Firefox', FIREFOX, true], ['Safari', SAFARI, false], ['a browser that forgets', CHROME, false]]) {
  for (const lost of [0, 1, 3, 4]) {
    const b = browser({ message: text, lost, keeps });
    const m = await loadCode(b.load, { again: b.again, waits }).catch((e) => e);
    check(`${name}: ${lost} lost request(s), then the module`, m && m.here && b.asked.length === lost + 1, `${b.asked.length} asked`);
  }
  const b = browser({ message: text, lost: 99, keeps });
  const e = await loadCode(b.load, { again: b.again, waits }).catch((x) => x);
  check(`${name}: a dead connection ends in the browser's own error`, e instanceof TypeError && b.asked.length === 5, `${b.asked.length} asked`);
  if (keeps) check(`${name}: no address is asked for twice`, new Set(b.asked).size === b.asked.length && b.asked.slice(1).every((u) => /^\?again=\d+$/.test(u)), b.asked.join(' '));
}

{ // two callers of one chunk, and one that comes back after a long gap: new addresses each time, one module in the end
  const b = browser({ message: CHROME, lost: 8, keeps: true });
  const first = await loadCode(b.load, { again: b.again, waits }).catch(() => 'gone');
  const second = await loadCode(b.load, { again: b.again, waits });
  const n = b.asked.length, third = await loadCode(b.load, { again: b.again, waits });
  const real = b.asked.filter(Boolean);
  check('after a gap longer than the waits the next caller asks at new addresses', first === 'gone' && !!second.here && new Set(real).size === real.length, real.join(' '));
  check('… and whoever asks later gets the very same module at once', third === second && b.asked.length === n + 1);
}

// not a lost request: never again (a module that throws would run its first half twice)
for (const [name, err] of [['a bug in the code', new TypeError("Cannot read properties of undefined (reading 'fetch')")], ['a syntax error', new SyntaxError('Unexpected token')],
  ['a missing name', new TypeError('x is not a function')], ['no error at all', null], ['an error of its own', new Error('Failed to fetch')]]) {
  let n = 0;
  const e = await loadCode(() => { n++; return Promise.reject(err); }, { again: () => { n++; }, waits }).then(() => 'loaded', (x) => x);
  check(`${name} is passed on at once`, e === err && n === 1, `${n} asked`);
}
{ // the waits grow, and add up to less than the player's patience at a start
  const src = fs.readFileSync(path.join(ROOT, 'src/core/load-code.js'), 'utf8');
  const w = JSON.parse(/const WAITS = (\[[^\]]+\])/.exec(src)[1]);
  check('the waits grow and end within 20 s', w.every((x, i) => !i || x > w[i - 1]) && w.reduce((a, b) => a + b, 0) <= 20000, w.join(' '));
}

// ---- every late import of the page
const all = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.js')) all.push(p); } })(path.join(ROOT, 'src'));
const OTHER = {
  'src/core/load-code.js': 'the helper itself',
  'src/core/node-entry.js': 'the experimental node renderer, not published',
  'src/sim/worker.js': 'a worker: one bundle without late files (tools/build/bundle.mjs)',
  'src/world-sf/mapexp_g3.js': 'an experiment of the development pages',
  "src/world-sf/index.js import('./mapexp_g3.js')": 'the same experiment',
  'src/world-sf/city.js': 'core/assets.js, always loaded in the game', 'src/world-sf/city_trees.js': 'core/assets.js, always loaded in the game',
};
const bare = [], unused = new Set(Object.keys(OTHER));
let wrapped = 0;
for (const f of all) {
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  const excuse = (rest) => Object.keys(OTHER).find((k) => k === rel || (k.startsWith(`${rel} `) && rest.startsWith(k.slice(rel.length + 1))));
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
    for (const m of line.matchAll(/\bimport\(/g)) {
      if (/loadCode\(\(\) => $/.test(line.slice(0, m.index))) wrapped++;
      else if (excuse(line.slice(m.index))) unused.delete(excuse(line.slice(m.index)));
      else bare.push(`${rel}: ${line.trim().slice(0, 90)}`);
    }
  }
}
check('every late import of the game goes through loadCode', !bare.length && wrapped > 30, bare.length ? bare.join(' | ') : `${wrapped} of them`);
check('the exceptions still exist', !unused.size, [...unused].join(' '));

console.log(`\n${passed}/${passed + failed} checks passed`);
process.exit(failed ? 1 : 0);
