// The menu's "Online" button (src/ui/menu.js, src/online/lobby.js): only where this page's server has rooms, and what it starts.
// Run: node tests/online-menu.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SmallNode } from './small-dom.mjs';
import { setupMenuPage, showMenu } from './world-menu-fixture.mjs';

setupMenuPage('?map=ist&telemetry=0');
Object.assign(SmallNode.prototype, { showModal() { this.open = true; }, close() { this.open = false; }, focus() { document.activeElement = this; } });
let rooms = null; const asked = [];
globalThis.fetch = async (url) => { const u = String(url?.url ?? url); if (!u.startsWith('/online')) return new Response('', { status: 404 }); asked.push(u); return rooms === null ? new Response('', { status: 404 }) : new Response(JSON.stringify({ online: rooms })); };
globalThis.WebSocket = class {
  constructor() { this.readyState = 0; setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
  close() { this.readyState = 3; }
  send(text) { const m = JSON.parse(text); if (m.type === 'enter') setTimeout(() => this.onmessage({ data: JSON.stringify({ type: 'welcome', room: 'r'.repeat(22), token: 't', slot: 0, ...m.create, players: [{ slot: 0, name: 'Pilot 1', aircraft: m.aircraft, mode: m.mode, here: true }] }) }), 0); }
};
console.warn = () => {};
const { MAPS, loadMap, mapHooks } = await import('../src/maps/index.js'), { AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS } = await import('../src/ui/data.js');
Object.assign(mapHooks, { BRIDGES: [], AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS, TOWERS: {}, setNavData() {} });      // (as src/app/main.js)
const load = (id) => loadMap(id, { loadJSON: async (p) => { try { return JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')); } catch { throw Object.assign(new Error(p), { status: 404 }); } } });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 1)); };
const open = async () => { document.body.textContent = ''; const m = await showMenu(await load('ist'), Object.values(MAPS), load); await settle(); return { ...m, button: m.box.querySelectorAll('.gkm-online') }; };

location.hostname = 'fs.example.org'; rooms = true;
assert.equal((await open()).button.length, 0); assert.deepEqual(asked, [], 'the published site asks for no rooms');
location.hostname = 'localhost';
for (const r of [null, false]) { rooms = r; assert.equal((await open()).button.length, 0, `rooms: ${r}`); }

rooms = true;
const { box, choice, button } = await open(); assert.equal(button.length, 1); assert.equal(box.querySelector('.gkm-duel').nextElementSibling, button[0]);
button[0].click(); await settle(); await new Promise((r) => setTimeout(r, 50));
const dialog = document.body.querySelector('dialog.gkol'); assert.ok(dialog, 'the window of a new room'); assert.equal(button[0].textContent, 'Online');
dialog.querySelector('form').onsubmit({ preventDefault() {} });
const c = await choice; assert.equal(c.online.room, 'r'.repeat(22), 'the flight has the room'); assert.equal(c.map, 'ist'); assert.ok(c.spawnId && c.aircraftId);
c.online.leave();
console.log('online-menu ok');
process.exit(0);
