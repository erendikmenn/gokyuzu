// The menu's "Online" button (src/ui/menu.js, src/online/lobby.js): only where this page's server has rooms, and what it starts.
// Run: node tests/online-menu.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SmallNode } from './small-dom.mjs';
import { setupMenuPage, showMenu } from './world-menu-fixture.mjs';

setupMenuPage('?map=ist&telemetry=0');
Object.assign(SmallNode.prototype, { showModal() { this.open = true; }, close() { this.open = false; }, focus() { document.activeElement = this; } });
let rooms = null; const asked = [], said = [];
globalThis.fetch = async (url) => { const u = String(url?.url ?? url); if (!u.startsWith('/online')) return new Response('', { status: 404 }); asked.push(u); return rooms === null ? new Response('', { status: 404 }) : new Response(JSON.stringify({ online: rooms })); };
globalThis.WebSocket = class {
  constructor() { this.readyState = 0; setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
  close() { this.readyState = 3; }
  send(text) { if (typeof text !== 'string') return; const m = JSON.parse(text); said.push(m.type); if (m.type === 'enter') setTimeout(() => this.onmessage({ data: JSON.stringify({ type: 'welcome', room: 'r'.repeat(22), token: 't', slot: 0, ...m.create, players: [{ slot: 0, name: 'Pilot 1', aircraft: m.aircraft, mode: m.mode, here: true }] }) }), 0); }
};
console.warn = () => {};
const { MAPS, loadMap, mapHooks } = await import('../src/maps/index.js'), { AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS } = await import('../src/ui/data.js');
Object.assign(mapHooks, { BRIDGES: [], AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS, TOWERS: {}, setNavData() {} });      // (as src/app/main.js)
const load = (id) => loadMap(id, { loadJSON: async (p) => { try { return JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')); } catch { throw Object.assign(new Error(p), { status: 404 }); } } });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 1)); };
const open = async (then = load) => { document.body.textContent = ''; const m = await showMenu(await load('ist'), Object.values(MAPS), then); await settle(); return { ...m, button: m.box.querySelectorAll('.gkm-online') }; };

location.hostname = 'fs.example.org'; rooms = true;
assert.equal((await open()).button.length, 0); assert.deepEqual(asked, [], 'the published site asks for no rooms');
location.hostname = 'localhost';
for (const r of [null, false]) { rooms = r; assert.equal((await open()).button.length, 0, `rooms: ${r}`); }

// ---- on the internet: the members' side takes its time. The menu says so and goes on; whoever starts something else is not called back
{
  const plain = globalThis.fetch; let answer = null, good = false; globalThis.__GK_ROOMS__ = 'https://rooms.example'; location.hostname = 'fs.example.org';
  globalThis.fetch = async (url, o) => { const u = String(url?.url ?? url); if (u === 'https://rooms.example/online') return new Response(JSON.stringify({ online: true, members: { url: 'https://pool.example/', client: 'c' } })); if (u !== 'https://pool.example/') return plain(url, o); await new Promise((r) => { answer = r; }); if (good) return new Response(JSON.stringify({ AuthenticationResult: { IdToken: `x.${btoa(JSON.stringify({ exp: 9e9, nickname: 'Ada' }))}.x`, AccessToken: 'a' } })); return new Response(JSON.stringify({ __type: 'NotAuthorizedException', message: 'Refresh Token has expired' }), { status: 400 }); };
  const member = () => localStorage.setItem('gokyuzu.online.member', JSON.stringify({ client: 'c', id: 'i', access: 'a', refresh: 'r', until: 0, name: 'Ada' })), long = () => new Promise((r) => setTimeout(r, 400)), win = () => document.body.querySelector('dialog.gkol');
  member(); let m = await open(), b = m.button[0]; b.click(); await long(); assert.equal(b.textContent, 'Yükleniyor…'); assert.equal(win(), null); b.click(); answer(); await settle(); assert.equal(b.textContent, 'Online'); assert.equal(win().querySelector('h2').textContent, 'Giriş yap'); assert.equal(document.body.querySelectorAll('dialog.gkol').length, 1, 'pressed twice'); win().querySelector('.gkol-x').onclick(); await settle(); assert.equal(win(), null);
  b.click(); await settle(); assert.ok(win(), 'and again'); const show = SmallNode.prototype.showModal; win().querySelector('.gkol-x').onclick(); await settle();
  SmallNode.prototype.showModal = () => { throw new Error('no'); }; b.click(); await settle(); assert.equal(b.textContent, 'Tekrar dene', 'it went wrong: said, and not for ever waiting'); SmallNode.prototype.showModal = show; for (const d of document.body.querySelectorAll('dialog.gkol')) d.remove();
  // signed in from the menu's window, the room's window follows it
  member(); m = await open(); b = m.button[0]; b.click(); await settle(); answer(); await settle(); assert.equal(win().querySelector('h2').textContent, 'Giriş yap'); good = true; const fill = async (v) => { win().querySelectorAll('input').find((x) => !x.parentNode.hidden).value = v; win().querySelector('form').onsubmit({ preventDefault() {} }); await settle(); answer(); await settle(); };
  await fill('ada@mail.example'); await fill('12345678'); assert.equal(win()?.querySelector('h2').textContent, 'Oda aç'); win().querySelector('.gkol-x').onclick(); await settle(); good = false;
  // what is chosen when the window opens counts, not what was at the click; and another window that is open by then stays alone
  const { shared } = await import('../src/ui/shared.js'), card = (id) => m.box.querySelectorAll('.gkm-card').find((c) => c.dataset.id === id); good = true;
  member(); m = await open(); b = m.button[0]; card('f16').click(); b.click(); await long(); card('f22').click(); answer(); await settle(); assert.match(win().textContent, /F-22/); assert.doesNotMatch(win().textContent, /F-16/); win().querySelector('.gkol-x').onclick(); await settle();
  member(); m = await open(); b = m.button[0]; b.click(); await long(); shared.modalOpen = true; answer(); await settle(); assert.equal(win(), null); assert.equal(b.textContent, 'Online'); assert.equal(shared.modalOpen, true, 'it is not this one that closes it'); shared.modalOpen = false; good = false;
  member(); m = await open((id) => (id === 'sf' ? new Promise(() => {}) : load(id))); b = m.button[0]; b.click(); await long(); m.box.querySelectorAll('button').find((x) => x.textContent === 'San Francisco').onclick(); answer(); await settle(); assert.equal(win(), null, 'another map is on its way: no start to open a room at'); assert.equal(b.textContent, 'Online');
  member(); m = await open(); b = m.button[0]; b.click(); await long(); m.box.querySelector('.gkm-fly').click(); const c = await m.choice; assert.ok(c.aircraftId && !c.online, 'the menu goes on meanwhile'); answer(); await settle(); assert.equal(win(), null, 'no window over the flight');
  delete globalThis.__GK_ROOMS__; globalThis.fetch = plain; location.hostname = 'localhost';
}

rooms = true;
// ---- the menu is gone, or cannot start the flight, when the room is there: nobody is left in it
for (const other of ['.gkm-fly', 'map']) {
  const m = await open((id) => (id === 'sf' ? new Promise(() => {}) : load(id))); m.button[0].click(); await settle(); const d = document.body.querySelector('dialog.gkol'); assert.ok(d); said.length = 0; (await import('../src/ui/shared.js')).shared.modalOpen = false;      // (as a mission that starts, or another window that has closed)
 
  if (other === 'map') { const to = m.box.querySelectorAll('button').find((b) => b.textContent === 'San Francisco'); assert.ok(to, 'another map'); to.onclick(); } else m.box.querySelector(other).click();
  d.querySelector('form').onsubmit({ preventDefault() {} }); for (let i = 0; i < 40 && !said.includes('leave'); i++) await settle();
  assert.deepEqual(said.filter((t) => t !== 'ping'), ['enter', 'leave'], other);
}
const { box, choice, button } = await open(); assert.equal(button.length, 1); assert.equal(box.querySelector('.gkm-duel').nextElementSibling, button[0]);
button[0].click(); await settle(); await new Promise((r) => setTimeout(r, 50));
const dialog = document.body.querySelector('dialog.gkol'); assert.ok(dialog, 'the window of a new room'); assert.equal(button[0].textContent, 'Online');
dialog.querySelector('form').onsubmit({ preventDefault() {} });
const c = await choice; assert.equal(c.online.room, 'r'.repeat(22), 'the flight has the room'); assert.equal(c.map, 'ist'); assert.ok(c.spawnId && c.aircraftId);
c.online.leave();
console.log('online-menu ok');
process.exit(0);
