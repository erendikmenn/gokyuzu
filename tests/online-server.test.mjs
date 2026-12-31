// The online rooms over real sockets: the page's client (src/online/client.js) against infra/online/server.mjs, on this machine only.
// Run: node tests/online-server.test.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { attachOnline, admitted, isLocal, localHost } from '../infra/online/server.mjs';
import { createClient } from '../src/online/client.js';
import { onlineHere } from '../src/online/where.js';

// ---- who is let in
for (const a of ['127.0.0.1', '::1', '::ffff:192.168.1.20', '10.1.2.3', '172.31.0.1', 'fe80::1%en0', '169.254.3.3']) assert.ok(isLocal(a), a);
for (const a of ['8.8.8.8', '172.32.0.1', '100.64.0.9', '::ffff:1.2.3.4', '2a00::1', 'fd7a:115c:a1e0::5', '', undefined, 'localhost']) assert.ok(!isLocal(a), String(a));
assert.ok(localHost('mini.local:5173') && localHost('localhost:1') && localHost('192.168.1.4:80') && !localHost('evil.example:5173') && !localHost('127.0.0.1.evil.example'));
const req = (o) => ({ socket: { remoteAddress: '192.168.1.9' }, headers: { host: '192.168.1.4:5173', ...o } });
assert.ok(admitted(req({ origin: 'http://192.168.1.4:5173' })) && !admitted(req({ origin: 'https://evil.example' })) && !admitted(req({ origin: 'null' })) && !admitted(req({ host: 'evil.example' })));
assert.ok(onlineHere('localhost') && onlineHere('192.168.1.4') && !onlineHere('irtifa.example') && !onlineHere('10.evil.example') && !onlineHere('100.64.0.9'));

const server = http.createServer((q, r) => { if (!online.handle(q, r)) r.writeHead(404).end(); });
const online = attachOnline(server), sockets = new Set();
server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
server.listen(0, '127.0.0.1'); await once(server, 'listening');
const base = `127.0.0.1:${server.address().port}`, url = `ws://${base}/online`;
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`never: ${what}`); };
const state = (x) => ({ slot: 0, epoch: 1, flags: 0, t: performance.now() / 1000, pos: { x, y: 9, z: 0 }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0, rotor: 0 });

assert.deepEqual(await (await fetch(`http://${base}/online`)).json(), { online: true });
const a = createClient({ url, WebSocket }), b = createClient({ url, WebSocket });
const w = await a.enter({ create: { map: 'sf', night: false, spawn: 'KSFO-28R' }, name: 'Ada', aircraft: 'f16', mode: 'unarmed' });
assert.equal((await fetch(`http://${base}/online/${w.room}`)).status, 200); assert.equal((await fetch(`http://${base}/online/${'x'.repeat(22)}`)).status, 404);
globalThis.sessionStorage?.clear();      // (Node has one too: these two are not one tab)
await b.enter({ room: w.room, name: 'Can', aircraft: 'f4', mode: 'armed' });
await until(() => a.players.length === 2, 'a sees b');
const got = []; b.on('states', (l) => got.push(...l));
assert.ok(a.send(state(12.5))); await until(() => got.length === 1, 'the place arrives'); assert.equal(got[0].pos.x, 12.5);

// ---- the line drops under a running flight: sending says no and never throws, and the place is there again by itself
const links = []; a.on('link', (l) => links.push(l));
const slot = a.slot; for (const s of sockets) s.destroy();
await until(() => links.includes('off'), 'the drop is noticed'); assert.equal(a.send(state(13)), false);
await until(() => a.link === 'on' && b.link === 'on', 'back'); assert.equal(a.slot, slot);
got.length = 0; a.send(state(14)); await until(() => got.length === 1, 'places go on');

await assert.rejects(createClient({ url, WebSocket }).enter({ room: 'x'.repeat(22), name: '', aircraft: 'f16', mode: 'ghost' }), { why: 'gone' });
const evil = new WebSocket(url, { origin: 'https://evil.example' }); const [err] = await once(evil, 'error'); assert.match(err.message, /403/);
b.leave(); await until(() => a.players.length === 1, 'b left');
a.leave(); assert.equal(a.link, 'over');
online.close(); server.close(); server.closeAllConnections?.();
console.log('online-server ok');
process.exit(0);
