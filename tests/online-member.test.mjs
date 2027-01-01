// Members of the online rooms (src/online/{member,door,lobby}.js): signing up and in by a code from an e-mail, a session that runs out, and
// that nobody reaches a room on the internet's server without one.   Run: node tests/online-member.test.mjs
import assert from 'node:assert/strict';
import { fakePool } from './fake-pool.mjs';
import { SmallNode, setupPage } from './small-dom.mjs';
import { createMembers } from '../src/online/member.js';
import { createVerifier } from '../infra/online/auth.mjs';

const POOL = 'https://pool.example/', ISSUER = `${POOL}p`, why = async (p) => { try { await p; } catch (e) { return e.why; } return 'nothing'; };
let t = Date.now(), cut = false;
const pool = fakePool({ issuer: ISSUER, now: () => t });
const poolFetch = async (url, o) => { if (cut) throw new Error('no line'); const r = pool.call(o.headers['X-Amz-Target'], JSON.parse(o.body)); return { ok: r.status === 200, json: async () => r.body }; };
const shelf = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; };
const store = shelf(), make = (o) => createMembers({ url: POOL, client: 'app', fetch: poolFetch, store, now: () => t, ...o }), last = () => pool.mails.at(-1);
const verify = createVerifier({ issuer: ISSUER, client: 'app', fetch: async () => ({ ok: true, json: async () => pool.keys() }), now: () => t });

// ---- somebody new: one code, and signed in
let m = make(); assert.equal(m.now, null); assert.equal(await m.session(), null);
await m.join(' Ada@Mail.example ', 'Ada'); assert.equal(last().to, 'ada@mail.example');
assert.equal(await why(m.code('000000')), 'code'); assert.equal(await m.code(` ${last().code} `), true); assert.equal(pool.mails.length, 1, 'one e-mail is enough');
assert.deepEqual(m.now, { name: 'Ada' }); assert.equal((await verify(await m.session())).name, 'Ada', 'the room server takes it');
// ---- kept for the next page, renewed when it runs out; a line that is away does not sign anybody out
m = make(); assert.deepEqual(m.now, { name: 'Ada' }); const first = await m.session();
t += 3600e3; pool.calls.length = 0; const [x, y] = await Promise.all([m.session(), m.session()]); assert.notEqual(x, first); assert.equal(x, y); assert.deepEqual(pool.calls, ['InitiateAuth'], 'renewed once for both');
t += 3600e3; cut = true; assert.equal(await why(m.session()), 'line'); assert.ok(m.now); cut = false; assert.ok(await m.session());
t += 3400e3; cut = true; assert.ok(await m.session(), 'still good for a few minutes'); cut = false;
// ---- a new name is in the very next session
await m.rename('Ada Su'); assert.equal((await verify(await m.session())).name, 'Ada Su');
// ---- the address is taken; a member signs in on another device
const other = make({ store: shelf() });
assert.equal(await why(other.join('ada@mail.example', 'Eve')), 'taken'); assert.equal(await why(other.code('1')), 'old-code');
await other.signIn('ada@mail.example'); assert.equal(await why(other.code('11111111')), 'code'); assert.equal(await other.code(last().code), true); assert.equal(other.now.name, 'Ada Su');
assert.equal(await why(other.signIn('nobody@mail.example')), 'unknown');
// ---- somebody who closed the page before the first code
await make({ store: shelf() }).join('can@mail.example', 'Can'); const back = make({ store: shelf() }); await back.signIn('can@mail.example');
assert.equal(await back.code(last().code), false, 'the address is proved, a second code signs in'); assert.equal(await back.code(last().code), true); assert.equal(back.now.name, 'Can');
// ---- signed out, ended from afar, deleted
back.signOut(); assert.equal(back.now, null); assert.equal(await back.session(), null);
await other.remove(); assert.equal(pool.users.has('ada@mail.example'), false); t += 3600e3; assert.equal(await m.session(), null, 'the other device is out too'); assert.equal(m.now, null); assert.equal(store.m.size, 0);

