// node tests/world-preview.test.mjs
import assert from 'node:assert/strict';
import { activeMap, isMapId, pickMap, worldPreview } from '../src/maps/index.js';

const yes = '?map=world&experimental=1&telemetry=0';
for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
  assert.ok(worldPreview({ hostname, search: yes }));
  for (const search of ['', '?map=world', '?experimental=1', '?map=world&experimental=true',
    '?map=ist&experimental=1', '?map=tr&experimental=1', '?map=sf&experimental=1'])
    assert.ok(!worldPreview({ hostname, search }));
}
for (const hostname of ['example.com', 'localhost.example.com', '127.0.0.1.example.com', ''])
  assert.ok(!worldPreview({ hostname, search: yes }));
assert.equal(activeMap().id, 'sf');
assert.ok(!isMapId('world'));
globalThis.localStorage = { getItem: () => null };
assert.equal(pickMap(new URLSearchParams('map=world')), 'sf');
globalThis.localStorage.getItem = () => 'tr';
assert.equal(pickMap(new URLSearchParams('map=world')), 'tr');
assert.equal(pickMap(new URLSearchParams('map=world&mission=ist-bogaz')), 'ist');
assert.equal(pickMap(new URLSearchParams(''), { aircraft: 'f16', map: 'world' }), 'sf');
console.log('PASS  two explicit switches on loopback only, WORLD absent from normal map choices');
