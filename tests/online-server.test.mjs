// The online rooms over real sockets: the page's client (src/online/client.js) against infra/online/server.mjs, on this machine only.
// Run: node tests/online-server.test.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { attachOnline, admitted, homeAddress, byHome, fromHome, isLocal, localHost } from '../infra/online/server.mjs';
import { createClient } from '../src/online/client.js';
import { onlineHere } from '../src/online/where.js';

// ---- who is let in
for (const a of ['127.0.0.1', '::1', '::ffff:192.168.1.20', '10.1.2.3', '172.31.0.1', 'fe80::1%en0', '169.254.3.3']) assert.ok(isLocal(a), a);
for (const a of ['8.8.8.8', '172.32.0.1', '100.64.0.9', '::ffff:1.2.3.4', '2a00::1', 'fd7a:115c:a1e0::5', '', undefined, 'localhost']) assert.ok(!isLocal(a), String(a));
assert.ok(localHost('mini.local:5173') && localHost('localhost:1') && localHost('192.168.1.4:80') && !localHost('evil.example:5173') && !localHost('127.0.0.1.evil.example'));
const cards = { en0: [{ address: '192.168.1.4', cidr: '192.168.1.4/24' }, { address: 'fe80::4', cidr: 'fe80::4/64' }], utun4: [{ address: '10.8.0.2', cidr: '10.8.0.2/24' }], 'Tailscale': [{ address: 'fd80::7' }], lo0: [{ address: '127.0.0.1', cidr: '127.0.0.1/8' }] };
assert.ok(byHome('::ffff:192.168.1.4', cards) && byHome('127.0.0.1', cards) && !byHome('10.8.0.2', cards) && !byHome('fd80::7', cards) && !byHome(undefined, cards), 'a private network over the internet is not the home');
assert.equal(homeAddress({ lo0: [{ address: '127.0.0.1', internal: true }], utun4: [{ address: '10.8.0.2' }], en0: [{ address: 'fe80::1' }, { address: '169.254.3.4' }, { address: '192.168.1.20' }] }), '192.168.1.20');      // (what the invitation of a page at localhost names)
assert.ok(['::ffff:192.168.1.9', '127.0.0.1', '192.168.1.4', 'fe80::9%en0'].every((a) => fromHome(a, cards)) && !['10.8.0.3', '192.168.2.9', 'fd80::8', undefined].some((a) => fromHome(a, cards)));
assert.equal(homeAddress({ docker0: [{ address: '172.17.0.1' }], 'vEthernet (WSL)': [{ address: '172.28.0.1' }], 'Wi-Fi': [{ address: '192.168.1.20' }] }), '192.168.1.20');
assert.equal(homeAddress({ utun4: [{ address: '10.8.0.2' }] }), null);
const req = (o) => ({ socket: { remoteAddress: '192.168.1.9', localAddress: '192.168.1.4' }, headers: { host: '192.168.1.4:5173', ...o } });
assert.ok(admitted(req({ origin: 'http://192.168.1.4:5173' }), cards) && !admitted(req({ origin: 'https://evil.example' }), cards) && !admitted(req({ origin: 'null' }), cards) && !admitted(req({ host: 'evil.example' }), cards) && !admitted({ ...req(), socket: { remoteAddress: '10.8.0.3', localAddress: '192.168.1.4' } }, cards), 'a tunnel guest at a home address');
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
await b.enter({ room: w.room, name: 'Can', aircraft: 'f4', mode: 'armed', token: null });      // (Node has a sessionStorage too, and these two are not one tab)
await until(() => a.players.length === 2, 'a sees b');
const got = []; b.on('states', (l) => got.push(...l));
assert.ok(a.send(state(12.5))); await until(() => got.length === 1, 'the place arrives'); assert.equal(got[0].pos.x, 12.5);

// ---- the line drops under a running flight: sending says no and never throws, and the place is there again by itself
const links = []; a.on('link', (l) => links.push(l));
const slot = a.slot; for (const s of sockets) s.destroy();
await until(() => links.includes('off'), 'the drop is noticed'); assert.equal(a.send(state(13)), false);
await until(() => a.link === 'on' && b.link === 'on', 'back'); assert.equal(a.slot, slot);
got.length = 0; a.send(state(14)); await until(() => got.length === 1, 'places go on');

// ---- ended for good (another tab took the place), and back in from the panel
const tab = createClient({ url, WebSocket }), entry = JSON.parse(globalThis.sessionStorage?.getItem('gokyuzu.online') || 'null');
if (entry) {
  await tab.enter({ room: w.room, name: 'Can', aircraft: 'f4', mode: 'armed', token: entry.token });
  const gone = [a, b].find((x) => x.slot === tab.slot); await until(() => gone.link === 'over', 'taken over'); assert.equal(gone.why, 'elsewhere');
  tab.leave(); await gone.again(); assert.equal(gone.link, 'on'); await until(() => a.players.length === 2 && b.players.length === 2, 'both there again');
}

await assert.rejects(createClient({ url, WebSocket }).enter({ room: 'x'.repeat(22), name: '', aircraft: 'f16', mode: 'ghost' }), { why: 'gone' });

// ---- a try to come back that nobody answers is given up and made again; the server is started again under a flight
const { createServer } = await import('node:net'); const { connect } = await import('node:net');
let dead = false; const pipes = new Set();
const mid = createServer((near) => { pipes.add(near); near.on('error', () => {}); if (dead) return; const far = connect(server.address().port, '127.0.0.1'); far.on('error', () => {}); near.pipe(far).pipe(near); near.on('close', () => { pipes.delete(near); far.destroy(); }); });
mid.listen(0, '127.0.0.1'); await once(mid, 'listening');
const c = createClient({ url: `ws://127.0.0.1:${mid.address().port}/online`, WebSocket, answerMs: 300 });
const cw = await c.enter({ create: { map: 'ist', night: true, spawn: 'x' }, name: 'Ece', aircraft: 'f16', mode: 'unarmed', token: null });
dead = true; for (const s of pipes) s.destroy();
await until(() => c.link === 'off', 'off'); await new Promise((r) => setTimeout(r, 900));
c.setMode('ghost'); assert.equal(c.players[0].mode, 'ghost', 'chosen while the line is away');
dead = false; await until(() => c.link === 'on', 'a silent line is not waited for'); assert.equal(c.players.find((p) => p.slot === c.slot).mode, 'ghost');
online.rooms.forget(cw.room); for (const s of pipes) s.destroy();
await until(() => c.link === 'off', 'off again'); await until(() => c.link === 'on', 'the room is there again'); assert.equal(c.room, cw.room);
c.leave(); mid.close();

// ---- what would have ended the server ends one line at most
const bad = new WebSocket(url); await once(bad, 'open'); bad.send(JSON.stringify({ type: 'enter', version: 1, name: 'A', aircraft: 'f16', mode: 'armed', room: { toString: 1 } }));
assert.equal(JSON.parse((await once(bad, 'message'))[0]).why, 'gone'); bad.close();

const evil = new WebSocket(url, { origin: 'https://evil.example' }); const [err] = await once(evil, 'error'); assert.match(err.message, /403/);
b.leave(); await until(() => a.players.length === 1, 'b left');
a.leave(); assert.equal(a.link, 'over');
online.close(); server.close(); server.closeAllConnections?.();
console.log('online-server ok');
process.exit(0);