// ---- the windows, on a page of the internet
setupPage({ host: 'game.example', search: '?map=ist' });
Object.assign(SmallNode.prototype, { showModal() { this.open = true; }, close() { this.open = false; }, focus() { document.activeElement = this; } });
Object.assign(location, { protocol: 'https:', host: 'game.example', origin: 'https://game.example', hostname: 'game.example' });
globalThis.__GK_ROOMS__ = 'https://rooms.example'; console.warn = () => {};
const tab = shelf(); globalThis.sessionStorage = tab; const asked = [], sent = [], sockets = [];
globalThis.fetch = async (url, o) => {
  asked.push(url);
  if (url.startsWith(POOL)) return poolFetch(url, o);
  if (url === 'https://rooms.example/online') return { ok: true, json: async () => ({ online: true, members: { url: POOL, client: 'app' } }) };
  return { ok: true, status: 200, json: async () => ({ map: 'ist', night: false, spawn: 'x', free: 7, players: [] }) };
};
globalThis.WebSocket = class {
  constructor(url) { sockets.push(url); this.readyState = 0; this.bufferedAmount = 0; setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
  close() { this.readyState = 3; }
  async send(data) {
    if (typeof data !== 'string') return; const e = JSON.parse(data); sent.push(e); if (e.type !== 'enter') return;
    const who = await verify(e.session);
    this.onmessage({ data: JSON.stringify(who ? { type: 'welcome', room: 'r'.repeat(22), token: 't', slot: 0, map: 'ist', night: false, spawn: 'x', players: [{ slot: 0, name: who.name, aircraft: e.aircraft, mode: e.mode, here: true }] } : { type: 'no', why: 'member' }) });
  }
};
t = Date.now();
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
const { openRoom, enterRoom } = await import('../src/online/lobby.js'), win = () => document.body.querySelector('dialog'), q = (s) => win().querySelector(s), all = (s) => win().querySelectorAll(s);
const field = (name) => all('input').find((i) => i.name === name), press = async () => { q('form').onsubmit({ preventDefault() {} }); await settle(); }, bad = () => q('.gkol-bad').textContent, title = () => q('h2').textContent;
const start = { map: 'ist', spawnId: 'x', spawnName: 'Boğaz', aircraftId: 'f16', aircraftName: 'F-16C', night: false };
let r = enterRoom({ room: 'r'.repeat(22), loader: null }); await settle();
assert.equal(title(), 'Üye ol'); assert.deepEqual(sockets, [], 'no line to the rooms before signing in'); assert.ok(!asked.some((u) => u.includes('rrr')));
await press(); assert.match(bad(), /E-posta|e-posta/); field('email').value = 'ece@mail.example'; await press(); assert.match(bad(), /Bir isim yaz/);
field('nickname').value = 'siktir'; await press(); assert.match(bad(), /Bu ismi kullanamazsın/);
field('nickname').value = 'Ece'; await press(); assert.equal(title(), 'Kodu yaz'); assert.match(win().textContent, /ece@mail\.example/);
field('code').value = '123456'; await press(); assert.match(bad(), /Kod yanlış/);
field('code').value = last().code; await press(); assert.equal(title(), 'Odaya katıl', 'the invitation goes on where it was');
assert.equal(q('input').value, 'Ece'); q('input').value = 'Ece Su'; await press(); const e = await r;
assert.equal(e.online.players[0].name, 'Ece Su'); assert.equal(sockets[0], 'wss://rooms.example/online'); assert.ok(!('email' in sent[0]) && sent[0].session); e.online.leave();
// a member is not asked again; an ended session goes to the sign-in, and from there on
r = openRoom(start); await settle(); assert.equal(title(), 'Oda aç'); assert.doesNotMatch(win().textContent, /ev ağında/);
const good = pool.refresh.size; assert.ok(good); pool.refresh.clear(); t += 7200e3; sent.length = 0; await press();
assert.equal(title(), 'Giriş yap'); assert.match(bad(), /süresi doldu/);
field('email').value = 'yok@mail.example'; await press(); assert.match(bad(), /üyelik yok/);
field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; await press(); assert.equal(title(), 'Oda aç'); await press(); (await r).leave();
// deleted only when pressed twice
r = openRoom(start); await settle(); const drop = all('.gkol-link').find((b) => b.textContent === 'Üyeliği sil'); await drop.onclick(); assert.ok(pool.users.has('ece@mail.example')); await drop.onclick(); await settle(); assert.ok(!pool.users.has('ece@mail.example')); assert.equal(await r, null);
r = openRoom(start); await settle(); assert.equal(title(), 'Üye ol'); q('.gkol-x').onclick(); assert.equal(await r, null);
console.log('online-member ok');
process.exit(0);
