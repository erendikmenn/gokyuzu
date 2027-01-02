// An online flight, on the page's side of the game: sends where the player's aircraft is, draws the others, and keeps the
// room's panel (who is here, how far, what each one chose). main.js calls it; it never makes a frame wait for the network.
//
//   online = createOnline({ client, state, … })
//   online.begin()            the flight shows: from now on the others see it
//   online.fly(dt, at)        after the aircraft was moved by dt; at = the frame's own time, s (requestAnimationFrame's clock)
//   online.show(at, dt)       after the camera was moved
//   online.start(spawn)       the spawn, moved aside for this player's place in the room
//   online.restarted()        the aircraft was put somewhere else
//   online.moving             somebody moves near by: the picture is not still, though the own aircraft is
//
// The others move on the frame's clock like everything else in the picture: read by performance.now() inside the frame, an
// aircraft in formation would shake by what each frame's own work differs (2 ms are half a metre at 250 m/s).
import * as THREE from 'three';
import { $t, DECIMAL } from '../i18n/index.js';
import { beforeGoing } from '../core/leave.js';
import { injectCSS } from '../ui/styles.js';
import { el } from '../ui/util.js';
import { armed } from './armament.js';
import { createCombat } from './combat.js';
import { createCrafts } from './crafts.js';
import { createReport } from './report.js';
import { createSendClock, createTrack } from './track.js';
import { inviteUrl, reachable, roomsAt } from './where.js';
import { sharedLoad } from '../weapons/carry.js';
import { shared } from '../ui/shared.js';
import { door } from './door.js';
import { createGround } from './ground.js';
import { FLAG, GHOST_NEAR, MAX_PLAYERS, SEND_HZ, TEAMS, isTarget } from './protocol.js';
import { MODE_TEXT, TEAM_TEXT, copyText, homeOnly, keepMode, modeButtons, fireRules, shortName, whyText } from './words.js';

