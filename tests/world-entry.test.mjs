// Reload the registry as a browser entry would, including the former
// loopback URL. A query string must never opt a normal build into World.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

let remembered = null, loads = 0;
globalThis.localStorage = { getItem(key) { assert.equal(key, 'gokyuzu.map'); return remembered; } };
globalThis.fetch = () => assert.fail('map choice must not fetch data');
const hooks = registerHooks({ resolve(name, context, next) {
  const result = next(name, context);
  if (result.url.includes('/src/maps/world/')) assert.fail('eager World import ' + name);
  return result;
} });
async function entry(hostname, pathname, search) {
  globalThis.window = globalThis;
  globalThis.location = { hostname, pathname, search, replace: url => assert.fail('redirect to ' + url) };
  const registry = await import('../src/maps/index.js?visit=' + ++loads);
  assert.equal(location.pathname, pathname);
  assert.equal(location.search, search);
  return registry;
}
const hosts = ['127.0.0.1', 'localhost', '[::1]', 'example.com', 'localhost.example.com', '127.0.0.1.example.com', ''];
const params = search => new URLSearchParams(search);
const former = '?map=world&experimental=1&telemetry=0';
for (const hostname of hosts) for (const pathname of ['/', '/index.html']) {
  for (const search of [former, '', '?map=world', '?experimental=1', '?map=world&experimental=true',
    '?map=ist&experimental=1', '?map=tr&experimental=1', '?map=sf&experimental=1', '?from=LTFM&to=KJFK']) {
    const { MAPS, activeMap, isMapId, pickMap } = await entry(hostname, pathname, search);
    assert.deepEqual(Object.keys(MAPS), ['sf', 'ist', 'tr']);
    assert.equal(activeMap().id, 'sf');
    assert.equal(isMapId('world'), false);
    const query = params(search);
    assert.equal(pickMap(query), ['ist', 'tr'].includes(query.get('map')) ? query.get('map') : 'sf');
  }
}
const normal = await entry('localhost', '/', former);
remembered = 'tr';
assert.equal(normal.pickMap(params(former)), 'tr');
assert.equal(normal.pickMap(params('map=world&mission=ist-bogaz')), 'ist');
assert.equal(normal.pickMap(params(''), { aircraft: 'f16', map: 'world' }), 'sf');
remembered = 'world';
assert.equal(normal.storedMap(), 'sf');
assert.equal(normal.pickMap(params('aircraft=f16&spawn=WORLD-KJFK-13R')), 'sf');
console.log('PASS  no redirect, data or World registration on normal pages, including saved choices and old URLs');

for (const flag of [false, 'true', 1, true]) {
  globalThis.irtifaStageGame = flag;
  const { MAPS, isMapId, pickMap } = await entry('localhost', '/index.html', former);
  const staged = flag === true;
  assert.deepEqual(Object.keys(MAPS), staged ? ['sf', 'ist', 'tr', 'world'] : ['sf', 'ist', 'tr']);
  assert.equal(isMapId('world'), staged);
  remembered = null;
  assert.equal(pickMap(params('')), 'sf');
  for (const query of [former, 'map=world', 'from=LTFM&to=KJFK', 'aircraft=f16&spawn=WORLD-KJFK-13R'])
    assert.equal(pickMap(params(query)), staged ? 'world' : 'sf');
  for (const id of ['sf', 'ist', 'tr']) assert.equal(pickMap(params('map=' + id + '&from=LTFM')), id);
  assert.equal(pickMap(params(''), { aircraft: 'a350', map: 'world' }), staged ? 'world' : 'sf');
}
hooks.deregister();
console.log('PASS  explicit staging flag, lazy World map, from links, spawns and unchanged map priority');
