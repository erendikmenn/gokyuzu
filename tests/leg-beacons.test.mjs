// Exercise the real anonymous beacon envelope with a synthetic page and an in-memory transport.
import assert from 'node:assert/strict';

const sent = [], handlers = {};
globalThis.fetch = async (url, options) => {
  sent.push({ url, options, q: new URLSearchParams(url.split('?')[1]) });
};
globalThis.location = { hostname: 'example.invalid', search: '', protocol: 'https:' };
globalThis.document = { hidden: false };
globalThis.window = globalThis;
globalThis.localStorage = globalThis.sessionStorage = { length: 0, getItem: () => null, removeItem() {} };
globalThis.addEventListener = (name, fn) => (handlers[name] ||= []).push(fn);
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: '' }, configurable: true });
const { trackEvent, setTelemetryMap } = await import('../src/core/telemetry.js');
for (const flush of handlers.pagehide) flush(); // flush the pre-version queue without any page timers
setTelemetryMap('ist');
const data = { lv: 1, leg: 1, ac: 'f16', mp: 'sf', s: 'invalid', n: -1, t: 'invalid', v: 'invalid', m: -1 };
trackEvent('leg', { ...data, st: 'start' });
for (let i = 1; i <= 90; i++) trackEvent('leg', { ...data, st: 'tick', real: i * 60 });
for (let i = 0; i < 500; i++) trackEvent('leg', { ...data, st: 'rate', rate: i % 2 ? 1 : 4 });
trackEvent('leg', { ...data, st: 'end', real: 5400, outcome: 'landed' });
const count = st => sent.filter(({ q }) => q.get('st') === st).length;
assert.equal(count('start'), 1);
assert.equal(count('tick'), 90);
assert.ok(count('rate') > 0 && count('rate') < 500);
assert.equal(sent.at(-1).q.get('outcome'), 'landed');
for (const [i, { url, options, q }] of sent.entries()) {
  assert.equal(new URL(url, 'https://example.invalid/src/maps/world/').pathname, '/_e');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.keepalive, true);
  assert.equal(q.get('t'), 'leg');
  assert.equal(q.get('mp'), 'sf');
  assert.equal(q.get('n'), String(i));
  assert.notEqual(q.get('s'), 'invalid');
  assert.equal(q.get('s'), sent[0].q.get('s'));
  assert.notEqual(q.get('v'), 'invalid');
  assert.notEqual(q.get('m'), '-1');
}
for (let i = 0; i < 50; i++) trackEvent('land');
assert.equal(sent.filter(({ q }) => q.get('t') === 'land').length, 40);
console.log('PASS long flight, bounded transitions, terminal summary, reserved envelope, existing caps');
