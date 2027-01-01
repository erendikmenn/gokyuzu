// The room server as it stands on the internet (infra/online/gate.mjs, auth.mjs, main.mjs): who is let in, and that only members
// enter a room, under the name of their account.   Run: node tests/online-public.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { createVerifier } from '../infra/online/auth.mjs';
import { publicGate } from '../infra/online/gate.mjs';
import { VERSION } from '../src/online/protocol.js';

const SITE = 'https://game.example';
// ---- the gate
const gate = publicGate([SITE]), req = (from, origin, forwarded) => ({ socket: { remoteAddress: from }, headers: { origin, 'x-forwarded-for': forwarded } });
assert.equal(gate.admit(req('127.0.0.1', SITE, '203.0.113.9')), '203.0.113.9');
assert.equal(gate.admit(req('::ffff:127.0.0.1', SITE, '10.0.0.1, 203.0.113.9')), '203.0.113.9', 'what a visitor says of itself does not count');
assert.equal(gate.admit(req('203.0.113.9', SITE, '203.0.113.9')), null, 'past Caddy');
assert.equal(gate.admit(req('127.0.0.1', 'https://else.example', '203.0.113.9')), null);
assert.equal(gate.admit(req('127.0.0.1', undefined, '203.0.113.9')), null);
assert.equal(gate.admit(req('127.0.0.1', SITE, 'x')), null);

