// Members of the online rooms (src/online/{member,door,lobby}.js): signing up and in by a code from an e-mail, a session that runs out, and
// that nobody reaches a room on the internet's server without one.   Run: node tests/online-member.test.mjs
import assert from 'node:assert/strict';
import { fakePool } from './fake-pool.mjs';
import { SmallNode, setupPage } from './small-dom.mjs';
import { createMembers } from '../src/online/member.js';
import { createVerifier } from '../infra/online/auth.mjs';

const POOL = 'https://pool.example/', ISSUER = `${POOL}p`, why = async (p) => { try { await p; } catch (e) { return e.why; } return 'nothing'; };
let t = Date.now(), cut = false, slow = false, closed = false;
const pool = fakePool({ issuer: ISSUER, now: () => t });
const poolFetch = async (url, o) => { if (cut) throw new Error('no line'); if (slow) return { ok: false, status: 429, text: async () => '{"__type":"ForbiddenException","message":"slow"}' }; if (closed && /\.(SignUp|ResendConfirmationCode|UpdateUserAttributes)$/.test(o.headers['X-Amz-Target'])) return { ok: false, status: 429, text: async () => '{"__type":"ForbiddenException","message":"stopped"}' }; const r = pool.call(o.headers['X-Amz-Target'], JSON.parse(o.body)); return { ok: r.status === 200, text: async () => JSON.stringify(r.body) }; };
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
{      // a name somebody else typed for this address, and never finished, is not kept
  await make({ store: shelf() }).join('nil@mail.example', 'Yabanci'); const own = make({ store: shelf() }); await own.join('nil@mail.example', 'Nil'); while (!await own.code(last().code)); assert.deepEqual(own.now, { name: 'Nil' });
}
{      // the codes' mails are stopped: said both times, although the first try has made the account
  let stopped = true; const s = make({ store: shelf(), fetch: async (u, o) => { const a = await poolFetch(u, o); return stopped && /SignUp|Resend/.test(o.headers['X-Amz-Target']) && a.ok ? { ok: false, status: 400, text: async () => '{"__type":"CodeDeliveryFailureException"}' } : a; } });
  assert.equal(await why(s.join('dur@mail.example', 'Dur')), 'mail'); assert.equal(await why(s.join('dur@mail.example', 'Dur')), 'mail'); stopped = false; assert.equal(await why(s.join('dur@mail.example', 'Dur')), 'nothing');
}
{      // nobody new for now (WAF, infra/online/terraform/mail.tf): said as what it is, and members still sign in
  const s = make({ store: shelf() }); await make({ store: shelf() }).join('yarim@mail.example', 'Yarim'); closed = true;
  assert.equal(await why(s.join('yeni@mail.example', 'Yeni')), 'closed'); assert.equal(await why(s.join('yarim@mail.example', 'Yarim')), 'closed'); assert.equal(await why(s.signIn('yarim@mail.example')), 'unfinished');
  await s.signIn('can@mail.example'); assert.equal(await s.code(last().code), true); assert.equal(await why(s.rename('Can B')), 'closed'); assert.deepEqual(s.now, { name: 'Can' }); assert.ok(await s.session()); closed = false;
  const half = make({ store: shelf(), fetch: async (u, o) => { closed = /Resend/.test(o.headers['X-Amz-Target']); try { return await poolFetch(u, o); } finally { closed = false; } } }); assert.equal(await why(half.join('yarim@mail.example', 'Yarim')), 'closed', 'between the two calls');
  const busy = make({ store: shelf(), fetch: async (u, o) => { slow = /Resend/.test(o.headers['X-Amz-Target']); try { return await poolFetch(u, o); } finally { slow = false; } } }); assert.equal(await why(busy.signIn('yarim@mail.example')), 'slow');
}
{      // five wrong codes, perhaps somebody else's: the right one is refused for a while, and is good after that
  let locked = false; const s = make({ store: shelf(), fetch: async (u, o) => (locked && /Respond/.test(o.headers['X-Amz-Target']) ? { ok: false, status: 400, text: async () => '{"__type":"NotAuthorizedException","message":"Too many invalid credentials attempts. User temporarily locked. Please try again after few seconds."}' } : poolFetch(u, o)) });
  await s.signIn('can@mail.example'); locked = true; assert.equal(await why(s.code(last().code)), 'slow'); assert.equal(s.waiting, 'can@mail.example', 'the code is not thrown away'); locked = false; assert.equal(await s.code(last().code), true);
}
{      // so many codes for one address (few.mjs): said as too many, or as none before tomorrow; another of the pool's functions that fails is not, and it is no fault of the line
  for (const [message, want] of [['CustomMessage failed with error slow.', 'slow'], ['CustomMessage failed with error slow today.', 'today'], ['CustomMessage failed with error Task timed out after 5.00 seconds.', 'ours'], ['PostAuthentication failed with error slow.', 'ours']]) { const s = make({ store: shelf(), fetch: async () => new Response(JSON.stringify({ __type: 'UserLambdaValidationException', message }), { status: 400 }) }); assert.equal(await why(s.signIn('can@mail.example')), want); }
}
{      // the name typed now could not be set at the end of the sign-up: kept for the window, until it is set or somebody signs out
  await make({ store: shelf() }).join('wan@mail.example', 'Yabanci'); const s = make({ store: shelf() }); await s.join('wan@mail.example', 'Wan'); closed = true; while (!await s.code(last().code)); assert.deepEqual([s.now.name, s.wanted], ['Yabanci', 'Wan']); closed = false; await s.rename('Wan'); assert.deepEqual([s.now.name, s.wanted], ['Wan', null]);
  await make({ store: shelf() }).join('wan2@mail.example', 'Yabanci'); await s.join('wan2@mail.example', 'Wan'); closed = true; while (!await s.code(last().code)); closed = false; assert.equal(s.wanted, 'Wan'); s.signOut(); assert.equal(s.wanted, null);
  // for that member and instead of that name only: another tab may have changed either
  const own = shelf(), a = make({ store: own }), b = make({ store: own }), again = async (k) => { await make({ store: shelf() }).join(`${k}@mail.example`, 'Yabanci'); await a.join(`${k}@mail.example`, 'Wan'); closed = true; while (!await a.code(last().code)); closed = false; assert.equal(a.wanted, 'Wan'); };
  await again('wan3'); await b.rename('Nazli'); assert.equal(a.wanted, null); await again('wan4'); b.signOut(); await b.join('wan5@mail.example', 'Yabanci'); while (!await b.code(last().code)); assert.deepEqual([a.now.name, a.wanted], ['Yabanci', null], 'somebody else, by chance of the same name'); await again('wan6'); a.content(); assert.equal(a.wanted, null);
}
// ---- signed out, ended from afar, deleted
back.signOut(); assert.equal(back.now, null); assert.equal(await back.session(), null);
await other.remove(); assert.equal(pool.users.has('ada@mail.example'), false); t += 3600e3; assert.equal(await m.session(), null, 'the other device is out too'); assert.equal(m.now, null); assert.equal(store.m.size, 0);

