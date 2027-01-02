// The game's own step (src/app/main.js simulate) with a room and without one, everything around it stood in for: a name that nobody declares
// would stop every picture of an online flight, and no other test runs that file.   Run: node tests/online-step.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), from = src.indexOf('\nfunction simulate(') + 1, text = src.slice(from, src.indexOf('\n}\n', from) + 2);
assert.ok(from > 0 && text.includes('state.online?.show('));
// the names the module has at its top
const top = new Set([...src.matchAll(/^(?:async )?(?:function|const|let|class) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]));
for (const m of src.matchAll(/^import (?:\* as (\w+)|(\w+)|\{([^}]*)\})/gm)) for (const n of (m[1] || m[2] || m[3]).split(',')) top.add(n.trim().split(' as ').at(-1));
for (const m of src.matchAll(/^(?:let|const) ([^;]*);/gm)) for (const n of m[1].matchAll(/(?:^|, )(\w+) =/g)) top.add(n[1]);
const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 1 : k === Symbol.iterator ? function* () {} : any), apply: () => any, construct: () => any, set: () => true });
for (const mode of [null, 'flight', 'parked']) {
  let shown = null, flown = 0; const own = { paused: true, upgrade: null, crashTimer: 0, online: mode ? { down: () => false, fly() { flown++; }, show: (...a) => { shown = a; } } : undefined };
  const names = { state: new Proxy(own, { get: (o, k) => (k in o ? o[k] : any), set: () => true }), pacer: { stats: { mode } } };
  const scope = new Proxy(names, { has: (_, k) => typeof k === 'string' && (k in names || top.has(k)), get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : any), set: () => true });
  new Function('scope', `with (scope) { return (${text}); }`)(scope)(0.016, 1);
  if (mode) { assert.equal(flown, 1); assert.equal(shown[2], mode !== 'flight'); }
}
console.log('online-step ok');
