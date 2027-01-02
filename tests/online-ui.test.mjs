// What a player of the online rooms is shown and told (src/online/{lobby,words,where,runtime}.js), on the small page of tests/small-dom.mjs
// and against a server made up here.   Run: node tests/online-ui.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SmallNode, setupPage } from './small-dom.mjs';

setupPage({ host: 'localhost', search: '?map=ist' });
Object.assign(SmallNode.prototype, { showModal() { this.open = true; }, close() { this.open = false; }, focus() { document.activeElement = this; }, select() {} });
Object.assign(location, { protocol: 'http:', host: 'localhost:1', origin: 'http://localhost:1' });
const tab = new Map(); globalThis.sessionStorage = { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, v), removeItem: (k) => tab.delete(k) };
globalThis.innerHeight = 720; console.warn = () => {};      // (the models are not in the repository)
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };

// ---- the server: what it was asked, what it answers
const ROOM = 'r'.repeat(22), sent = [];
let answer = { status: 200, body: {} }, refuse = null, hold = false, players = [];
globalThis.fetch = async (url) => (url === '/online' ? { ok: true, json: async () => ({ online: true, home: 'http://192.168.1.20:5173' }) } : { ok: answer.status === 200, status: answer.status, json: async () => answer.body });
globalThis.WebSocket = class {
  constructor() { this.readyState = 0; this.bufferedAmount = 0; setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
  close() { this.readyState = 3; }
  send(data) {
    if (typeof data !== 'string') return;
    const m = JSON.parse(data); sent.push(m); WebSocket.last = this;
    if (m.type === 'enter' && !hold) setTimeout(() => this.welcome(m), 0);
  }
  welcome(m) { this.onmessage({ data: JSON.stringify(refuse ? { type: 'no', why: refuse } : { type: 'welcome', room: ROOM, token: 't', slot: 0, owner: 0, ...(m.create && { key: 'mine' }), locked: !!m.pass, map: 'ist', night: false, spawn: 'x', players: [{ slot: 0, name: m.name || 'Pilot 1', aircraft: m.aircraft, mode: m.mode, here: true }, ...players] }) }); }
};
const { openRoom, enterRoom } = await import('../src/online/lobby.js'), { whyText } = await import('../src/online/words.js');
const { FLAG } = await import('../src/online/protocol.js');
const win = () => document.body.querySelector('dialog'), q = (s) => win().querySelector(s), text = () => win().textContent, bad = () => q('.gkol-bad').textContent;
const press = () => { sent.length = 0; q('form').onsubmit({ preventDefault() {} }); };
const start = () => ({ map: 'ist', spawnId: 'x', spawnName: 'Boğaz', aircraftId: 'f16', aircraftName: 'F-16C', night: false });

// ---- opening a room: only the home network, who sees what, combat needs Armed mode
let r = openRoom(start);
assert.match(text(), /yalnız aynı ev ağında/, 'a friend in another house cannot come: said before the link is sent');
assert.match(text(), /herkes ismini ve uçağını görür/); assert.match(text(), /Yalnız Silahlı moddaki savaş uçakları/);
for (const name of ['siktir', '05551234567', 'site com', 'Ali.', 'admin']) { q('input').value = name; press(); assert.match(bad(), /Bu ismi kullanamazsın/, name); assert.deepEqual(sent, [], `${name} is not sent`); }
assert.deepEqual(q('.gkol-modes').children.map((b) => b.textContent), ['Silahsız', 'Silahlı', 'Hayalet']);
q('input').value = 'Işıl'; q('.gkol-modes').children[2].onclick(); const word = () => win().querySelectorAll('input')[1]; word().value = 'ab'; press(); assert.match(bad(), /en az 6/); assert.deepEqual(sent, []); word().value = ' boğaz7 '; assert.match(text(), /Haritada görünmezsin/); press(); await settle();
assert.deepEqual([sent[0].name, sent[0].mode, sent[0].aircraft, sent[0].pass, sent[0].create], ['Işıl', 'ghost', 'f16', 'boğaz7', { map: 'ist', night: false, spawn: 'x' }]);
let client = await r; assert.equal(client.room, ROOM); assert.equal(win(), null); client.leave(); await settle();
// a key pressed beside the fields stays with the window (the game's Tab leaves for the menu); given back when it closes
{
  const keys = new Set(), { addEventListener: on, removeEventListener: off } = globalThis;
  globalThis.addEventListener = (t, f, capture) => { if (t === 'keydown' && capture) keys.add(f); }; globalThis.removeEventListener = (t, f) => { keys.delete(f); };
  r = openRoom(start); let kept = 0; const key = (target) => { for (const f of keys) f({ target, stopImmediatePropagation() { kept++; } }); };
  key(document.body); assert.equal(kept, 1, 'Tab with nothing focused does not leave for the menu'); key(q('input')); assert.equal(kept, 1);
  q('.gkol-x').onclick(); assert.equal(await r, null); assert.equal(keys.size, 0); Object.assign(globalThis, { addEventListener: on, removeEventListener: off });
}
r = openRoom(() => ({ ...start(), map: 'world' })); assert.match(bad(), /Dünya haritasında online uçuş henüz yok/); press(); assert.equal(await r, null); assert.deepEqual(sent, []);
// the server says no: told at the button, the window stays; closed while it connects: the place is given back
r = openRoom(start); refuse = 'busy'; press(); await settle(); assert.equal(bad(), whyText('busy')); assert.equal(q('.gkol-go').disabled, false); refuse = null;
hold = true; press(); await settle(); const line = WebSocket.last, wish = sent[0]; q('.gkol-x').onclick(); assert.equal(await r, null); hold = false; line.welcome(wish); await settle(); assert.equal(sent.at(-1).type, 'leave', 'nobody is left behind in the room');

// with two teams from the start
r = openRoom(start); { const box = win().querySelectorAll('input').find((i) => i.type === 'checkbox'); assert.match(text(), /Mavi ve kırmızı takım/); box.checked = true; } press(); await settle(); assert.equal(sent[0].create.teams, true); (await r).leave(); await settle();

// ---- an invitation
const loader = null, enter = async (status, body) => { answer = { status, body }; const p = enterRoom({ room: ROOM, aircraftId: null, loader }); await settle(); return p; };
const shown = async (status, body) => { const p = enter(status, body); await settle(); const t = [text(), bad(), win().querySelectorAll('input').length]; q('.gkol-x').onclick(); assert.equal(await p, null); return t; };
assert.match((await shown(404))[1], /artık yok/);
assert.match((await shown(403))[1], /ev ağından.*VPN/, 'another network or a VPN: what to do'); assert.match((await shown(500))[1], /ulaşılamıyor.*Wi-Fi/);
const info = { map: 'ist', night: false, spawn: 'x', free: 0, players: [{ name: 'Ada', aircraft: 'f16', mode: 'armed' }] };
let [all, why, fields] = await shown(200, info); assert.match(why, /Oda dolu/); assert.equal(fields, 0, 'nothing to fill in');
[all, why, fields] = await shown(200, { ...info, free: 7 }); assert.equal(why, ''); assert.match(all, /Ada \(F-16C\)/); assert.equal(fields, 1);

{ const p = enter(200, { ...info, free: 7, locked: true }); await settle(); const word = win().querySelectorAll('input')[1]; assert.ok(word, 'a locked room asks for its password'); word.value = ''; press(); assert.match(bad(), /şifreli/); assert.deepEqual(sent, []); word.value = 'boğaz7'; refuse = 'pass'; press(); await settle(); assert.equal(sent[0].pass, 'boğaz7'); assert.match(bad(), /Doğru şifreyi/, 'a wrong one may be tried again'); refuse = null; q('.gkol-x').onclick(); assert.equal(await p, null); }

// the page is loaded again in flight: the same tab knows the password
{
  const { rejoin } = await import('../src/online/lobby.js'); r = openRoom(start); win().querySelectorAll('input')[1].value = 'boğaz7'; press(); await settle(); const first = await r; assert.equal(first.locked, true); sent.length = 0;
  const { client: back } = await rejoin(ROOM); assert.equal(sent[0].pass, 'boğaz7'); assert.equal(sent[0].token, 't'); assert.equal(sent[0].key, 'mine'); back.leave(); first.leave();
  sent.length = 0; const p = enter(200, { ...info, free: 7 }); await settle(); press(); await settle(); assert.equal(sent[0].key, 'mine', 'back by the link, after leaving for the menu'); (await p).online.leave();
}

// ---- every reason has its own words
for (const w of ['version', 'gone', 'full', 'busy', 'elsewhere', 'idle', 'lost', 'silent', 'outside', 'name-bad', 'pass', 'sent-away', 'not-deleted', 'slow', 'today', 'ours', 'closed', 'unfinished']) assert.notEqual(whyText(w), whyText('?'), w);

// ---- in flight: the invitation, and that a ghost stays one
players = [{ slot: 1, name: 'Ada', aircraft: 'f4', mode: 'unarmed', here: true }, { slot: 2, name: 'Can', aircraft: 'f22', mode: 'ghost', here: true }];
r = openRoom(start); press(); await settle(); client = await r;
let chart = null, placed = null, copied = ''; Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t) => { copied = t; } } } });
const { createOnline } = await import('../src/online/runtime.js'), hud = { mode: 'full', element: document.createElement('div'), mountLayer(n) { this.element.append(n); }, showMessage(m) { said.push(m); } }, said = [];
document.body.append(hud.element);
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 1e5), state = { choice: { map: 'ist' }, view: { position: new THREE.Vector3(0, 1000, 0), heading: 0 }, def: { spec: { category: 'fighter', spawnSpeed: 200 } }, world: { getGroundHeight: () => 0 }, simHost: {} };
camera.position.set(0, 1000, 0);
let eye = 'exterior'; const online = createOnline({ view: () => eye, client, state, scene: new THREE.Scene(), camera, canvas: { clientWidth: 1280, clientHeight: 720 }, loader: null, hud, navMap: { isOpen: false, setOthers(f) { chart = f; } }, quality: {}, night: false, place(s) { placed = s; }, dress() {} });
online.begin();
let now = performance.now() / 1000; const record = (slot, x) => ({ slot, epoch: 1, flags: 0, t: now, pos: { x, y: 1000, z: -500 }, vel: { x: 0, y: 0, z: -200 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0, rotor: 0 });
for (let i = 0; i < 4; i++) { for (const [s, x] of [[1, -200], [2, 200]]) online.others.get(s).track.push(record(s, x), now); now += 0.033; }
const pill = hud.element.querySelector('.gko-pill'), panel = hud.element.querySelector('.gko-panel'); if (panel.hidden) pill.onclick();
online.show(now, 0.016); online.show(now + 0.3, 0.016);
const rows = panel.querySelectorAll('.gko-row'), tags = hud.element.querySelectorAll('.gko-tag');
assert.match(rows[0].textContent, /Ada · F-4E?.*Silahsız · \d/); assert.match(rows[1].textContent, /Can · F-22A?.*Hayalet/); assert.doesNotMatch(rows[1].querySelector('small').textContent, /\d/, 'no distance to a ghost');
assert.match(tags[0].textContent, /^Ada\d+ m$/); assert.equal(tags[1].textContent, 'Can', 'its name alone, close by');
assert.equal(rows[0].querySelector('button').getAttribute('aria-label'), 'Yanına git: Ada');
const names = []; chart({ save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {}, strokeText() {}, fillText(t) { names.push(t); } }, (x) => x, (z) => z, true);
assert.deepEqual(names, ['Ada'], 'a ghost is on nobody\'s map');
rows[1].querySelector('button').onclick(); assert.equal(placed, null, 'nobody flies to a ghost'); rows[0].querySelector('button').onclick(); assert.ok(placed.altitude >= 1000);
// whose room it is, locking on, a bot over high ground
{
  const btn = (row, t) => row.querySelectorAll('button').find((b) => b.getAttribute('aria-label').startsWith(t)), say = (marks, extra = []) => { WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner: 0, players: [{ slot: 0, name: 'Pilot 1', aircraft: 'f16', mode: 'unarmed', here: true, mark: marks[0] }, { ...players[0], mark: marks[1] }, { ...players[1], mark: null }, ...extra] }) }); now += 1; online.show(now, 0.016); };
  if (panel.hidden) pill.onclick();      // (closed by flying to somebody)
  sent.length = 0; btn(rows[0], 'Kilitlen').onclick(); assert.deepEqual(sent, [{ type: 'mark', slot: 1 }]); assert.equal(btn(rows[1], 'Kilitlen').style.display, 'none', 'never on to a ghost');
  say([1, 0]); assert.match(tags[0].textContent, /◎ sen/); assert.ok(said.includes('Ada sana kilitlendi')); assert.equal(btn(rows[0], 'Kilitlen').textContent, 'Bırak'); sent.length = 0; btn(rows[0], 'Kilitlen').onclick(); assert.deepEqual(sent, [{ type: 'mark', slot: null }]); const n = said.length; say([null, 0]); assert.equal(said.length, n, 'said once'); assert.doesNotMatch(tags[0].textContent, /◎/);
  sent.length = 0; btn(rows[0], 'Çıkar').onclick(); assert.deepEqual(sent, [], 'a person: asked again first'); btn(rows[0], 'Çıkar').onclick(); assert.deepEqual(sent, [{ type: 'away', slot: 1, name: 'Ada' }]);
  state.world.getGroundHeight = (x) => (x > 2000 ? 1500 : 0); sent.length = 0; panel.children.find((b) => b.textContent === 'Bot ekle').onclick(); assert.equal(sent[0].type, 'bot'); assert.ok(sent[0].y >= 1950, 'clear of the hill on its way');
  state.world.getGroundHeight = () => 0; state.view.onGround = true; state.world.getObstacleHeight = (x, z) => (Math.hypot(x - 2200 * Math.cos(1), z - 2200 * Math.sin(1)) < 30 ? 326 : null); panel.children.find((b) => b.textContent === 'Bot ekle').onclick(); assert.ok(sent[1].y >= 776, 'and of a tower'); assert.ok(sent[1].y < 1000); delete state.world.getObstacleHeight; state.view.onGround = false;
  say([null, 0], [{ slot: 3, name: 'Bot 2', aircraft: 'f35', mode: 'unarmed', here: true, bot: true, mark: null }]); sent.length = 0; panel.children.find((b) => b.textContent === 'Bot ekle').onclick(); assert.equal(sent[0].aircraft, 'f16', 'the first number that is free'); const pillText = () => hud.element.querySelector('.gko-pill').textContent; assert.match(pillText(), /◎ 1/, 'short: the pill must not grow over the instruments'); assert.match(panel.textContent, /Sana kilitlenen: Ada/);
  WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner: 1, players: client.players }) }); now += 1; online.show(now, 0.016); assert.equal(btn(rows[0], 'Çıkar').style.display, 'none', 'only the owner'); assert.equal(panel.children.find((b) => b.textContent === 'Bot ekle').hidden, true);
  state.world.getGroundHeight = () => 0;
}
// teams: made by the owner, one's own side, bots for either, everybody's colour; and the ground goes to the server for the bots
{
  const say = (teams, owner = 0) => { WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner, teams: !!teams, players: [[0, 'Pilot 1', 'f16'], [1, 'Ada', 'f4'], [3, 'Bot 1', 'f35']].map(([slot, name, aircraft], i) => ({ slot, name, aircraft, mode: 'unarmed', here: true, mark: null, ...(slot === 3 && { bot: true }), ...(teams && { team: teams[i] }) })) }) }); now += 1; online.show(now, 0.016); };
  const key = (t) => panel.querySelectorAll('button').find((b) => b.textContent.startsWith(t)), off = (b) => !b || b.hidden || b.parentNode.hidden || b.style.display === 'none';
  say(null); if (panel.hidden) pill.onclick(); assert.ok(off(key('Mavi takım'))); assert.ok(off(key('Maviye bot'))); sent.length = 0; key('Takımları kur').onclick(); assert.deepEqual(sent.filter((m) => m.type !== 'ground'), [{ type: 'teams', on: true }]);
  said.length = 0; say(['blue', 'red', 'red']); assert.ok(said.some((m) => /Takımlar kuruldu.*Mavi takım/.test(m))); assert.ok(off(key('Bot ekle'))); assert.equal(key('Mavi takım').textContent, 'Mavi takım (1)'); assert.equal(key('Mavi takım').getAttribute('aria-pressed'), 'true'); assert.equal(key('Kırmızı takım').getAttribute('aria-pressed'), 'false');
  sent.length = 0; key('Mavi takım').onclick(); assert.deepEqual(sent, [], 'there already'); key('Kırmızı takım').onclick(); key('Maviye bot').onclick(); key('Maviye al').onclick(); assert.deepEqual([sent[0], sent[1].type, sent[1].team, sent[2]], [{ type: 'team', team: 'red' }, 'bot', 'blue', { type: 'team', team: 'blue', slot: 1, name: 'Ada' }]);
  const tag = hud.element.querySelectorAll('.gko-tag').find((e) => /Ada/.test(e.textContent)); assert.equal(tag.dataset.team, 'red'); assert.match(panel.querySelectorAll('.gko-row').find((e) => /Bot 1/.test(e.textContent)).textContent, /Kırmızı · Bot/); said.length = 0; say(['red', 'red', 'red']); assert.ok(said.some((m) => /Takımın: Kırmızı takım/.test(m))); assert.equal(pill.dataset.team, 'red'); assert.equal(pill.querySelector('.gko-chip').textContent, 'K', 'always to be seen'); assert.equal(tag.querySelector('.gko-chip').textContent, 'K');
  sent.length = 0; state.view.position.x += 9000; for (let i = 0; i < 4000 && !sent.some((m) => m.type === 'ground'); i++) { now += 0.016; online.show(now, 0.016); } assert.ok(sent.some((m) => m.type === 'ground' && m.cell === 1000), 'measured beside the flight');
  // ended by a second press, and everybody is told
  sent.length = 0; key('Takımları dağıt').onclick(); assert.deepEqual(sent, [], 'asked again first'); key('Takımları dağıt').onclick(); assert.deepEqual(sent, [{ type: 'teams', on: false }]); said.length = 0; say(null); assert.ok(said.includes('Takımlar dağıtıldı')); assert.equal(pill.querySelector('.gko-chip').textContent, '');
  // the owner is a ghost: the ground is measured round somebody who can be found, or not at all, so that the bots do not give it away
  {
    const ghost = (ada, owner = 0) => { WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner, teams: false, players: [{ slot: 0, name: 'Pilot 1', aircraft: 'f16', mode: 'ghost', here: true, mark: null }, ...(ada ? [{ slot: 1, name: 'Ada', aircraft: 'f4', mode: ada, here: true, mark: null }] : []), { slot: 3, name: 'Bot 1', aircraft: 'f35', mode: 'unarmed', here: true, bot: true, mark: null }] }) }); };
    const measured = (x, flags = 0) => { sent.length = 0; state.view.position.x = x; for (let i = 0; i < 4000 && !sent.some((m) => m.type === 'ground'); i++) { now += 0.016; online.others.get(1)?.track.push({ ...record(1, -200), flags }, now); online.show(now, 0.016); } return sent.find((m) => m.type === 'ground')?.x; };
    ghost('unarmed'); let x = measured(90000); if (x === 9000) x = measured(90000); assert.ok(Math.abs(x + 200) < 50, 'round Ada (after the one begun before)'); sent.length = 0; key('Bot ekle').onclick(); assert.ok(Math.abs(sent[0].x + 200) < 50, 'a new bot too'); ghost('ghost'); assert.equal(measured(150000), undefined, 'nobody to be found: the bots stay where they are');
    // new owner, nothing measured yet: somebody on the runway will do, and with nobody at all there is no bot
    ghost('ghost', 1); online.show(now += 0.016, 0.016); ghost('ghost'); said.length = sent.length = 0; key('Bot ekle').onclick(); assert.ok(!sent.some((m) => m.type === 'bot') && said.some((m) => /hayaletken/.test(m)), 'it would be where the ghost is'); ghost('unarmed'); assert.ok(Math.abs(measured(90000, FLAG.ground) + 200) < 50, 'on the runway');
    ghost(null); assert.equal(measured(210000), 210000, 'nobody else there'); state.view.position.x = 0;
  }
  say(['red', 'red', 'red'], 1); assert.ok(off(key('Takımları dağıt'))); assert.ok(off(key('Maviye bot'))); assert.ok(off(key('Maviye al'))); assert.ok(!off(key('Mavi takım')), 'everybody chooses their own'); sent.length = 0; for (let i = 0; i < 300; i++) { now += 0.3; online.show(now, 0.016); } assert.ok(!sent.some((m) => m.type === 'ground'), 'the owner alone'); say(null);
}
// a bot after this player is said once, not each time another one takes over; it is no lock
{
  const say = (marks) => { WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner: 0, teams: false, players: [[0, 'Pilot 1', null], [3, 'Bot 1', marks[0]], [4, 'Bot 2', marks[1]]].map(([slot, name, mark]) => ({ slot, name, aircraft: 'f16', mode: 'unarmed', here: true, mark, ...(slot && { bot: true }) })) }) }); now += 1; online.show(now, 0.016); };
  say([null, null]); said.length = 0; say([0, null]); say([null, 0]); say([0, 0]); assert.deepEqual(said.filter((m) => /peşine/.test(m)), ['Bot 1 peşine düştü']); assert.match(panel.textContent, /Peşinde: Bot 1, Bot 2/); assert.doesNotMatch(panel.textContent, /Sana kilitlenen/); assert.match(pill.textContent, /◎ 2/); assert.ok(!hud.element.querySelector('.gko-show').classList.contains('gko-onme'));
  // an older server knows no teams: nothing is offered that it cannot do
  WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner: 0, players: client.players }) }); now += 1; online.show(now, 0.016); assert.equal(panel.querySelectorAll('button').find((b) => b.textContent.startsWith('Takımları kur')).hidden, true); say([null, null]);
}
for (const b of hud.element.querySelectorAll('.gko button')) assert.equal(b.type, 'button');
// the corner can be closed, stays so in the next flight, and comes back
{
  const box = hud.element.querySelector('.gko-box'), head = box.querySelector('.gko-top'), back = box.querySelector('.gko-show'), close = box.querySelector('.gko-hide'); assert.equal(head.hidden, false); assert.equal(back.hidden, true); if (panel.hidden) pill.onclick();
  // on a phone in the cockpit the speed scale is right beside it: the number alone
  { const word = () => { now += 1; online.show(now, 0.016); return pill.textContent; }, page = document.documentElement.classList; pill.onclick(); assert.match(word(), /Online 3\/8 · Davet et/); page.add('gk-touch'); eye = 'cockpit'; const brief = word(); page.remove('gk-touch'); eye = 'exterior'; pill.onclick(); assert.match(brief, /^3\/8/); assert.doesNotMatch(brief, /Online|Davet|ms/); }
  close.onclick(); assert.deepEqual([head.hidden, panel.hidden, back.hidden], [true, true, false]); now += 1; online.show(now, 0.016); assert.equal(back.textContent, '3'); assert.equal(localStorage.getItem('gokyuzu.online.panel'), '1'); assert.match(back.getAttribute('aria-label'), /aç, 3\/8/);
  // its button has the team's letter, and is red while a player has locked on
  { const say = (mark, team) => { WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner: 0, teams: !!team, players: [[0, 'Pilot 1', null, 'blue'], [1, 'Ada', mark, 'red']].map(([slot, name, m, t]) => ({ slot, name, aircraft: 'f16', mode: 'unarmed', here: true, mark: m, ...(team && { team: t }) })) }) }); now += 1; online.show(now, 0.016); }, was = client.players; say(0, true); assert.ok(back.classList.contains('gko-onme')); assert.equal(back.querySelector('.gko-chip').textContent, 'M'); say(null); assert.ok(!back.classList.contains('gko-onme')); assert.equal(back.querySelector('.gko-chip').textContent, ''); WebSocket.last.onmessage({ data: JSON.stringify({ type: 'players', owner: 0, teams: false, players: was }) }); now += 1; online.show(now, 0.016); }
  back.onclick(); assert.deepEqual([head.hidden, panel.hidden, back.hidden], [false, false, true]); assert.equal(localStorage.getItem('gokyuzu.online.panel'), '');
}
const invite = panel.children.find((n) => n.className === 'gko-invite');
await invite.onclick();
assert.equal(copied, `http://192.168.1.20:5173/?map=ist&oda=${ROOM}`, 'the address another device can open');
navigator.clipboard.writeText = async () => { throw new Error('not here'); }; document.execCommand = () => false;
await invite.onclick(); assert.equal(invite.textContent, 'Linki seçip kopyala'); assert.equal(panel.querySelector('.gko-link').value, copied, 'not copied: the link itself');
online.dispose();
// closed once: the next flight begins that way
localStorage.setItem('gokyuzu.online.panel', '1');
{ const next = { ...hud, element: document.createElement('div'), mountLayer(n) { this.element.append(n); } }, again = createOnline({ client, state, scene: new THREE.Scene(), camera, canvas: { clientWidth: 1280, clientHeight: 720 }, loader: null, hud: next, navMap: { isOpen: false, setOthers() {} }, quality: {}, night: false, place() {}, dress() {} }), key = next.element.querySelector('.gko-show'); assert.deepEqual([next.element.querySelector('.gko-top').hidden, key.hidden], [true, false]); again.dispose(); }
console.log('online-ui ok');
process.exit(0);