// ---- the code's fifteen minutes: the sign-up code outlives its session, a sign-in code does not
{
  const late = make({ store: shelf() }); await late.join('late@mail.example', 'Geç'); t += 16 * 60e3; assert.equal(late.waiting, null);
  assert.equal(await late.code(last().code), false, 'the address is proved all the same'); t += 14 * 60e3; assert.equal(await late.code(last().code), true); late.signOut();
  await late.signIn('late@mail.example'); t += 16 * 60e3; assert.equal(await why(late.code(last().code)), 'old-code');
}
// ---- the page is loaded again while the mail is read; an answer lost on the way; a browser that keeps nothing
{
  const tab = shelf(), own = shelf(); await make({ store: own, tab }).join('deniz@mail.example', 'Deniz'); const n = pool.mails.length, again = make({ store: own, tab });
  assert.equal(again.waiting, 'deniz@mail.example'); assert.equal(await again.code(last().code), true); assert.equal(pool.mails.length, n, 'no second mail'); assert.equal(make({ store: own, tab }).waiting, null);
  let drop = ''; const torn = make({ store: shelf(), fetch: async (u, o) => { const r = await poolFetch(u, o); if (drop && o.headers['X-Amz-Target'].endsWith(drop)) { drop = ''; throw new Error('lost'); } return r; } });
  await torn.join('ege@mail.example', 'Ege'); const c = last().code; drop = 'ConfirmSignUp'; assert.equal(await why(torn.code(c)), 'line'); assert.equal(await torn.code(c), false, 'proved already: on with a sign-in code'); assert.equal(await torn.code(last().code), true);
  const shut = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } }, bare = make({ store: shut, tab: shut });
  await bare.join('fuat@mail.example', 'Fuat'); assert.equal(await bare.code(last().code), true); assert.ok(await bare.session());
}
// ---- two tabs: what one does holds in the other, and the older session's end does not take the newer one
{
  const own = shelf(), a = make({ store: own }); await a.join('gul@mail.example', 'Gül'); await a.code(last().code); const b = make({ store: own }); b.signOut(); await new Promise((r) => setTimeout(r)); assert.equal(await a.session(), null);
  await a.signIn('gul@mail.example'); await a.code(last().code); assert.ok(await b.session(), 'signed in there too'); const old = own.getItem('gokyuzu.online.member');
  const c = make({ store: shelf() }); await c.signIn('gul@mail.example'); await c.code(last().code); await c.remove(); await a.remove(); assert.equal(a.now, null, 'deleted elsewhere already: no error'); assert.ok(old);
  for (const [k, hours] of [['x', 2], ['y', 0]]) { const p = make({ store: shelf() }); await p.join(`${k}@mail.example`, 'Gül'); await p.code(last().code); pool.users.delete(`${k}@mail.example`); t += hours * 3600e3; assert.equal(await why(p.remove()), 'nothing', 'nor when the session has run out since'); assert.equal(p.now, null); }
  const d = make({ store: shelf() }); await d.join('z@mail.example', 'Gül'); await d.code(last().code); pool.refresh.clear(); t += 7200e3; assert.equal(await why(d.remove()), 'old-code', 'not deleted: not called so');
  // refused with a new session too: signed out, so that the window says to sign in again and not that a code is old
  let no = 0; const e = make({ store: shelf(), fetch: async (u, o) => { if (!o.headers['X-Amz-Target'].endsWith('DeleteUser')) return poolFetch(u, o); no++; return new Response(JSON.stringify({ __type: 'NotAuthorizedException', message: 'Access Token has been revoked' }), { status: 400 }); } });
  await e.join('w@mail.example', 'Gül'); await e.code(last().code); assert.equal(await why(e.remove()), 'old-code'); assert.equal(no, 2); assert.equal(e.now, null);
}
// ---- signed out in one tab while the other renews: out it stays; a tab opened before sees who signed in since
{
  const own = shelf(), early = make({ store: own }); let wait = null; const slowly = make({ store: own, fetch: async (u, o) => { const r = await poolFetch(u, o); if (wait) await wait; return r; } });
  await slowly.join('ilk@mail.example', 'İlk'); await slowly.code(last().code); assert.deepEqual(early.now, { name: 'İlk' });
  t += 3600e3; let free; wait = new Promise((r) => { free = r; }); const s = slowly.session(); early.signOut(); free(); wait = null; assert.equal(await s, null); assert.equal(early.now, null); assert.equal(own.m.has('gokyuzu.online.member'), false);
}
// ---- a pool that says nothing is not waited for without end, and nobody is signed out for it
{
  let mute = false; const silent = (o) => new Promise((_, no) => { o.signal.addEventListener('abort', () => no(o.signal.reason)); }), s = make({ store: shelf(), waitMs: 30, fetch: (u, o) => (mute === 'body' ? { ok: true, text: () => silent(o) } : mute ? silent(o) : poolFetch(u, o)) });
  await s.join('sus@mail.example', 'Sus'); await s.code(last().code); const keep = setInterval(() => {}, 1000); for (mute of [true, 'body']) { t += 3600e3; assert.equal(await why(s.session()), 'line'); assert.ok(s.now); } clearInterval(keep); mute = false; assert.ok(await s.session());
}
// ---- the room server cannot get the keys: nobody is called a stranger for that
{
  let up = false, n = 0; const blind = createVerifier({ issuer: ISSUER, client: 'app', fetch: async () => { n++; return { ok: up, status: 503, json: async () => pool.keys() }; }, now: () => t }), err = console.error; console.error = () => {};
  const h = make({ store: shelf() }); await h.join('han@mail.example', 'Han'); await h.code(last().code); const s = await h.session();
  await assert.rejects(blind(s)); await assert.rejects(blind(s)); assert.equal(n, 1, 'not asked again at once'); assert.equal(await blind('x.y.z'), null); up = true; t += 2001; assert.equal((await blind(s)).name, 'Han'); console.error = err;
  assert.notEqual(await h.session(true), undefined); cut = true; assert.equal(await why(h.session(true)), 'line'); cut = false; assert.ok(h.now);
}

