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

// A World flight uses the existing gate and envelope, even on a page with
// performance reporting turned off. No real browser or storage is involved.
const { createLegMetrics } = await import('../src/core/leg-metrics.js');
const { createPerfProbe } = await import('../src/core/perf-telemetry.js');
let page = 0;
async function worldPage({ host = 'example.invalid', protocol = 'https:', search = '?telemetry=1', dnt, gpc, windowDnt } = {}) {
  Object.assign(location, { hostname: host, search, protocol });
  Object.assign(navigator, { doNotTrack: dnt, globalPrivacyControl: gpc });
  window.doNotTrack = windowDnt;
  const position = { x: 2000000, y: 10500, z: -205000, lat: 42, lon: -42 };
  const view = { position, on() {} };
  const state = { view, world: { runways: { airports: [{ icao: 'LTFM' }, { icao: 'KJFK' }] } },
    spawn: { airport: 'LTFM', id: 'private' }, choice: { destination: 'KJFK', spawnId: 'private' },
    def: { id: 'b737' }, navRoute: {}, simHost: {} };
  const start = sent.length;
  const listener = handlers.pagehide.length;
  const sender = await import('../src/core/telemetry.js?world=' + (++page));
  for (const flush of handlers.pagehide.slice(listener)) flush();
  const enabled = sender.telemetryEnabled();
  const probe = createPerfProbe({ enabled: enabled && new URLSearchParams(search).get('perftel') !== '0',
    renderer: { getContext() { assert.fail('disabled probe must not read the renderer'); } } });
  assert.equal(probe.enabled, false);
  const recorder = createLegMetrics({ state, map: { id: 'world' }, send: sender.trackEvent });
  recorder.start();
  recorder.saved();
  recorder.pagehide(false);
  return sent.slice(start);
}
for (const options of [{ dnt: '1' }, { windowDnt: '1' }, { gpc: true }, { protocol: 'file:' },
  { host: 'localhost', search: '' }, { host: '127.0.0.1', search: '' }, { host: '[::1]', search: '' },
  { search: '?telemetry=0' }, { host: 'localhost', gpc: true }]) {
  assert.equal((await worldPage(options)).length, 0);
}
const keys = ['t', 's', 'n', 'm', 'v', 'lv', 'st', 'leg', 'mp', 'ac', 'rate', 'real', 'sim', 'km', 'src', 'dst', 'outcome'];
for (const host of ['example.invalid', 'localhost']) {
  const records = await worldPage({ host, search: '?telemetry=1&perftel=0' });
  assert.deepEqual(records.map(r => r.q.get('st')), ['start', 'save', 'end']);
  for (const { q } of records) {
    assert.equal(q.get('mp'), 'world');
    assert.equal(q.get('s'), records[0].q.get('s'));
    assert.match(q.get('s'), /^[a-z0-9]{12}$/);
    assert.ok([...q.keys()].every(k => keys.includes(k)));
    assert.ok(!q.toString().includes('private'));
  }
}
console.log('PASS World beacon privacy, file, loopback, DNT, GPC, telemetry=0 and disabled probe');