// ---- the session
const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 }), good = pair(), other = pair();
const jwk = (k, kid) => ({ ...k.publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' });
let asked = 0; const keys = http.createServer((q, r) => { asked++; r.end(JSON.stringify({ keys: [jwk(good, 'a')] })); }); keys.listen(0, '127.0.0.1'); await once(keys, 'listening');
const issuer = `http://127.0.0.1:${keys.address().port}`, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (claims = {}, { key = good, kid = 'a', alg = 'RS256' } = {}) => {
  const text = `${b64({ alg, kid })}.${b64({ iss: issuer, aud: 'app', token_use: 'id', sub: 'u-1', nickname: 'Ada', exp: Date.now() / 1000 + 600, ...claims })}`;
  return `${text}.${createSign('RSA-SHA256').update(text).sign(key.privateKey).toString('base64url')}`;
};
const verify = createVerifier({ issuer, client: 'app' });
assert.deepEqual(await verify(token()), { id: 'u-1', name: 'Ada' });
for (const [what, t] of [['signed by another', token({}, { key: other })], ['run out', token({ exp: Date.now() / 1000 - 120 })], ['of another app', token({ aud: 'x' })], ['of another pool', token({ iss: 'https://x' })], ['an access token', token({ token_use: 'access' })], ['alg none', token({}, { alg: 'none' })], ['no key', token({}, { kid: 'b' })], ['changed', token().replace(/\.[^.]+\./, `.${b64({ sub: 'u-2' })}.`)], ['nothing', undefined], ['not one', 'a.b.c'], ['too long', 'a'.repeat(9000)]]) assert.equal(await verify(t), null, what);
for (let i = 0; i < 20; i++) await verify(token({}, { kid: `k${i}` }));
assert.ok(asked <= 2, `unknown keys do not make it ask each time: ${asked}`);

// ---- the whole program
const probe = http.createServer().listen(0, '127.0.0.1'); await once(probe, 'listening'); const port = probe.address().port; probe.close(); await once(probe, 'close');
const main = fileURLToPath(new URL('../infra/online/main.mjs', import.meta.url)), env = { PATH: process.env.PATH, PORT: String(port), ORIGINS: SITE, ROOMS: '1' };
const alone = spawn(process.execPath, [main], { env, stdio: 'ignore' }); assert.equal((await once(alone, 'exit'))[0], 1, 'without members it does not start open');
const run = spawn(process.execPath, [main], { env: { ...env, AUTH_ISSUER: issuer, AUTH_CLIENT: 'app' }, stdio: ['ignore', 'pipe', 'inherit'] });
try {
  await Promise.race([once(run.stdout, 'data'), once(run, 'exit').then(() => assert.fail('the server did not start'))]);
  const headers = { Origin: SITE, 'X-Forwarded-For': '203.0.113.9' }, base = `127.0.0.1:${port}`;
  const ask = (path, h) => new Promise((done) => http.get(`http://${base}${path}`, { headers: h }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => done({ status: r.statusCode, allow: r.headers['access-control-allow-origin'], body: t })); }));
  assert.equal((await ask('/health', {})).status, 200);
  assert.deepEqual(await ask('/online', headers), { status: 200, allow: SITE, body: JSON.stringify({ online: true, members: { url: `${issuer}/`, client: 'app' } }) });
  assert.deepEqual(await ask('/online', { ...headers, Origin: 'https://else.example' }), { status: 403, allow: undefined, body: '{}' });
  const line = async () => { const ws = new WebSocket(`ws://${base}/online`, { headers }); ws.said = []; ws.on('error', () => {}); ws.on('message', (d) => ws.said.push(JSON.parse(d))); await once(ws, 'open'); return ws; };
  const enter = (ws, o) => ws.send(JSON.stringify({ type: 'enter', version: VERSION, name: 'Somebody', aircraft: 'f16', mode: 'armed', create: { map: 'sf', night: false, spawn: 'KSFO-28R' }, ...o }));
  const until = async (f) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(String(f)); };
  const a = await line(); enter(a, {}); await until(() => a.said.length); assert.deepEqual(a.said[0], { type: 'no', why: 'member' });
  enter(a, { session: token() }); await until(() => a.said.length > 1);
  assert.equal(a.said[1].type, 'welcome'); assert.equal(a.said[1].players[0].name, 'Ada', 'the name of the account, not of the message');
  const b = await line(); enter(b, { session: token({ sub: 'u-2', nickname: 'Can' }) }); await until(() => b.said.length); assert.equal(b.said[0].why, 'busy', 'the server holds one room only');
  const c = await line(); let code = 0; c.on('close', (x) => { code = x; }); for (let i = 0; i < 8; i++) { enter(c, { session: 'x' }); await new Promise((r) => setTimeout(r, 20)); } await until(() => code); assert.equal(code, 1008, 'somebody who keeps trying is sent away');
  // lines without a session have a small share of each address; those who are in do not count
  const idle = []; let shut = 0; for (let i = 0; i < 24; i++) await line().then((w) => idle.push(w), () => shut++);
  assert.ok(idle.length <= 16 && shut >= 8, `${idle.length} open, ${shut} shut`); for (const w of idle) w.terminate();
  { const more = []; await new Promise((f) => setTimeout(f, 100)); for (let i = 0; i < idle.length; i++) more.push(await line()); for (const w of more) w.terminate(); }      // (a line that ended gives its share back)
  // answers nobody asked for end the line that sends them, and no other
  let told = 0; b.on('close', () => { told++; }); for (let i = 0; i < 200; i++) b.pong(String(1000 + i)); await until(() => told); assert.equal(a.readyState, a.OPEN);
  // the room knows the member, not only the name: on another device, without the place's token, the same place
  const d = await line(); let went = 0; a.on('close', (x) => { went = x; }); enter(d, { create: undefined, room: a.said[1].room, session: token() }); await until(() => d.said.length); assert.deepEqual([d.said[0].type, d.said[0].slot], ['welcome', a.said[1].slot]); await until(() => went); assert.equal(went, 4001);
  d.close(); b.close();
  // nobody is kept out by lines that never come in, from however many addresses: the oldest of them gives way
  { const from = async (ip) => { const ws = new WebSocket(`ws://${base}/online`, { headers: { ...headers, 'X-Forwarded-For': ip } }); ws.on('error', () => {}); await once(ws, 'open'); return ws; }, held = []; for (let i = 0; i < 25; i++) held.push(...await Promise.all(Array.from({ length: 16 }, () => from(`198.51.100.${i + 1}`))));
    const shut = Promise.race(held.slice(0, 16).map((w) => once(w, 'close'))), late = await from('192.0.2.7'); late.said = []; late.on('message', (x) => late.said.push(JSON.parse(x))); await shut; assert.ok(held.slice(16).every((w) => w.readyState === w.OPEN)); enter(late, { session: 'x' }); await until(() => late.said.length); assert.equal(late.said[0].why, 'member', 'and it is listened to'); for (const w of [...held, late]) w.terminate(); }
} finally { run.kill(); keys.close(); }
// ---- one address holds four rooms at most, whoever its members are
{
  const keys2 = http.createServer((q, r) => r.end(JSON.stringify({ keys: [jwk(good, 'a')] }))); keys2.listen(0, '127.0.0.1'); await once(keys2, 'listening'); const iss = `http://127.0.0.1:${keys2.address().port}`;
  const two = spawn(process.execPath, [main], { env: { ...env, ROOMS: '10', AUTH_ISSUER: iss, AUTH_CLIENT: 'app' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await once(two.stdout, 'data'); const told = [], lines = [];
    for (let i = 0; i < 5; i++) { const ws = new WebSocket(`ws://127.0.0.1:${port}/online`, { headers: { Origin: SITE, 'X-Forwarded-For': '203.0.113.9' } }); await once(ws, 'open'); lines.push(ws); ws.send(JSON.stringify({ type: 'enter', version: VERSION, name: 'x', aircraft: 'f16', mode: 'armed', create: { map: 'sf', night: false, spawn: 'x' }, session: token({ iss, sub: `m-${i}` }) })); const [m] = await once(ws, 'message'); told.push(JSON.parse(m).why || 'in'); }
    assert.deepEqual(told, ['in', 'in', 'in', 'in', 'busy']); for (const w of lines) w.terminate();
  } finally { two.kill(); keys2.close(); }
}
console.log('online-public ok');