// ---- the windows, on a page of the internet
setupPage({ host: 'game.example', search: '?map=ist' });
Object.assign(SmallNode.prototype, { showModal() { this.open = true; }, close() { this.open = false; }, focus() { document.activeElement = this; } });
Object.assign(location, { protocol: 'https:', host: 'game.example', origin: 'https://game.example', hostname: 'game.example' });
globalThis.__GK_ROOMS__ = 'https://rooms.example'; console.warn = () => {};
const tab = shelf(); globalThis.sessionStorage = tab; const asked = [], sent = [], sockets = [];
globalThis.fetch = async (url, o) => {
  asked.push(url); assert.ok(o.signal instanceof AbortSignal, `${url}: waited for without end`); if (!url.startsWith(POOL)) assert.equal(waits.at(-1), 5000);
  if (url.startsWith(POOL)) return poolFetch(url, o);
  if (url === 'https://rooms.example/online') return { ok: true, json: async () => ({ online: true, members: { url: POOL, client: 'app' } }) };
  return { ok: true, status: 200, json: async () => ({ map: 'ist', night: false, spawn: 'x', free: full ? 0 : 7, players: [] }) };
};
globalThis.WebSocket = class {
  constructor(url) { WebSocket.last = this; sockets.push(url); this.readyState = 0; this.bufferedAmount = 0; setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
  close() { this.readyState = 3; }
  async send(data) {
    if (typeof data !== 'string') return; const e = JSON.parse(data); sent.push(e); if (e.type !== 'enter') return;
    const who = refuse > 0 ? (refuse--, null) : await verify(e.session);
    this.onmessage({ data: JSON.stringify(who ? { type: 'welcome', room: 'r'.repeat(22), token: 't', slot: 0, map: 'ist', night: false, spawn: 'x', players: [{ slot: 0, name: who.name, aircraft: e.aircraft, mode: e.mode, here: true }] } : { type: 'no', why: 'member' }) });
  }
};
let refuse = 0, full = false; t = Date.now();
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
const waits = [], timeout = AbortSignal.timeout; AbortSignal.timeout = (ms) => { waits.push(ms); return timeout.call(AbortSignal, ms); };
const { openRoom, enterRoom } = await import('../src/online/lobby.js'), win = () => document.body.querySelector('dialog'), q = (s) => win().querySelector(s), all = (s) => win().querySelectorAll(s);
const field = (name) => all('input').find((i) => i.name === name), press = async () => { q('form').onsubmit({ preventDefault() {} }); await settle(); }, bad = () => q('.gkol-bad').textContent, title = () => q('h2').textContent;
const start = () => ({ map: 'ist', spawnId: 'x', spawnName: 'Boğaz', aircraftId: 'f16', aircraftName: 'F-16C', night: false });
let r = enterRoom({ room: 'r'.repeat(22), loader: null }); await settle();
assert.equal(title(), 'Üye ol'); assert.deepEqual(sockets, [], 'no line to the rooms before signing in');
await press(); assert.match(bad(), /E-posta|e-posta/); field('email').value = 'ece@mail.example'; await press(); assert.match(bad(), /Bir isim yaz/);
field('nickname').value = 'siktir'; await press(); assert.match(bad(), /Bu ismi kullanamazsın/);
field('nickname').value = 'Ece'; await press(); assert.equal(title(), 'Kodu yaz'); assert.match(win().textContent, /ece@mail\.example.*Adres doğru mu\?.*kod gönderimi şu an durmuş olabilir/);
waits.length = 0; field('code').value = '123456'; await press(); assert.deepEqual(waits, [20000], 'the function behind the first code takes its time'); assert.match(bad(), /Kod yanlış/);
field('code').value = last().code; await press(); assert.equal(title(), 'Odaya katıl', 'the invitation goes on where it was');
assert.equal(q('input').value, 'Ece'); q('input').value = 'Ece Su'; await press(); const e = await r;
assert.equal(e.online.players[0].name, 'Ece Su'); assert.equal(sockets[0], 'wss://rooms.example/online'); assert.ok(!('email' in sent[0]) && sent[0].session); e.online.leave();
// a member is not asked again; an ended session goes to the sign-in, and from there on
let shown = 0; r = openRoom(start, '', () => { shown++; return true; }); assert.equal(shown, 0); await settle(); assert.equal(title(), 'Oda aç'); assert.ok(shown, 'the menu hears that its window is there'); assert.doesNotMatch(win().textContent, /ev ağında/);
const good = pool.refresh.size; assert.ok(good); pool.refresh.clear(); t += 7200e3; sent.length = 0; await press();
assert.equal(title(), 'Giriş yap'); assert.match(bad(), /süresi doldu/);
field('email').value = 'yok@mail.example'; await press(); assert.match(bad(), /üyelik yok/);
field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; waits.length = 0; await press(); assert.equal(waits[0], 20000, 'and behind this one'); assert.equal(title(), 'Oda aç'); await press(); (await r).leave();
// the new name is refused, not the room: said so, and the old one still flies
r = openRoom(start); await settle(); { const had = q('input').value; q('input').value = 'Yeni'; slow = true; await press(); slow = false; assert.match(bad(), /İsmin değiştirilemedi\. Çok fazla deneme/); closed = true; await press(); assert.match(bad(), /isim değiştirilemiyor.*Eski isminle/); assert.equal(q('input').value, had); await press(); closed = false; } (await r).leave();
r = openRoom(start); await settle(); { const call = pool.call; pool.call = (t, b) => (/UpdateUser/.test(t) ? { status: 400, body: { __type: 'InvalidParameterException', message: 'nickname' } } : call(t, b)); q('input').value = 'Yeni'; await press(); assert.match(bad(), /^Bu ismi kullanamazsın/); assert.equal(q('input').value, 'Yeni', 'to be put right, not taken away'); pool.call = (t, b) => { const a = call(t, b); if (/UpdateUser/.test(t)) slow = true; return a; }; await press(); slow = false; pool.call = call; assert.match(bad(), /^Çok fazla deneme/, 'the name is the new one already'); await press(); } (await r).leave();
// a new name that is refused with a new session too: the session may be good for the room all the same, so the old name is put back and flies
{
  r = openRoom(start); await settle(); const call = pool.call; let asked = 0; pool.call = (t, b) => (/UpdateUser/.test(t) ? (asked++, { status: 400, body: { __type: 'NotAuthorizedException', message: 'Access Token has been revoked' } }) : call(t, b)); q('input').value = 'Yepyeni'; await press(); assert.equal(asked, 2); assert.equal(title(), 'Oda aç'); assert.match(bad(), /isim değiştirilemiyor.*Eski isminle/); assert.equal(q('input').value, 'Yeni'); await press(); assert.equal(asked, 2); (await r).leave();
  // and when it is not good for the room either: to the sign-in
  r = openRoom(start); await settle(); q('input').value = 'Yepyeni'; await press(); pool.refresh.clear(); refuse = 9; await press(); refuse = 0; assert.equal(title(), 'Giriş yap'); assert.match(bad(), /Girişinin süresi doldu/); pool.call = call;
  field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; await press(); assert.equal(title(), 'Oda aç'); q('.gkol-x').onclick(); assert.equal(await r, null);
}
// the name of a sign-up that could not be set stands in the room's window, where it is tried again
{
  await make({ store: shelf() }).join('naz@mail.example', 'Yabanci'); const had = localStorage.getItem('gokyuzu.online.member'); localStorage.removeItem('gokyuzu.online.member');
  r = openRoom(start); await settle(); field('email').value = 'naz@mail.example'; field('nickname').value = 'Naz'; await press(); field('code').value = last().code; await press(); closed = true; field('code').value = last().code; await press(); assert.equal(title(), 'Oda aç'); assert.equal(q('input').value, 'Naz'); await press(); assert.match(bad(), /isim değiştirilemiyor/); assert.equal(q('input').value, 'Yabanci'); closed = false; q('.gkol-x').onclick(); await r;
  // too many at the moment, or no answer: somebody new has never seen the other name, so it is put back for them too, and the next press flies. After that nobody is asked again
  for (const no of ['slow', 'line']) { r = openRoom(start); await settle(); assert.equal(q('input').value, 'Naz'); const call = pool.call; pool.call = (t, b) => { if (!/UpdateUser/.test(t)) return call(t, b); if (no === 'line') throw new Error('no line'); return { status: 400, body: { __type: 'TooManyRequestsException' } }; }; await press(); assert.match(bad(), /isim değiştirilemiyor.*Eski isminle/); assert.equal(q('input').value, 'Yabanci'); pool.call = call; q('.gkol-x').onclick(); await r; }
  r = openRoom(start); await settle(); q('input').value = 'Yabanci'; await press(); { const c = await r; assert.equal(c.players[0].name, 'Yabanci'); c.leave(); } r = openRoom(start); await settle(); assert.equal(q('input').value, 'Yabanci'); q('input').value = 'Naz'; await press(); const c = await r; assert.equal(c.players[0].name, 'Naz'); c.leave();
  localStorage.setItem('gokyuzu.online.member', had);
}
// nobody waits for the window any more: none opens, neither the sign-in's nor the room's
assert.equal(await openRoom(start, '', () => false), null); assert.equal(win(), null);
// the room server refuses a good session: a new one, once, and nobody is signed out
r = openRoom(start); await settle(); refuse = 1; sent.length = 0; await press(); assert.equal(sent.length, 2); (await r).leave();
r = openRoom(start); await settle(); refuse = 9; await press(); assert.equal(title(), 'Oda aç'); assert.match(bad(), /girilemedi/); refuse = 0; await press(); (await r).leave();
// a full room: who is a member may be in it already, on another device; the room server says
full = true; r = enterRoom({ room: 'r'.repeat(22), loader: null }); await settle(); assert.equal(title(), 'Odaya katıl'); assert.equal(bad(), ''); await press(); (await r).online.leave(); full = false;
// signing out at an invitation leads to the same room's door, not to the menu; a room that is gone is said before any sign-up
r = enterRoom({ room: 'r'.repeat(22), loader: null }); await settle(); all('.gkol-link').find((b) => b.textContent === 'Çıkış yap').onclick(); await settle(); assert.equal(title(), 'Üye ol'); q('.gkol-x').onclick(); assert.equal(await r, null);
full = true; r = enterRoom({ room: 'r'.repeat(22), loader: null }); await settle(); assert.match(bad(), /Oda dolu/, 'nobody signs up for it'); q('.gkol-x').onclick(); await r; full = false;
r = enterRoom({ room: 'gone', loader: null }); await settle(); assert.match(bad(), /artık yok/); q('.gkol-x').onclick(); await r;
r = openRoom(start); await settle(); all('.gkol-tabs button')[1].onclick(); field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; await press(); q('.gkol-x').onclick(); await r;
// loaded again in flight with a session that has ended: signs in, and is in the room
{
  const { rejoin } = await import('../src/online/lobby.js'); r = openRoom(start); await settle(); await press(); const was = await r; pool.refresh.clear(); t += 7200e3;
  const p = rejoin(was.room); await settle(); assert.equal(title(), 'Giriş yap'); field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; await press(); const { client: back } = await p; assert.equal(back.link, 'on');
  // and the same from the panel, under the flight, which waits meanwhile
  const THREE = await import('three'), { createOnline } = await import('../src/online/runtime.js'), hud = { mode: 'full', element: document.createElement('div'), mountLayer(n) { this.element.append(n); }, showMessage() {} }, held = [];
  const state = { paused: false, choice: { map: 'ist' }, view: { position: new THREE.Vector3(), heading: 0 }, def: { spec: { category: 'fighter' } }, world: {}, simHost: {} }, camera = new THREE.PerspectiveCamera();
  const online = createOnline({ client: back, state, scene: new THREE.Scene(), camera, canvas: { clientWidth: 1280, clientHeight: 720 }, loader: null, hud, navMap: { isOpen: false, setOthers() {} }, quality: {}, night: false, hold: (on) => held.push(on), place() {}, dress() {} });
  online.begin(); pool.refresh.clear(); t += 7200e3; const ws = WebSocket.last; ws.onclose({ code: 1006 }); for (let i = 0; i < 100 && back.link !== 'over'; i++) await new Promise((f) => setTimeout(f, 10)); assert.equal(back.why, 'member');
  hud.element.querySelector('.gko-pill').onclick(); online.show(1, 0.016); const key = hud.element.querySelectorAll('.gko-invite')[1]; assert.equal(key.textContent, 'Giriş yap'); key.onclick(); await settle(); assert.equal(title(), 'Giriş yap'); assert.equal(state.paused, true);
  field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; await press(); assert.equal(back.link, 'on'); assert.equal(state.paused, false); assert.deepEqual(held, [true, false]); online.dispose(); back.leave(); was.leave();
}
// deleted only when pressed twice, and a double click is once; an ended session is told, not taken for a deletion
const dropper = () => all('.gkol-link').find((b) => b.textContent === 'Üyeliği sil'), later = () => new Promise((f) => setTimeout(f, 1050));
r = openRoom(start); await settle(); let drop = dropper(); await drop.onclick(); await drop.onclick(); assert.ok(pool.users.has('ece@mail.example'), 'a double click deletes nothing'); assert.match(drop.textContent, /yeniden bas/); assert.match(bad(), /yeniden bas/, 'said aloud too');
for (let i = 0; i < 5; i++) { await new Promise((f) => setTimeout(f, 300)); await drop.onclick(); } assert.ok(pool.users.has('ece@mail.example'), 'nor do quick ones one after another');
{ let held = 0; for (const [repeat, key] of [[true, 'Enter'], [false, 'Enter'], [true, 'Tab']]) q('form').onkeydown({ repeat, key, preventDefault() { held++; } }); assert.equal(held, 1, 'nor a key held down'); }
await later(); cut = true; { const p = drop.onclick(); assert.equal(drop.textContent, 'Siliniyor…'); sent.length = 0; await press(); assert.equal(sent.length, 0, 'nobody flies off meanwhile'); await p; } cut = false; assert.equal(drop.textContent, 'Üyeliği sil'); assert.match(bad(), /ulaşılamıyor/); await later(); await drop.onclick(); assert.match(drop.textContent, /yeniden bas/, 'asked again after a failure'); assert.equal(title(), 'Oda aç'); await later(); slow = true; await drop.onclick(); slow = false; assert.match(bad(), /Çok fazla deneme/); await drop.onclick(); await later(); pool.refresh.clear(); t += 7200e3; await drop.onclick(); await settle(); assert.ok(pool.users.has('ece@mail.example')); assert.equal(title(), 'Giriş yap'); assert.match(bad(), /Oturumun kapanmış/);
field('email').value = 'ece@mail.example'; await press(); field('code').value = last().code; await press(); assert.equal(title(), 'Oda aç');
drop = dropper(); drop.focus(); await drop.onclick(); await later(); await drop.onclick(); await settle(); assert.ok(!pool.users.has('ece@mail.example')); assert.equal(bad(), 'Üyeliğin silindi.'); assert.equal(all('input').length, 0); assert.equal(title(), 'Üyelik'); assert.ok(q('.gkol-bad').classList.contains('gkol-good'));
assert.equal(document.activeElement, q('.gkol-go')); assert.equal(q('.gkol-go').textContent, 'Kapat'); sent.length = 0; await press(); assert.equal(await r, null); assert.equal(sent.length, 0);
{      // at an invitation "Kapat" closes too; a window closed meanwhile does not take the focus back
  const join = async () => { r = enterRoom({ room: 'r'.repeat(22), loader: null }); await settle(); field('email').value = 'ali@mail.example'; field('nickname').value = 'Ali'; await press(); field('code').value = last().code; await press(); drop = dropper(); await drop.onclick(); await later(); };
  await join(); await drop.onclick(); assert.equal(bad(), 'Üyeliğin silindi.'); await press(); assert.equal(await r, null);
  await join(); const p = drop.onclick(); document.activeElement = null; q('.gkol-x').onclick(); await p; assert.equal(await r, null); assert.equal(document.activeElement, null); assert.ok(!pool.users.has('ali@mail.example'));
}
{      // another code refused: the last one may still be good and is asked for; and while an answer is on its way the tabs start nothing anew
  await make({ store: shelf() }).join('derya@mail.example', 'Derya'); for (const u of pool.users.values()) if (u.email === 'derya@mail.example') u.confirmed = true;
  const tabs = () => q('.gkol-tabs').querySelectorAll('button'), call = pool.call; r = openRoom(start); await settle(); tabs()[1].onclick(); field('email').value = 'Derya@mail.example';
  const first = press(); tabs()[0].onclick(); assert.equal(q('.gkol-go').disabled, true, 'pressed while it waits'); await first; assert.equal(title(), 'Kodu yaz'); const good = last().code;
  q('.gkol-foot .gkol-link').onclick(); assert.equal(title(), 'Giriş yap'); pool.call = (w, b) => (/InitiateAuth/.test(w) ? { status: 400, body: { __type: 'UserLambdaValidationException', message: 'CustomMessage failed with error slow today.' } } : call(w, b));
  try { await press(); } finally { pool.call = call; } assert.equal(title(), 'Kodu yaz'); assert.match(bad(), /Yarın yeniden dene\. Bundan önce gelen son kod/); field('code').value = good;
  // and the right code while the address is locked, after wrong ones: kept, and said so
  for (const message of ['Too many invalid credentials attempts. User temporarily locked. Please try again after few seconds.', 'Password attempts exceeded']) { pool.call = (w, b) => (/Respond/.test(w) ? { status: 400, body: { __type: 'NotAuthorizedException', message } } : call(w, b)); try { await press(); } finally { pool.call = call; } assert.equal(title(), 'Kodu yaz'); assert.match(bad(), /Biraz sonra yeniden dene\. Kodun hâlâ geçerli olabilir/); assert.equal(field('code').value, good); }
  await press(); assert.equal(title(), 'Oda aç');
  q('.gkol-x').onclick(); assert.equal(await r, null);
}
{      // only to the code that is on its way, and only to the address it went to; and not while a code is being looked at
  const call = pool.call, tabs = () => q('.gkol-tabs').querySelectorAll('button'), no = (body, which = /InitiateAuth/) => { pool.call = (w, b) => { if (!which.test(w)) return call(w, b); if (!body) throw new Error('no line'); return { status: 400, body }; }; }, slow = { __type: 'UserLambdaValidationException', message: 'CustomMessage failed with error slow.' };
  await make({ store: shelf() }).join('defne@mail.example', 'Defne'); for (const u of pool.users.values()) if (u.email === 'defne@mail.example') u.confirmed = true; tab.m.clear(); store.m?.clear(); globalThis.localStorage.removeItem('gokyuzu.online.member'); t += 16 * 60e3;
  r = openRoom(start); await settle(); tabs()[1].onclick(); field('email').value = 'defne@mail.example';
  try {
    no(slow); await press(); assert.equal(title(), 'Giriş yap', 'none is on its way'); assert.doesNotMatch(bad(), /Bundan önce/); pool.call = call; await press(); assert.equal(title(), 'Kodu yaz');
    const again = () => q('.gkol-foot .gkol-link').onclick(); field('code').value = '12345678'; const checking = press(); again(); assert.equal(title(), 'Kodu yaz'); await checking;
    again(); field('email').value = 'baska@mail.example'; no(slow); await press(); assert.equal(title(), 'Giriş yap', 'it went to another address');
    for (const [body, which] of [[slow], [null], [{ __type: 'InternalErrorException' }], [{ __type: 'ForbiddenException', message: 'stopped' }]]) { field('email').value = 'defne@mail.example'; no(body, which); await press(); assert.equal(title(), 'Kodu yaz', JSON.stringify(body)); assert.match(bad(), /Bundan önce/); again(); assert.equal(title(), 'Giriş yap', 'back to where it came from'); }
    no({ __type: 'UserNotFoundException' }); await press(); assert.equal(title(), 'Giriş yap');
  } finally { pool.call = call; }
  q('.gkol-x').onclick(); assert.equal(await r, null); tab.m.clear();
}
r = openRoom(start); await settle(); q('.gkol-x').onclick(); assert.equal(await r, null);
assert.ok(waits.length > 20 && waits.every((ms) => ms <= 20000), 'every question is given up');
{      // what sends a code or uses one up is waited for longer (a second code would come of it); all else not as long as the line to the room waits
  const long = {}, s = make({ store: shelf(), fetch: async (u, o) => { const w = o.headers['X-Amz-Target'].split('.')[1], k = `${w}${/REFRESH/.test(o.body) ? ' again' : ''}`; (long[k] ||= new Set()).add(waits.at(-1)); return poolFetch(u, o); } });
  await s.join('bekle@mail.example', 'Bekle'); await s.join('bekle@mail.example', 'Bekle'); while (!await s.code(last().code)); await s.signIn('bekle@mail.example'); await s.code(last().code); await s.session(true); await s.rename('Bekler'); await s.remove();
  assert.deepEqual(Object.fromEntries(Object.entries(long).map(([k, v]) => [k, [...v].join()])), { SignUp: '20000', ResendConfirmationCode: '20000', ConfirmSignUp: '20000', InitiateAuth: '20000', RespondToAuthChallenge: '20000', 'InitiateAuth again': '5000', UpdateUserAttributes: '5000', DeleteUser: '5000' });
}
console.log('online-member ok');
process.exit(0);
