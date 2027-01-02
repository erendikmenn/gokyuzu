// The online rooms over real sockets: the page's client (src/online/client.js) against infra/online/server.mjs, on this machine only.
// Run: node tests/online-server.test.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { LIMITS } from '../infra/online/room.mjs';
import { attachOnline, admitted, homeAddress, byHome, fromHome, isLocal, localHost } from '../infra/online/server.mjs';
import { createClient } from '../src/online/client.js';
import { RECORD, VERSION } from '../src/online/protocol.js';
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
assert.ok(!admitted({ ...req(), socket: { remoteAddress: '10.8.0.2', localAddress: '10.8.0.2' } }, cards) && !admitted({ ...req(), socket: { remoteAddress: '192.168.1.9', localAddress: '10.8.0.2' } }, cards), 'by the tunnel\'s card');
const wide = { en0: [...cards.en0, { address: '2a00:1:2:3::4', cidr: '2a00:1:2:3::4/64' }] };
assert.ok(!admitted({ ...req(), socket: { remoteAddress: '2a00:1:2:3::9', localAddress: '2a00:1:2:3::4' } }, wide), 'a public address, also of this network');
for (const h of ['forwarded', 'x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'via']) assert.ok(!admitted(req({ [h]: '203.0.113.7' }), cards), `through a proxy: ${h}`);
const office = { office: [{ address: '10.5.0.2', cidr: '10.5.0.2/16', mac: '00:00:00:00:00:00', internal: false }], lo: [{ address: '127.0.0.1', cidr: '127.0.0.1/8', mac: '00:00:00:00:00:00', internal: true }] };
assert.ok(!byHome('10.5.0.2', office) && !fromHome('10.5.0.7', office) && homeAddress(office) === null && byHome('127.0.0.1', office) && fromHome('127.0.0.1', office), 'a tunnel with a name of its own');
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
const tab = createClient({ url, WebSocket });
await tab.enter({ room: w.room, name: 'Ada', aircraft: 'f16', mode: 'unarmed', token: w.token });
assert.equal(tab.slot, a.slot); await until(() => a.link === 'over', 'taken over'); assert.equal(a.why, 'elsewhere');
tab.leave(); await a.again(); assert.equal(a.link, 'on'); await until(() => a.players.length === 2 && b.players.length === 2, 'both there again');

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

// ---- back from a lost line while the server has no room to spare: tried again until it has
{
  const small = http.createServer(), one = attachOnline(small, { limits: { ...LIMITS, rooms: 1 } }); const lines = new Set(); small.on('connection', (s) => { lines.add(s); s.on('close', () => lines.delete(s)); }); small.listen(0, '127.0.0.1'); await once(small, 'listening');
  const at = `ws://127.0.0.1:${small.address().port}/online`, who = (name, o) => ({ name, aircraft: 'f16', mode: 'unarmed', token: null, ...o }), make = { create: { map: 'ist', night: true, spawn: 'x' } };
  const x = createClient({ url: at, WebSocket }), xw = await x.enter(who('Ece', make)); one.rooms.forget(xw.room); const y = createClient({ url: at, WebSocket }); await y.enter(who('Can', make));
  let tries = 0; small.on('upgrade', () => tries++); [...lines][0].destroy(); await until(() => tries >= 2, 'tried more than once'); assert.equal(x.link, 'off'); y.leave(); await until(() => x.link === 'on', 'in again'); assert.equal(x.room, xw.room); x.leave(); one.close?.(); small.close(); for (const s of lines) s.destroy();
}

// ---- tried in vain to the end: what was in the way is said, not the line that was there all the time
{
  const small = http.createServer(), lines = new Set(), one = attachOnline(small, { limits: { ...LIMITS, rooms: 1 }, verify: async (s) => ({ id: s, name: s }) }); small.on('connection', (s) => { lines.add(s); s.on('close', () => lines.delete(s)); }); small.listen(0, '127.0.0.1'); await once(small, 'listening');
  const at = `ws://127.0.0.1:${small.address().port}/online`, quick = { url: at, WebSocket, retry: [20], most: 4 }, make = { create: { map: 'ist', night: true, spawn: 'x' } }; let slow = null;
  const who = (name) => ({ aircraft: 'f16', mode: 'unarmed', token: null, session: async () => { if (slow) throw Object.assign(new Error('x'), { why: slow }); return name; } }), cut = () => { for (const s of lines) s.destroy(); };
  const x = createClient(quick), xw = await x.enter({ ...who('ece'), ...make }); one.rooms.forget(xw.room); const y = createClient({ url: at, WebSocket }); await y.enter({ ...who('can'), ...make }); [...lines][0].destroy();
  await until(() => x.link === 'over', 'given up'); assert.equal(x.why, 'busy'); y.leave();
  for (const [w, said] of [['slow', 'slow'], ['ours', 'ours'], ['code', 'ours'], ['line', 'lost']]) { const z = createClient(quick); await z.enter({ ...who(`z${w}`), ...make }); slow = w; cut(); await until(() => z.link === 'over', 'given up'); assert.equal(z.why, said); await assert.rejects(z.again(), { why: w === 'line' ? 'silent' : said }); slow = null; one.rooms.forget(z.room); }
  { const z = createClient({ ...quick, retry: [60], most: 6 }); await z.enter({ ...who('zz'), ...make }); slow = 'slow'; cut(); await new Promise((r) => setTimeout(r, 150)); slow = 'line'; await until(() => z.link === 'over', 'given up'); assert.equal(z.why, 'lost', 'the newest reason'); slow = null; }
  one.close(); small.close(); cut();
}

// ---- a locked room: the line drops, the server is started again, somebody is sent away
{
  const enter = { aircraft: 'f16', mode: 'unarmed', token: null, key: null }, host = createClient({ url, WebSocket }), guest = createClient({ url, WebSocket }), make = { map: 'ist', night: false, spawn: 'x' };
  const r = await host.enter({ ...enter, create: make, name: 'Ada', pass: 'boğaz 1' }); await guest.enter({ ...enter, room: r.room, name: 'Can', pass: 'boğaz 1' }); assert.ok(host.locked && guest.locked && guest.owner === host.slot);
  for (const s of sockets) s.destroy(); await until(() => host.link === 'off' && guest.link === 'off', 'off'); await until(() => host.link === 'on' && guest.link === 'on', 'back');
  online.rooms.forget(r.room); for (const s of sockets) s.destroy(); await until(() => host.link === 'off', 'off'); await until(() => host.link === 'on' && guest.link === 'on' && guest.players.length === 2, 'the locked room is there again');
  assert.ok(host.locked && host.room === r.room); await until(() => host.owner === host.slot && guest.owner === host.slot, 'and the one who opened it has it');
  await assert.rejects(createClient({ url, WebSocket }).enter({ ...enter, room: r.room, name: 'Eve', pass: 'bogaz' }), { why: 'pass' });
  host.addBot({ aircraft: 'f16', x: 0, z: 0, y: 900, radius: 2000 }); await until(() => guest.players.length === 3, 'a bot'); host.mark(guest.slot); await until(() => guest.players.find((p) => p.slot === host.slot).mark === guest.slot, 'marked');
  host.sendAway(host.players.find((p) => p.slot === guest.slot)); await until(() => guest.link === 'over', 'sent away'); assert.equal(guest.why, 'sent-away'); await new Promise((f) => setTimeout(f, 500)); assert.equal(guest.link, 'over', 'and does not come back by itself'); host.leave();
}

// ---- the page brings the sent-away along when the server is started again
{
  const shop = http.createServer(), own = attachOnline(shop, { verify: async (s) => ({ id: s, name: s }) }); shop.listen(0, '127.0.0.1'); await once(shop, 'listening');
  const at = `ws://127.0.0.1:${shop.address().port}/online`, lines = new Set(); shop.on('connection', (s) => lines.add(s)); const member = (id) => [createClient({ url: at, WebSocket }), { aircraft: 'f16', mode: 'unarmed', token: null, session: async () => id }];
  const [host, h] = member('ada'), [guest, g] = member('can'), r = await host.enter({ ...h, key: null, create: { map: 'ist', night: false, spawn: 'x' } }); await guest.enter({ ...g, room: r.room }); host.sendAway(host.players.find((p) => p.slot === guest.slot) || guest.players[1]); await until(() => guest.link === 'over', 'sent away');
  own.rooms.forget(r.room); for (const s of lines) s.destroy(); await until(() => host.link === 'off', 'off'); await until(() => host.link === 'on', 'brought back');
  await assert.rejects(guest.enter({ ...g, room: r.room }), { why: 'sent-away' }); host.leave(); guest.leave(); own.close(); shop.close(); shop.closeAllConnections?.();
}

// ---- who has not moved for long is told so, and their page does not come back by itself; what a line answers is measured
{
  const shop = http.createServer(), own = attachOnline(shop, { limits: { ...LIMITS, idleMs: 700 } }); shop.listen(0, '127.0.0.1'); await once(shop, 'listening'); const at = `ws://127.0.0.1:${shop.address().port}/online`;
  const still = createClient({ url: at, WebSocket }); await still.enter({ create: { map: 'ist', night: false, spawn: 'x' }, name: 'Ada', aircraft: 'f16', mode: 'unarmed', token: null }); await until(() => still.link === 'over', 'taken out'); assert.equal(still.why, 'idle'); own.close(); shop.close(); shop.closeAllConnections?.();
}
{
  const shop = http.createServer(), times = [], own = attachOnline(shop, { log: { event() {}, opened() {}, closed() {}, bytes() {}, tick() {}, rtt: (c, ms) => times.push(ms), close() {} } }); shop.listen(0, '127.0.0.1'); await once(shop, 'listening');
  const ws = new WebSocket(`ws://127.0.0.1:${shop.address().port}/online`, { autoPong: false }), asked = []; let ended = false; ws.on('error', () => {}); ws.on('close', () => { ended = true; }); ws.on('ping', (d) => asked.push(String(d))); await once(ws, 'open');
  await until(() => asked.length >= 4, 'asked'); ws.pong(asked[3]); await until(() => times.length === 1, 'the newest only'); ws.pong(asked[3]); ws.pong(asked[0]); ws.pong('x'); ws.pong(''); await new Promise((r) => setTimeout(r, 60)); assert.equal(times.length, 1, 'once, no older one, and no nonsense'); assert.ok(times[0] >= 0 && times[0] < 1000); assert.equal(ended, false);
  for (let i = 0; i < 60; i++) ws.pong(asked[0]); await until(() => ended, 'a flood ends the line'); own.close(); shop.close(); shop.closeAllConnections?.();
}

// ---- what would have ended the server ends one line at most
const bad = new WebSocket(url); await once(bad, 'open'); bad.send(JSON.stringify({ type: 'enter', version: VERSION, name: 'A', aircraft: 'f16', mode: 'armed', room: { toString: 1 } }));
assert.equal(JSON.parse((await once(bad, 'message'))[0]).why, 'gone'); bad.close();

// ---- frames: size, compression, a line that was told to go, silent ones, too many from one address
const line = async (at = url, o) => { const s = new WebSocket(at, o); s.on('error', () => {}); s.on('message', (d, binary) => { if (!binary) (s.texts ||= []).push(JSON.parse(d)); else (s.bins ||= []).push(d); }); await once(s, 'open'); return s; };
const entry = (o) => JSON.stringify({ type: 'enter', version: VERSION, name: 'Ada', aircraft: 'f16', mode: 'unarmed', ...o });
const big = await line(); assert.equal(big.extensions, '', 'no compression'); big.send(Buffer.alloc(3000)); assert.equal((await once(big, 'close'))[0], 1009, 'over 2 KB');
const watch = await line(); watch.send(entry({ create: { map: 'sf', night: false, spawn: 'x' } })); await until(() => watch.texts?.[0], 'in');
const loud = await line(); loud.send(entry({ room: watch.texts[0].room })); await until(() => loud.texts?.[0], 'in');
const record = Buffer.alloc(1 + RECORD); record[0] = 1; loud._receiver.removeAllListeners('conclude');      // (one that does not answer the close)
const t0 = performance.now(); for (let i = 0; i < 720; i++) loud.send(record);
await new Promise((r) => setTimeout(r, 300)); const n0 = watch.bins.length; for (let i = 0; i < 20; i++) { if (loud.readyState === 1) loud.send(record); await new Promise((r) => setTimeout(r, 30)); }
assert.equal(watch.bins.length, n0, 'told to go: flies on for nobody');
await until(() => loud.readyState === 3, 'and is put out'); assert.ok(performance.now() - t0 < 5000);
watch.close();
const lines = []; let refused = 0; for (let i = 0; i < 30; i++) await line().then((s) => lines.push(s), () => refused++);
assert.ok(refused >= 6 && lines.length <= 24, `from one address: ${lines.length}`); for (const s of lines) s.terminate();

const quick = http.createServer((q, r) => { rooms2.handle(q, r); }), rooms2 = attachOnline(quick, { helloMs: 150, beatMs: 100 });
quick.listen(0, '127.0.0.1'); await once(quick, 'listening'); const at2 = `127.0.0.1:${quick.address().port}`;
const idle = await line(`ws://${at2}/online`); await until(() => idle.readyState === 3, 'one that never enters is put out');
const mute = await line(`ws://${at2}/online`, { autoPong: false }); mute.send(entry({ create: { map: 'sf', night: false, spawn: 'x' } })); await until(() => mute.texts, 'in'); await until(() => mute.readyState === 3, 'one that gives no sign is put out');
{ const still = await line(`ws://${at2}/online`); still.send(entry({ create: { map: 'sf', night: false, spawn: 'x' } })); await until(() => still.texts, 'in'); await new Promise((r) => setTimeout(r, 700)); assert.equal(still.readyState, 1, 'a tab at the back sends nothing, and its browser answers for it'); still.terminate(); }
assert.equal((await fetch(`http://${at2}/online`, { headers: { Origin: 'https://evil.example' } })).status, 403);
let steps = 0; const step = rooms2.rooms.tick; rooms2.rooms.tick = () => { steps++; step(); };
await until(() => steps > 2, 'the clock runs'); rooms2.close(); const n1 = steps; await new Promise((r) => setTimeout(r, 80)); assert.equal(steps, n1, 'and stops'); quick.close();

// ---- the development server has rooms only when it is asked to
const { spawn } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), free = createServer(); free.listen(0, '127.0.0.1'); await once(free, 'listening'); const port3 = free.address().port; free.close(); await once(free, 'close');
const plain = spawn(process.execPath, [fileURLToPath(new URL('../tools/serve.mjs', import.meta.url)), String(port3), '--loopback'], { stdio: 'ignore' });
process.on('exit', () => plain.kill());
let answer = null; await (async () => { for (let i = 0; i < 100 && !answer; i++) { answer = await fetch(`http://127.0.0.1:${port3}/online`).then((r) => r.json(), () => null); if (!answer) await new Promise((r) => setTimeout(r, 100)); } })();
assert.deepEqual(answer, { online: false });
for (const f of ['.git/config', '.GIT/config', '.claude/settings.json', '.env', '.env.local', 'tools/x.env']) assert.equal((await fetch(`http://127.0.0.1:${port3}/${f}`)).status, 403, `not for guests: ${f}`);
await assert.rejects(line(`ws://127.0.0.1:${port3}/online`), 'no rooms without --online'); plain.kill();

const evil = new WebSocket(url, { origin: 'https://evil.example' }); const [err] = await once(evil, 'error'); assert.match(err.message, /403/);
b.leave(); await until(() => a.players.length === 1, 'b left');
a.leave(); assert.equal(a.link, 'over');
online.close(); server.close(); server.closeAllConnections?.();
console.log('online-server ok');
process.exit(0);