const CSS = `
.gko-flight .gka,.gko-flight .gkh-info{display:none!important}
.gko-flight .gkh-map{border-radius:18px;border-color:#7cd6d988;box-shadow:0 4px 20px #03152365}
.gko-flight .gkh-map canvas{filter:saturate(.68) brightness(.84)}
.gko-tag[data-selected=yes]{background:#34190bee;color:#ffd193;box-shadow:0 0 0 1px #ffba69}
.gko-flight.gko-down>:not(.gko):not(.gkh-help),.gko-flight.gko-down .gko-box,.gko-flight.gko-down .gko-tag{visibility:hidden!important}
.gko-flight:has(.gko-alert:not([hidden])) .gkh-toast{display:none!important}
.gko-flight .gko-tag{background:transparent;border:0;box-shadow:none;text-shadow:0 1px 3px #00101d,0 0 3px #00101d;font:600 12px var(--gk-sans)}
.gko-flight .gko-tag i{font:600 11px var(--gk-mono);color:#edfbff}
.gko-flight .gko-tag[data-focus=yes]{visibility:hidden}
.gko-flight .gko-tag[data-selected=yes]{background:transparent;box-shadow:none;color:#ffcc87}
.gko{position:absolute;inset:0;pointer-events:none;font:600 12px/1.25 var(--gk-sans);color:#f1f6fb}
.gko button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;touch-action:manipulation}
.gko button:focus-visible{outline:2px solid #fff;outline-offset:1px}
.gkh-touch .gko-tag{font-size:10.5px;padding:1px 5px}
.gkh-touch .gko button{min-height:44px;min-width:44px}
.gko-tag{position:absolute;left:0;top:0;white-space:nowrap;padding:2px 7px;border-radius:7px;background:rgba(6,14,24,.8);will-change:transform}
.gko-box button:disabled{opacity:.5;cursor:default}
.gko-tag b{font-weight:750}.gko-tag i{font-style:normal;color:#b9cadb;margin-left:5px}
.gko-tag u{text-decoration:none;color:#ff9d8a;margin-left:5px}.gko-tag u:empty,.gko-tag i:empty{display:none}
.gko-pill u{text-decoration:none;color:#ff9d8a;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gko-pill u:empty{display:none}
.gko-live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.gko-tag[data-mode=ghost]{color:#cfd6ff}.gko-tag[data-mode=armed]{color:#ffd2b3}
.gko-tag[data-team=blue]{background:rgba(12,52,110,.88);box-shadow:inset 3px 0 #5aa9ff}.gko-tag[data-team=red]{background:rgba(112,22,26,.88);box-shadow:inset 3px 0 #ff6b66}
.gko-chip{display:inline-block;min-width:15px;padding:1px 3px;border-radius:4px;font:800 11px/13px var(--gk-sans);font-style:normal;text-align:center;color:#06121f;margin-right:5px}.gko-chip:empty{display:none}.gko-pill .gko-chip,.gko-show .gko-chip{margin:0}
[data-team=blue]>.gko-chip{background:#8cc4ff}[data-team=red]>.gko-chip{background:#ffb0ac}
.gko-top{display:flex;gap:5px;align-items:stretch}
.gko-top button.gko-hide,.gko-box button.gko-show{flex:none;min-width:34px;height:34px;padding:0;border-radius:10px;font-size:17px;line-height:1;background:rgba(10,20,34,.78);border:1px solid rgba(255,255,255,.16)}
.gkh-touch .gko-top button.gko-hide,.gkh-touch .gko-box button.gko-show{min-width:44px;height:44px}
.gko-box button.gko-show{padding:0 7px;display:flex;align-items:center;justify-content:center;gap:4px;font-size:12px}.gko-show::before{content:"";width:8px;height:8px;border-radius:50%;background:#4be37a}
.gko[data-link=off] .gko-show::before{background:#ffb648}.gko[data-link=over] .gko-show::before{background:#ff6259}
.gko-box button.gko-show.gko-onme{border-color:#ff9d8a;color:#ff9d8a}
.gko-top[hidden],.gko-box button.gko-show[hidden]{display:none}
.gko-pill::after{content:"";width:6px;height:6px;margin:-3px 2px 0 1px;border:solid #a9bccd;border-width:0 2px 2px 0;transform:rotate(45deg)}.gko-pill[aria-expanded=true]::after{transform:rotate(225deg);margin-top:3px}
.gko-teams{display:flex;gap:5px}.gko-teams button{flex:1;padding:7px 8px;border-radius:8px;background:#142232;border:1px solid #2d4054}
.gko-teams button[data-team=blue]{border-color:#2f6fb5}.gko-teams button[data-team=red]{border-color:#a3423f}
.gko-teams button[data-team=blue][aria-pressed=true]{background:#1c559b;border-color:#8cc4ff}.gko-teams button[data-team=red][aria-pressed=true]{background:#992e2c;border-color:#ffb0ac}
.gko-row[data-team=blue]{box-shadow:inset 3px 0 #5aa9ff;padding-left:9px}.gko-row[data-team=red]{box-shadow:inset 3px 0 #ff6b66;padding-left:9px}
.gko-row[data-team] div{grid-column:1/4;flex-wrap:wrap}
.gko-box{position:absolute;left:calc(18px*var(--ps,1));top:calc(18px*var(--ps,1));pointer-events:auto;width:max-content;max-width:min(330px,80vw)}
.gkh-touch .gko-box{left:calc(env(safe-area-inset-left,0px) + 52px);top:max(calc(env(safe-area-inset-top,0px) + 64px),var(--gkx-top,0px))}
.gko-pill{white-space:nowrap;display:flex;align-items:center;gap:7px;padding:7px 11px;border-radius:10px;background:rgba(10,20,34,.78)!important;border:1px solid rgba(255,255,255,.16)!important}
.gko-pill::before{content:"";width:8px;height:8px;border-radius:50%;background:#4be37a}
.gko[data-link=off] .gko-pill::before{background:#ffb648}.gko[data-link=over] .gko-pill::before{background:#ff6259}
.gko-pill small{color:#a9bccd;font:600 11px var(--gk-mono)}
.gko-panel,.gko-link{box-sizing:border-box}
.gko-panel{position:relative;margin-top:6px;padding:10px 11px;border-radius:12px;background:rgba(9,18,31,.9);border:1px solid rgba(255,255,255,.14);display:grid;gap:9px;overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.gko-panel[hidden],.gko.gko-under{display:none}
.gko-row{display:grid;grid-template-columns:auto 1fr auto;gap:2px 8px;align-items:center}
.gko-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gko-row small{grid-column:2;color:#a9bccd;font-weight:550}
.gko-row em{font-style:normal;display:inline-block;width:14px;text-align:center;color:#71eddf}
.gko-row div{grid-column:2/4;display:flex;gap:5px}
.gko-row button[aria-pressed=true]{background:#5a2a20;color:#ffd2b3}
.gko-row button{flex:0 1 auto;padding:5px 9px;border-radius:8px;background:#1d3348}
.gko-people{display:grid;gap:8px}
.gko-modes{display:flex;gap:5px}
.gko-modes button{flex:1;padding:7px 8px;border-radius:8px;background:#142232;border:1px solid #2d4054}
.gko-modes button[aria-pressed=true]{background:#38251f;border-color:#ff9568;color:#ffbe99}
.gko-note{color:#b9cadb;font-weight:500}.gko-note b{display:block;color:#ffd2b3;font-weight:600;margin-bottom:3px}
.gko-note:empty,.gko-people:empty,.gko-panel [hidden]{display:none}
.gko-link{width:100%;font:550 12px var(--gk-mono);color:#f1f6fb;background:#142232;border:1px solid #2d4054;border-radius:8px;padding:8px;user-select:all}
.gko-more{padding:8px;border-radius:9px;background:#1d3348!important}
.gko-invite{padding:9px;border-radius:9px;background:linear-gradient(105deg,#ff7143,#ffae57)!important;color:#111924!important;font-weight:750!important}
`;
const WATCHED = 3000;                            // m: somebody who moves this near is something that moves in the picture (main.js: rate, shadows)
const LABEL_FAR = 60000;      // m: a ghost's name shows only to those who see it anyway, and never how far
const SHUT = 'gokyuzu.online.panel';              // the room's corner was closed
const TEAM_COLOR = { blue: '#5aa9ff', red: '#ff6b66' };
const BOTS = ['f16', 'f35', 'kaan', 'f22', 'f4', 'nf5'];
const ROWS = 4;                                  // names over each other: steps up before the farther one is left out
const v = new THREE.Vector3(), ZERO = new THREE.Vector3();
const far = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', DECIMAL)} km`);

