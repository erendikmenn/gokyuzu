// Cross-origin, protocol, and path boundaries before room allocation.
import assert from 'node:assert/strict';
import { grant } from '../infra/multiplayer/transport.js';
import { roomCode, subprotocol } from '../src/online/protocol.js';
const code = roomCode();
const sub = subprotocol(code);
const self = 'http://127.0.0.1:45661';
const allowed = 'https://example.com';
const check = (origin = allowed, path = '/mp/v1', header = sub, verb = 'GET') => grant(path, verb, origin, self, header, allowed);
assert.equal(check(), code);
assert.equal(grant('/mp/v1', 'GET', self, self, sub, 'self'), code);
for (const v of ['', 'null', 'https://example.com.example.com', 'https://example.com:89', 'http://example.com', self, null]) assert.equal(check(v), '');
for (const p of ['/mp/v1?x=1', '/mp/v1/', '/api', '/', '/_e']) assert.equal(check(allowed, p), '');
for (const h of [null, 'no', sub + ', ' + sub, sub.toLowerCase().replace('gk', 'un')]) assert.equal(check(allowed, '/mp/v1', h), '');
assert.equal(check(allowed, '/mp/v1', sub, 'POST'), '');
console.log('PASS online exact-origin and subprotocol gate');
