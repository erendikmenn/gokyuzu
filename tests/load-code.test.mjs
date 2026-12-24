// Code that is loaded later (src/core/load-code.js): a chunk lost on the way is asked for again, also at another address because
// older browsers remember the failure, runs once however many places want it, and every late import of the game goes through it.
//   node tests/load-code.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './small-world.mjs';   // (its clock: the waits take no time)
import { loadCode } from '../src/core/load-code.js';
import { onCall } from '../src/refuel/refusals.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail === '' ? '' : `  (${detail})`}`); };
const CHROME = (url) => `Failed to fetch dynamically imported module: ${url}`;
const FIREFOX = (url) => `error loading dynamically imported module: ${url}`;
const SAFARI = () => 'Importing a module script failed.';
let files = 0;

/**
 * A browser with its map of modules, whose first `lost` requests fail, or all of them until `back()`; `keeps` = it remembers a failed address
 * (Chrome up to 155, Firefox up to 154). `slow`: ms until a request has its answer or its error. `asked` has the requests that reached the
 * network, `made()` the number of modules that ran.
 */
function browser({ message, lost = 0, keeps, slow = 0 }) {
  const asked = [], map = new Map(), url = `https://example.org/js/landing-AB12CD${++files}.js`;
  let made = 0, down = lost;
  const get = (at) => {
    if (map.has(at)) return map.get(at);
    asked.push(at.slice(url.length));
    const fails = down-- > 0;
    const p = new Promise((r) => { setTimeout(r, slow); }).then(() => {
      if (!fails) return { here: at, copy: ++made };
      if (!keeps) map.delete(at);
      throw new TypeError(message(at));
    });
    map.set(at, p);
    return p;
  };
  return { asked, ask: () => loadCode(() => get(url), { again: get }), made: () => made, back: () => { down = 0; } };
}
const KINDS = [['Chrome 155', CHROME, true], ['Firefox 154', FIREFOX, true], ['Safari', SAFARI, false], ['Chrome 156', CHROME, false], ['Firefox 155', FIREFOX, false]];

for (const [name, text, keeps] of KINDS) {
  for (const lost of [0, 1, 3, 4]) {
    const b = browser({ message: text, lost, keeps });
    const m = await b.ask().catch((e) => e);
    check(`${name}: ${lost} lost request(s), then the module`, m && m.here && b.asked.length === lost + 1 && b.made() === 1, `${b.asked.length} asked`);
  }
  // no answer at all: five rounds, in each but the first also the other address where the error names one
  const b = browser({ message: text, lost: 99, keeps });
  const e = await b.ask().catch((x) => x);
  const want = keeps ? 5 : text === SAFARI ? 5 : 9;
  check(`${name}: a dead connection ends in the browser's own error`, e instanceof TypeError && b.asked.length === want, `${b.asked.length} asked`);
  if (keeps) check(`${name}: no address is asked for twice`, new Set(b.asked).size === b.asked.length && b.asked.slice(1).every((u) => /^\?again=\d+$/.test(u)), b.asked.join(' '));
}

// several places that want the same chunk while the connection is gone for a time: one module, in every browser (two copies would each have
// their own state), however long a lost request takes to fail
for (const [name, text, keeps] of KINDS) {
  const bad = [];
  let n = 0, longest = 0;
  for (const slow of [0, 20, 300, 1200, 4000]) for (const gone of [100, 700, 1700, 3000, 5900, 9000]) {
    const b = browser({ message: text, lost: 99, keeps, slow }), t0 = performance.now(), took = () => { longest = Math.max(longest, performance.now() - t0 - gone - slow); };
    setTimeout(b.back, gone);
    const later = (at) => new Promise((r) => { setTimeout(r, at); }).then(b.ask);
    const all = await Promise.all([b.ask(), b.ask(), later(gone / 2), later(gone + 1), later(gone + 1000)].map((p) => p.then((m) => { took(); return m; })));
    all.push(await b.ask());
    n++;
    if (b.made() !== 1 || new Set(all).size !== 1) bad.push(`gap ${gone} ms, answers after ${slow} ms: ${b.made()} modules`);
  }
  check(`${name}: whoever asks in a gap or later gets one and the same module`, !bad.length, bad.join('; ') || `${n} gaps, at most ${(longest / 1000).toFixed(1)} s after it`);
}
for (const [name, text, keeps] of KINDS) { // a gap longer than all the waits: the first caller gives up, the next one still gets it
  const b = browser({ message: text, lost: 99, keeps }), ask = b.ask;
  const first = await ask().catch(() => 'gone');
  b.back();
  const second = await ask(), third = await ask();
  check(`${name}: after a long gap the next caller gets it, and the one after the same`, first === 'gone' && !!second.here && third === second && b.made() === 1);
}

// the tanker's key (F2): the refuelling's code did not come while the connection was gone, the player is told so, and the second press brings it
for (const [name, text, keeps] of KINDS) {
  const b = browser({ message: text, lost: 99, keeps }), told = []; let toggled = 0;
  const key = onCall({ load: () => b.ask().then(() => ({ answer() { toggled++; } })), say: (t) => told.push(t), failed: () => {} });
  await key.call(); const first = told.join(' | '), none = toggled; b.back();
  const t = performance.now(); await key.call();
  check(`${name}: the tanker comes on the second press after a gap`, first === 'İkmal hazırlanıyor… | İkmal yüklenemedi' && !none && toggled === 1 && b.made() === 1, `${((performance.now() - t) / 1000).toFixed(1)} s after it`);
}

// not a lost request: never again (a module that throws would run its first half twice)
for (const [name, err] of [['a bug in the code', new TypeError("Cannot read properties of undefined (reading 'fetch')")], ['a syntax error', new SyntaxError('Unexpected token')],
  ['a missing name', new TypeError('x is not a function')], ['no error at all', null], ['an error of its own', new Error('Failed to fetch')]]) {
  let n = 0;
  const e = await loadCode(() => { n++; return Promise.reject(err); }, { again: () => { n++; } }).then(() => 'loaded', (x) => x);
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