export function createOnline({ spawns = [], client, state, scene, camera, canvas, loader, compile, hud, navMap, quality, night, audio, webgl, restart, view = () => 'exterior', hold = () => {}, place, dress }) {
  const crafts = createCrafts({ scene, loader, compile, phone: quality.deviceClass === 'phone', night });
  const others = new Map();       // slot → { player, track, pose, tag, … }
  const mine = { slot: 0, epoch: Math.floor(Date.now() / 1000) & 255, flags: 0, t: 0, pos: null, vel: null, quat: null, gear: 1, burner: 0, throttle: 0, rotor: 0 };
  const marked = new Map();       // slot → the slot it has locked on to, as last said
  let known = null, order = [], told = '', jumpedAt = 0, roof = 0;
  const touch = () => document.documentElement.classList.contains('gk-touch');
  let flying = false, due = -1, sent = 0, panelAt = -1, open = false, closed = false, myTeam = null, under = false, saidLink = client.link, onMe = '', after = '', afterAt = -1e9, helloAt = null;

  const runway = spawns.filter(s => s.airport && !s.altitude && !s.gate && !s.airborne)
    .sort((a,b) => Math.hypot(a.x - state.spawn.x, a.z - state.spawn.z) - Math.hypot(b.x - state.spawn.x, b.z - state.spawn.z))[0];
  function sendStrip() {
    if (!runway || !flying || client.owner !== client.slot) return;
    const { x, z, heading, id } = runway;
    client.strip?.({ x, z, heading, id, y: state.world.getGroundHeight(x, z) || 0 });
  }
  hud.element.classList.add('gko-flight');
  // ---- the panel and the names over the aircraft
  injectCSS('online', CSS);
  const root = el('div', 'gko'), tags = el('div', 'gko'), box = el('div', 'gko-box', root);
  const head = el('div', 'gko-top', box), hide = el('button', 'gko-hide', head, '×'), pill = el('button', 'gko-pill', head); pill.type = 'button'; pill.setAttribute('aria-expanded', 'false');      // (the × first: it stays where it is, however long the pill gets)
  const pillText = el('span', '', pill), pillTeam = el('em', 'gko-chip', pill), pillPing = el('small', '', pill), pillMark = el('u', '', pill);
  hide.type = 'button'; hide.setAttribute('aria-label', $t('Oda durumunu kapat')); hide.title = $t('Oda durumunu kapat');
  const reveal = el('button', 'gko-show', box); reveal.type = 'button'; reveal.title = $t('Oda durumunu aç'); const count = el('span', '', reveal), showTeam = el('em', 'gko-chip', reveal);
  const live = el('div', 'gko-live', root); live.setAttribute('role', 'status');      // (the picture's message is not read out)
  const panel = el('div', 'gko-panel', box); panel.hidden = true;
  const modes = modeButtons(panel, 'gko-modes', (mode) => { keepMode(mode); client.setMode(mode); });
  const teams = el('div', 'gko-teams', panel); teams.setAttribute('role', 'group'); teams.setAttribute('aria-label', $t('Takımın')); teams.hidden = true;
  const teamKeys = TEAMS.map((team) => { const b = el('button', '', teams, TEAM_TEXT[team].long()); b.type = 'button'; b.dataset.team = team; b.onclick = () => { if (self()?.team !== team) client.setTeam(team); }; return b; });
  const note = el('div', 'gko-note', panel); const fire = el('b', '', note, fireRules()), noteText = el('span', '', note);
  const invite = el('button', 'gko-invite', panel, $t('Davet linkini kopyala')); invite.type = 'button';
  /** The sign-in dialog leaves the flight running. */
  async function signIn() {
    shared.modalOpen = (shared.modalOpen || 0) + 1; hold(true);
    try { return await door('member'); } finally { shared.modalOpen--; hold(false); }
  }
  const back = el('button', 'gko-invite', panel, $t('Odaya dön')); back.type = 'button'; back.hidden = true; back.onclick = async () => {      // (under the running flight)
    back.blur(); back.disabled = true; back.textContent = $t('Bağlanıyor…');
    try { if (told !== 'member' || await signIn()) await client.again(); } catch (e) { told = e.why; panelAt = -1; }
    back.disabled = false; back.textContent = told === 'member' ? $t('Giriş yap') : $t('Odaya dön');
  };
  const addBot = el('button', 'gko-more', panel, $t('Bot ekle')); addBot.type = 'button'; addBot.onclick = () => bot();
  const teamBots = el('div', 'gko-teams', panel); teamBots.hidden = true;
  const botKeys = TEAMS.map((team) => { const b = el('button', '', teamBots, TEAM_TEXT[team].bot()); b.type = 'button'; b.dataset.team = team; b.onclick = () => bot(team); return b; });
  const teamsKey = el('button', 'gko-more', panel); teamsKey.type = 'button'; let sure = 0; teamsKey.onclick = () => { if (!client.teams || sure > performance.now()) { sure = 0; client.setTeams(!client.teams); } else { sure = performance.now() + 3000; say($t('Takımlar herkes için dağıtılsın mı? Yeniden bas.')); } };
  const warn = el('div', 'gko-note', panel), people = el('div', 'gko-people', panel);
  invite.onclick = async () => {
    const url = inviteUrl({ room: client.room, map: state.choice.map, route: client.start?.route, night }, undefined, true);
    const ok = await copyText(url, panel);
    invite.textContent = ok ? $t('Link kopyalandı') : $t('Linki seçip kopyala');
    setTimeout(() => { invite.textContent = $t('Davet linkini kopyala'); if (ok && open && touch()) toggle(); }, ok && touch() ? 900 : 2500);      // (it lies over the stick there)
  };
  /** The room's corner closed to a small button, and opened again; kept for the next flight. */
  function shut(on, keep = true) {
    closed = on; head.hidden = on; reveal.hidden = !on; if (on === open) toggle();      // (closed: the panel with it. Opened: what was asked for is the panel)
    if (keep) try { localStorage.setItem(SHUT, on ? '1' : ''); } catch { /* open again the next time */ }
  }
  hide.onclick = () => { hide.blur(); shut(true); }; reveal.onclick = () => { reveal.blur(); shut(false); };
  const toggle = () => { open = !open; panel.hidden = !open; pill.setAttribute('aria-expanded', String(open)); panelAt = -1; pill.blur(); };
  pill.onclick = toggle;
  // (a click here is no click on the picture, and a key pressed over the panel still flies)
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) box.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  for (const b of [invite, back, addBot, teamsKey, ...teamKeys, ...botKeys, ...modes.buttons]) b.addEventListener('click', () => b.blur());
  hud.mountLayer(root); hud.element.prepend(tags);       // (the names lie under the instruments and the lesson card)

  let was = ''; try { was = localStorage.getItem(SHUT) || ''; } catch { /* open */ }
  closed = !!was; head.hidden = closed; reveal.hidden = !closed;

  let localPlayer, needsGround = false;
  const self = () => localPlayer;
  function people_() {
    localPlayer = client.players.find((p) => p.slot === client.slot);
    needsGround = client.players.some((p) => p.bot || armed(p));
    const here = new Set();
    for (const p of client.players) {
      if (p.slot === client.slot) continue;
      here.add(p.slot);
      let o = others.get(p.slot);
      if (o && (o.player.name !== p.name || o.player.aircraft !== p.aircraft)) { drop(p.slot); o = null; }      // (somebody else in that place)
      if (!o) {
        others.set(p.slot, o = { player: p, track: createTrack(), pose: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }, seen: false, d: 0 });
        o.tag = el('div', 'gko-tag', tags); o.tag.style.display = 'none'; o.chip = el('em', 'gko-chip', o.tag); el('b', '', o.tag, p.name); o.tagFar = el('i', '', o.tag); o.tagMark = el('u', '', o.tag);
        o.row = el('div', 'gko-row', people); o.arrow = el('em', '', o.row); o.who = el('span', '', o.row); o.what = el('small', '', o.row);
        const keys = el('div', '', o.row), key = (text, f) => { const b = el('button', '', keys, text); b.type = 'button'; b.setAttribute('aria-label', `${text}: ${p.name}`); b.onclick = () => { b.blur(); f(); }; return b; };
        o.go = el('button', '', keys, $t('Yanına git')); o.go.type = 'button'; o.go.setAttribute('aria-label', `${$t('Yanına git')}: ${p.name}`); o.go.onclick = () => { o.go.blur(); join(o); };
        o.lock = key($t('Kilitlen'), () => client.mark(self()?.mark === p.slot ? null : p.slot));
        o.move = key('', () => { const to = TEAMS.find((t) => t !== o.player.team); client.setTeam(to, o.player); });
        o.out = key($t('Çıkar'), () => { if (o.player.bot || o.sure > performance.now()) client.sendAway(o.player); else { o.sure = performance.now() + 3000; say($t`${p.name} odadan çıkarılsın mı? Yeniden bas.`); } });
        crafts.want(p.aircraft);
      }
      if (p.here && !o.player.here) o.track.again();
      if ((p.runway && !o.player.runway) || (o.player.protectedMs && !p.protectedMs)) o.track = createTrack();
      o.player = p; o.tag.dataset.mode = p.mode;
      for (const e of [o.tag, o.row]) if (p.team) e.dataset.team = p.team; else delete e.dataset.team; o.chip.textContent = p.team ? TEAM_TEXT[p.team].letter() : '';
      o.row.style.order = String(p.team ? TEAMS.indexOf(p.team) : 0); const to = p.team && TEAM_TEXT[TEAMS.find((t) => t !== p.team)].move(); if (to && o.move.textContent !== to) { o.move.textContent = to; o.move.setAttribute('aria-label', `${to}: ${p.name}`); }
      if (o.told !== p.stores) { o.told = p.stores; o.stores = sharedLoad(p.aircraft, p.stores); }
      o.who.textContent = `${p.name} · ${shortName(p.aircraft)}`;
    }
    for (const slot of [...others.keys()]) if (!here.has(slot)) drop(slot);
    marks();
    // who came and who went (nobody is announced to somebody who has just come in or come back)
    const now = new Map(client.players.filter((p) => p.slot !== client.slot).map((p) => [p.slot, p.name]));
    if (known && flying && client.link === 'on') {
      for (const [slot, name] of now) if (known.get(slot) !== name) say($t`${name} odaya katıldı`);
      for (const [slot, name] of known) if (now.get(slot) !== name) say($t`${name} odadan ayrıldı`);
    }
    known = now;
    const me = self();
    if (me) {
      modes.show(me.mode);
      noteText.textContent = MODE_TEXT[me.mode].long();
      dress(me.mode === 'armed');
      const team = client.teams && me.team; if (team && myTeam && team !== myTeam && flying) say($t`Takımın: ${TEAM_TEXT[team].long()}`); else if (team && !myTeam && flying) say($t`Takımlar kuruldu. Takımın: ${TEAM_TEXT[team].long()}`); else if (!team && myTeam && flying && client.link === 'on') say($t('Takımlar dağıtıldı')); myTeam = team || null;
      for (const [e, chip] of [[pill, pillTeam], [reveal, showTeam]]) { if (team) e.dataset.team = team; else delete e.dataset.team; chip.textContent = team ? TEAM_TEXT[team].letter() : ''; }
    }
    panelAt = -1; navMap.setOthers(others.size ? chart : null); hud.invalidateMinimap?.();
  }
  /** Who has locked on to whom: on the names over the aircraft and in the list, and said once. It is a sign for the others, no weapon's lock. */
  function marks() {
    const calm = performance.now() - afterAt > 30000;      // (bots come and go: said when none has been after this player for a while)
    const nameOf = new Map(client.players.map((p) => [p.slot, p.name])), on = new Map();
    for (const p of client.players) if (p.mark !== null && p.mark !== undefined) on.set(p.mark, [...(on.get(p.mark) || []), p.slot === client.slot ? $t('sen') : p.name]);
    for (const [slot, o] of others) { const by = (on.get(slot) || []).join(', '); if (o.by !== by) { o.by = by; o.tagMark.textContent = !by ? '' : on.get(slot).length > 1 ? `◎ ${on.get(slot).length}` : `◎ ${by}`; o.tagText = null; } }
    const mine = client.link === 'on' ? client.players.filter((p) => p.slot !== client.slot && p.mark === client.slot) : []; onMe = mine.filter((p) => !p.bot).map((p) => p.name).join(', '); after = mine.filter((p) => p.bot).map((p) => p.name).join(', '); pillMark.textContent = mine.length ? `◎ ${mine.length}` : '';
    if (after) afterAt = performance.now(); panelAt = -1;
    for (const p of client.players) {
      const was = marked.get(p.slot) ?? null, mark = p.mark ?? null;
      if (mark !== was && mark !== null && p.slot !== client.slot && flying) { if (mark === client.slot) { if (!p.bot) say($t`${p.name} sana kilitlendi`); else if (calm) say($t`${p.name} peşine düştü`); } else if (!p.bot) say($t`${p.name}, ${nameOf.get(mark)} hedefine kilitlendi`); }
      marked.set(p.slot, mark);
    }
  }
  /** Where the bots are to be: round here. Round a ghost they would tell everybody where it is: round another player who can be found then, and where they are when there is none. */
  function middle() {
    const own = state.view.position, me = self(); if (!me || isTarget(me)) return own;
    // Stay with the previous centre even when the ghost flies past another player.
    const last = ground.at || own;
    let nearest = null, best = Infinity, alone = true;
    for (const o of others.values()) {
      if (o.player.bot) continue;
      alone = false;
      if (!clear(o) || !o.track.newest) continue;
      const pos = o.pose.pos, d = (pos.x - last.x) ** 2 + (pos.z - last.z) ** 2;
      if (d < best) { best = d; nearest = pos; }
    }
    return alone ? own : nearest;
  }
  /** One more bot, on a circle round here that is clear of the ground all the way; it leaves that as soon as the server knows the ground (ground.js). */
  function bot(team) {
    const used = new Set(client.players.filter((p) => p.bot).map((p) => p.name)); let n = 0; while (used.has(`Bot ${n + 1}`)) n++;
    const about = middle() || ground.at; if (!about) { say($t('Herkes hayaletken bot eklenmez: yerini belli ederdi.')); return; }
    const { x, y = 0, z } = about, radius = 2200 + 350 * n, steps = Math.ceil(2 * Math.PI * radius / 40), high = (px, pz) => Math.max(state.world.getGroundHeight(px, pz) || 0, state.world.getObstacleHeight?.(px, pz) ?? 0);
    let low = 0; for (let i = 0; i < steps; i++) for (const r of [radius - 30, radius, radius + 30]) low = Math.max(low, high(x + r * Math.cos(i / steps * 2 * Math.PI), z + r * Math.sin(i / steps * 2 * Math.PI)));
    client.addBot({ aircraft: BOTS[n % BOTS.length], x, z, y: Math.max(low + 450, state.view.onGround ? 0 : y) + 60 * n, radius, ...(team && { team }) });      // (buildings further off are not loaded yet: hence so high)
  }
  /** How long the others' records are under way: half of their line there and back, and half of this one. */
  function ways() {
    const own = client.lines[client.slot];
    for (const [slot, o] of others) { const ms = client.lines[slot]; if (Number.isFinite(own) && Number.isFinite(ms)) { o.ms = ms; o.track.way = (own + ms) / 2000; } }
  }
  const say = (text) => { live.textContent = text; if (hud.mode !== 'off') hud.showMessage(text, 2500); };
  function drop(slot) { const o = others.get(slot); if (!o) return; o.tag.remove(); o.row.remove(); others.delete(slot); }

  const clear = (o) => o.seen && isTarget(o.player);
  /** Next to somebody who is in the air: behind and to the right of them, at their speed. */
  function join(o) {
    if (online.waiting() || !clear(o) || !airborne(o) || !flying) return;
    const { pos, vel, quat } = o.pose, ahead = v.set(0, 0, -1).applyQuaternion(quat), h = Math.atan2(ahead.x, -ahead.z), own = state.def.spec.spawnSpeed;
    const side = 60 + 25 * client.slot, behind = 120 + 40 * client.slot;
    // Clear of the ground and of what stands on it, also a little further on. Whoever flies lower than that is seen from
    // further back: a picture shows about twelve degrees below its middle for sure.
    const spot = (back) => ({ x: pos.x + Math.cos(h) * side - Math.sin(h) * back, z: pos.z + Math.sin(h) * side + Math.cos(h) * back });
    const clearAt = ({ x, z }) => { let y = -Infinity; for (let on = 0; on <= 900; on += 30) { const a = x + Math.sin(h) * on, b = z - Math.cos(h) * on; y = Math.max(y, state.world.getGroundHeight(a, b) + 90, (state.world.getObstacleHeight?.(a, b) ?? -Infinity) + 50); } return y; };
    let at = spot(behind), low = clearAt(at);
    for (let i = 0; i < 3 && low > pos.y; i++) { at = spot(Math.max(behind, (low - pos.y) * 5)); low = clearAt(at); }
    const { x, z } = at;
    // no higher than this aircraft flies well, and as fast as the thin air there asks for
    const liner = state.def.spec.category === 'airliner', y = Math.max(Math.min(pos.y, liner ? 11000 : 14000), low), need = own * Math.exp(y / 18000);
    place({ x, z, heading: h, altitude: y, speed: Math.min(THREE.MathUtils.clamp(Math.hypot(vel.x, vel.z), need * 0.9, need * 1.4), liner ? 240 : 400) });
    if (open) toggle();      // (it lies over the stick on a phone)
    hud.showMessage($t`${o.player.name} ile yan yanasın`, 2000);
  }
  const ground = createGround({ getGroundHeight: (x, z) => state.world.getGroundHeight(x, z) });
  const report = createReport({ client, others });
  const clock = createSendClock(), nextEpoch = () => { mine.epoch = (mine.epoch + 1) & 255; due = -1; };
  const airborne = (o) => o.track.newest && !(o.track.newest.flags & (FLAG.ground | FLAG.crashed));

  /** On the small and the big map: everybody who can be found, never a ghost. */
  function chart(c, PX, PY, big, size, scale) {
    const f = state.view, me = self(), center = size / 2;
    const radar = !big && size && scale && f?.position;
    if (radar) {
      c.save();
      c.strokeStyle = 'rgba(159,255,239,.55)'; c.lineWidth = 1;
      c.setLineDash([3, 4]);
      for (const r of [1800, 6000]) {
        c.beginPath(); c.arc(center, center, r * scale, 0, 2 * Math.PI); c.stroke();
      }
      c.restore();
    }
    c.save(); c.font = '700 11px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    for (const o of others.values()) {
      if (!clear(o)) continue;
      const { pos, vel } = o.pose, x = PX(pos.x, pos.z), y = PY(pos.z, pos.x), gs = Math.hypot(vel.x, vel.z);
      const selected = me?.mark === o.player.slot;
      const hostile = me && o.player.mark === me.slot && (!me.team || o.player.team !== me.team);
      if (radar && (selected || hostile)) {
        const dx = x - center, dy = y - center, k = Math.min(1, (center - 13) / Math.max(1, Math.abs(dx), Math.abs(dy)));
        const tx = center + dx * k, ty = center + dy * k;
        c.save(); c.strokeStyle = selected ? '#75ffe5' : '#ff7146'; c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(center, center); c.lineTo(tx, ty); c.stroke();
        c.beginPath(); c.arc(tx, ty, 10, 0, Math.PI * 2); c.stroke();
        c.restore();
      }
      const a = gs > 3 ? Math.atan2(PY(pos.z + vel.z, pos.x + vel.x) - y, PX(pos.x + vel.x, pos.z + vel.z) - x) : -Math.PI / 2, r = big ? 9 : 6;
      c.beginPath(); c.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); c.lineTo(x + r * Math.cos(a + 2.5), y + r * Math.sin(a + 2.5)); c.lineTo(x + r * Math.cos(a - 2.5), y + r * Math.sin(a - 2.5)); c.closePath();
      const team = TEAM_COLOR[o.player.team], other = team && o.player.team !== myTeam;      // (the other team's are hollow: not by the colour alone)
      c.fillStyle = other ? '#0a1420' : team || '#ffd25e'; c.strokeStyle = other ? team : 'rgba(5,12,20,.9)'; c.lineWidth = 2; if (other) { c.fill(); c.stroke(); c.fillStyle = team; c.strokeStyle = 'rgba(5,12,20,.9)'; } else { c.stroke(); c.fill(); }
      if (big) { c.strokeText(o.player.name, x + 12, y); c.fillText(o.player.name, x + 12, y); }
    }
    c.restore();
  }

  let owner = -1;
  client.on('players', () => { if (client.owner !== owner) { owner = client.owner; ground.again(); sendStrip(); } people_(); });      // (the server has the other owner's ground by now)
  client.on('states', (list) => { const now = performance.now() / 1000; for (const s of list) { const o = others.get(s.slot); if (o) o.track.push(s, now); } });
  client.on('lines', ways);
  client.on('refused', (why) => hud.showMessage(why === 'full' ? whyText('full') : $t('Biraz sonra yeniden değiştirebilirsin'), 1500));
  const alone = () => hud.showMessage(`${whyText(client.why)} ${$t('Uçuşun tek başına sürüyor.')}`, 6000);
  function over() { told = client.why; for (const slot of [...others.keys()]) drop(slot); navMap.setOthers(null); }
  client.on('link', (link) => {
    root.dataset.link = link; panelAt = -1; if (link !== 'on') { known = null; onMe = after = ''; pillMark.textContent = ''; }
    if (link === 'off') for (const o of others.values()) o.track.again();
    if (link === saidLink) return;
    if (link === 'off') hud.showMessage($t('Odayla bağlantı koptu, yeniden bağlanılıyor. Uçuşun sürüyor.'), 4000);
    else if (link === 'on') hud.showMessage($t('Odaya yeniden bağlandın'), 2000);
    else if (client.why !== 'left') alone();
    if (link === 'over') over();
    if (link === 'on') { ground.again(); sendStrip(); }      // (the server may have been started again)
    saidLink = link;
  });
  root.dataset.link = client.link;

  function send(away) {
    if (self()?.hp === 0 || state.simHost.resetting) return;
    const f = state.view, vis = f.visual, e = vis.engines && vis.engines[0], l = vis.lights || {};
    mine.slot = client.slot; mine.pos = f.position; mine.quat = f.quaternion; mine.vel = away || f.crashed ? ZERO : f.velocity;
    mine.flags = (f.onGround && FLAG.ground) | (f.crashed && FLAG.crashed) | (away && FLAG.away) | (l.nav && FLAG.nav) | (l.strobe && FLAG.strobe) | (l.landing && FLAG.landing);
    mine.gear = vis.gear ?? 1; mine.burner = (e && e.afterburner) || 0; mine.throttle = (e && e.throttle) || 0; mine.rotor = (vis.rotor && vis.rotor.rpm) || 0;
    client.send(mine);
  }
  // (a hidden page draws no more frames: the last word before that)
  const onHide = () => { if (document.hidden) report.hide(); if (document.hidden && flying) { mine.t += 0.001; send(true); } };
  document.addEventListener('visibilitychange', onHide);
  const onLeave = () => client.leave();
  beforeGoing.add(onLeave);
  client.setStores(state.stores?.text || '');
  people_();
  // what came while the map was loading: somebody whose page is at the back says nothing new until they are back; and the room may be over by now
  for (const [slot, { s, at }] of client.latest || []) others.get(slot)?.track.push(s, at);
  if (client.link === 'over') over();

  function panelNow() {
    const n = client.players.length;
    const brief = touch() && !open && view() === 'cockpit';      // (the speed scale is right beside it there)
    pillText.textContent = client.link === 'on' ? (brief || (touch() && n > 1 && !open) ? `${n}/${MAX_PLAYERS}` : $t`Online ${n}/${MAX_PLAYERS}`) + (!brief && !pillMark.textContent && client.players.every((p) => p.bot || p.slot === client.slot) && !open ? ` · ${$t('Davet et')}` : '') : client.link === 'off' ? $t('Bağlanıyor…') : $t('Odada değilsin');
    pillPing.textContent = client.link === 'on' && client.rtt !== null && (open || (n > 1 && !touch())) ? `${Math.max(1, Math.round(client.rtt))} ms` : '';
    const over = client.link === 'over';
    modes.group.hidden = invite.hidden = over; back.hidden = !over || ['gone', 'version', 'sent-away'].includes(told); if (!back.disabled) back.textContent = told === 'member' ? $t('Giriş yap') : $t('Odaya dön');
    fire.hidden = over; const owns = !over && client.owner === client.slot, room = n < MAX_PLAYERS;
    addBot.hidden = !owns || !room || client.teams; teamBots.hidden = !owns || !room || !client.teams; teams.hidden = over || !client.teams; teamsKey.hidden = !owns || client.teams === null; teamsKey.textContent = client.teams ? $t('Takımları dağıt') : $t('Takımları kur: mavi ve kırmızı');
    teamKeys.forEach((b, i) => { const t = `${TEAM_TEXT[TEAMS[i]].long()} (${client.players.filter((p) => p.team === TEAMS[i]).length})`; if (b.textContent !== t) b.textContent = t; b.setAttribute('aria-pressed', String(self()?.team === TEAMS[i])); });
    const inside = client.link === 'on' ? String(n) : '!'; if (count.textContent !== inside) count.textContent = inside; reveal.classList.toggle('gko-onme', !!onMe);
    const label = [$t('Oda durumunu aç'), client.link === 'on' ? `${n}/${MAX_PLAYERS}` : pillText.textContent, myTeam && TEAM_TEXT[myTeam].long(), onMe && $t`Sana kilitlenen: ${onMe}.`].filter(Boolean).join(', '); if (reveal.getAttribute('aria-label') !== label) reveal.setAttribute('aria-label', label);
    const on = client.link === 'on'; for (const b of [addBot, teamsKey, ...teamKeys, ...botKeys]) b.disabled = !on;
    if (over) { noteText.textContent = `${whyText(told)} ${$t('Uçuşun tek başına sürüyor.')}`; }
    const people = n - client.players.filter((p) => p.bot).length;
    const more = over ? '' : [onMe && $t`Sana kilitlenen: ${onMe}.`, after && $t`Peşinde: ${after}.`, !reachable() ? $t('Bu sayfa yalnız bu bilgisayarda açılıyor. Link başka bir cihazda çalışmaz.') : people < 2 && !roomsAt() && `${homeOnly()} ${$t('Açılmazsa VPN’i kapat, bu bilgisayarın güvenlik duvarında izin ver.')}`, client.locked && people < 2 && $t('Oda şifreli: arkadaşlarına şifreyi de söyle.'), others.size && state.def.spec.category === 'helicopter' && $t('Helikopterle kimsenin yanına ışınlanamazsın.')].filter(Boolean).join(' ');
    if (warn.textContent !== more) warn.textContent = more;
    seat();
    if (!open) return;
    const h = (state.view.heading || 0);
    for (const o of others.values()) {
      const p = o.player, t = o.track.newest, found = clear(o);
      o.what.textContent = [p.team && TEAM_TEXT[p.team].short(), p.bot ? 'Bot' : MODE_TEXT[p.mode].short(), !p.here ? $t('bağlantısı koptu') : !t ? $t('yükleniyor') : t.flags & FLAG.away ? $t('beklemede') : o.track.link !== 'live' ? $t('bağlantısı zayıf') : found ? far(o.d) : '', o.by && `◎ ${o.by}`, p.here && !p.bot && o.ms !== undefined ? `${Math.max(1, Math.round(o.ms))} ms` : ''].filter(Boolean).join(' · ');
      o.arrow.textContent = found ? '↑' : '';
      if (found) o.arrow.style.transform = `rotate(${Math.atan2(o.pose.pos.x - state.view.position.x, state.view.position.z - o.pose.pos.z) * 180 / Math.PI - h}deg)`;
      o.lock.style.display = isTarget(p) ? '' : 'none'; const mineOn = self()?.mark === p.slot; if (o.mineOn !== mineOn) { o.mineOn = mineOn; o.lock.setAttribute('aria-pressed', String(mineOn)); o.lock.textContent = mineOn ? $t('Bırak') : $t('Kilitlen'); }
      o.out.style.display = client.owner === client.slot ? '' : 'none';
      o.move.style.display = client.teams && client.owner === client.slot ? '' : 'none';
      for (const b of [o.lock, o.out, o.move]) b.disabled = !on;
      o.go.style.display = found && airborne(o) && state.def.spec.category !== 'helicopter' ? '' : 'none';
    }
  }

  /** The box stands clear of the lesson card (in the cockpit both are at the upper left) and of the speed scale. */
  function seat() {
    const inside = view() === 'cockpit';
    box.style.top = '';
    if (inside) {
      const at = box.getBoundingClientRect(), top0 = hud.element.getBoundingClientRect().top;
      let low = at.top;
      const cards = [...hud.element.querySelectorAll('.gkt-card, .gkt-kc, .gkt-hint')].map((e) => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].top - b[1].top);   // (from the top down: clear of the lesson card it may lie on the hint below)
      for (const [e, r] of cards) if (r.height && r.left < at.right && r.right > at.left && r.top < low + at.height && r.bottom > low && getComputedStyle(e).visibility !== 'hidden') low = r.bottom + 8;
      if (low > at.top) box.style.top = `${Math.round(low - top0)}px`;
    }
    const strip = inside && hud.element.querySelector('.gkh-strip'), s = strip && strip.getBoundingClientRect();
    roof = s && s.height ? s.bottom - hud.element.getBoundingClientRect().top + 4 : 0;
    if (!open) return;
    const p = head.getBoundingClientRect(), H = innerHeight;
    let left = p.left;
    // (what it would cover: it ends above the small map where that leaves it room, and stands to the right of the scale)
    let height = Math.min(panel.scrollHeight + 2, H - p.bottom - 14);
    const map = !inside && hud.element.querySelector('.gkh-map')?.getBoundingClientRect(), most = map && map.width ? map.top - p.bottom - 14 : 0;
    if (most > 240) height = Math.min(height, most);
    if (!inside) for (const e of hud.element.querySelectorAll('.gkh-tape, .gkh-map')) { const q = e.getBoundingClientRect(); if (q.width && q.left < p.left + 60 && q.top < p.bottom + 6 + height) left = Math.max(left, q.right + 8); }
    panel.style.left = `${Math.round(left - p.left)}px`; panel.style.maxHeight = `${Math.round(most > 240 ? most : H - p.bottom - 14)}px`;
  }
  /** The nearest names keep their place; one that would lie on another steps up, and is left out when there is no room. */
  function stack(dt, H) {
    const taken = [], ROW = touch() ? 18 : 24;
    for (const o of order) {
      if (!o.up) { o.lift = null; continue; }
      let row = 0;
      const hit = () => taken.some((q) => Math.abs(q.x - o.x) < (q.w + o.w) / 2 && (Math.abs(q.y - (o.y - row * ROW)) < ROW - 2 || (o.y - row * ROW > q.y && o.y - row * ROW < q.y + q.tall)));      // (nor on the nearer aircraft itself)
      while (row < ROWS && hit()) row++;
      if (row === ROWS || o.y - row * ROW - ROW < roof) { o.up = false; o.lift = null; continue; }
      taken.push({ x: o.x, y: o.y - row * ROW, w: o.w, tall: Math.min(60, 4.5 * H / o.d) });
      o.lift = o.lift == null ? row * ROW : o.lift + (row * ROW - o.lift) * Math.min(1, dt * 9);
      o.tag.style.transform = `translate(${o.x.toFixed(1)}px,${(o.y - o.lift).toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const o of order) if (o.up !== o.shown) { o.shown = o.up; o.tag.style.display = o.up ? '' : 'none'; }
  }

  const combat = client.combat ? createCombat({ client, state, root, self, others, scene, camera, canvas, quality, audio, hud, navMap, restart: id => {
    const r = spawns.find(s => s.id === id && s.airport && !s.altitude && !s.gate);
    if (r) place({ x: r.x, z: r.z, heading: r.heading, altitude: undefined }); else restart();
  }, webgl, view, panel: () => open }) : null;
  const online = {
    combat,
    client, crafts, others, root, moving: false,
    down: () => client.link !== 'over' && self()?.hp === 0,
    waiting: () => client.link !== 'over' && (self()?.hp === 0 || !!self()?.runway || !!self()?.protectedMs),
    begin() { flying = true; sendStrip(); if (client.link === 'over') alone(); else if (client.players.length < 2 && !open && !closed && !touch()) toggle(); },      // (nobody else is here yet: the invitation is what comes next)
    start(s) {
      const k = client.slot;
      if (k <= 0 || s.gate) return s;
      const sin = Math.sin(s.heading), cos = Math.cos(s.heading), air = !!s.altitude;
      const ahead = air ? -40 * k : 60 * k, side = air ? (k % 2 ? 1 : -1) * 70 * Math.ceil(k / 2) : 0;       // (on a runway: in a row down the line)
      return { ...s, x: s.x + sin * ahead + cos * side, z: s.z - cos * ahead + sin * side };
    },
    restarted() { combat?.release(); nextEpoch(); jumpedAt = panelAt; },
    fly(dt, at) {
      if (clock.step(dt, at, state.paused || state.halted || state.view.crashed)) nextEpoch();
      mine.t = clock.t;
      if (!flying || state.simHost.resetting || at < due - 0.002) return;
      due = Math.max(due, at - 1 / SEND_HZ) + 1 / SEND_HZ;      // (60 a second on a display of 90, 120 or 144 too, not every second picture)
      mine.count = sent++ & 255;
      send(state.paused || state.halted);
    },
    /** paced: the game draws fewer pictures on purpose (parked, paused, a steady cruise). */
    show(at, dt, paced = false) {
      const own = state.view.position, W = canvas.clientWidth, H = canvas.clientHeight, list = [];
      camera.updateMatrixWorld(); online.moving = false;
      for (const [slot, o] of others) {
        const s = o.track.newest;
        o.seen = o.player.hp !== 0 && !o.player.protectedMs && !!s && o.track.sample(at, o.pose) && o.track.link !== 'lost' && o.player.here;
        if (o.seen) {
          o.d = o.pose.pos.distanceTo(own);
          if (!isTarget(o.player) && o.d > GHOST_NEAR) o.seen = false;
        }
        if (o.seen) { online.moving ||= o.d < WATCHED && !(s.flags & (FLAG.away | FLAG.crashed)) && (o.pose.vel.lengthSq() > 0.25 || s.rotor > 0.05); list.push({ aircraft: o.player.aircraft, slot, pos: o.pose.pos, quat: o.pose.quat, armed: o.player.mode === 'armed', stores: o.stores, flags: s.flags, gear: s.gear, burner: s.burner, throttle: s.throttle, rotor: s.rotor }); }
        let up = false;
        if (o.seen && o.d < (isTarget(o.player) ? LABEL_FAR : GHOST_NEAR)) {
          const kit = crafts.kits.get(o.player.aircraft);
          v.copy(o.pose.pos); v.y += (kit ? kit.top : 3) + 2;
          v.applyMatrix4(camera.matrixWorldInverse);
          if (v.z < -1) {
            v.applyMatrix4(camera.projectionMatrix);
            up = Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
            o.x = (v.x + 1) / 2 * W; o.y = (1 - v.y) / 2 * H - 10;
          }
        }
        o.up = up;
      }
      if (at - panelAt > 0.25 || at < panelAt || order.length !== others.size) {
        order = [...others.values()].sort((a, b) => a.d - b.d);
        for (const o of order) {      // (somebody pressed "fly there" with this player's name)
          const near = o.seen && isTarget(o.player) && o.d < 1000;
          if (near && o.was > 4000 && at - jumpedAt > 3) say($t`${o.player.name} yanına geldi`);
          if (o.seen) o.was = o.d;
        }
        for (const o of order) { const t = isTarget(o.player) ? far(o.d) : ''; if (o.tagText !== t) { o.tagFar.textContent = o.tagText = t; const long = o.player.name.length + t.length + (o.tagMark.textContent.length); o.w = (touch() ? 14 + 5.9 * long : 20 + 7.4 * long) + (o.player.team ? 21 : 0); } }
      }
      report.frame(at, paced);
      if (flying && helloAt !== Infinity) {      // (a little later: the flight's own greeting comes first)
        helloAt ??= at + 5;
        if (at > helloAt) { helloAt = Infinity; if (client.link === 'on') { if (myTeam) say($t`Takımın: ${TEAM_TEXT[myTeam].long()}`); else if (closed && client.players.length < 2) say($t('Davet linki sol üstteki küçük düğmede.')); } }
      }
      if (flying && client.link === 'on' && client.owner === client.slot && needsGround) { const c = middle(), m = c && ground.tick(c.x, c.z, at, Math.hypot(c.x - own.x, c.z - own.z) > 5000); if (m && !client.ground(m)) ground.again(); }
      if (flying) combat?.show(dt, list);
      stack(dt, H);
      crafts.update(dt, list, camera, own, H, !flying);
      const away = navMap.isOpen || hud.mode === 'off';      // (the big map lies over the flight; H clears the picture)
      if (under !== away) { under = away; for (const e of [root, tags]) e.classList.toggle('gko-under', away); }
      if (at - panelAt > 0.25 || at < panelAt) {
        panelAt = at; panelNow();
      }
    },
    dispose() {
      document.removeEventListener('visibilitychange', onHide); beforeGoing.delete(onLeave);
      hud.element.classList.remove('gko-flight','gko-down'); combat?.dispose(); client.leave(); navMap.setOthers(null); root.remove(); tags.remove(); crafts.dispose();
    },
  };
  return online;
}
