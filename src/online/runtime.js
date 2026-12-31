// An online flight, on the page's side of the game: sends where the player's aircraft is, draws the others, and keeps the
// room's panel (who is here, how far, what each one chose). main.js calls it; it never makes a frame wait for the network.
//
//   online = createOnline({ client, state, … })
//   online.begin()            the flight shows: from now on the others see it
//   online.fly(dt, gone, at)  after the aircraft was moved by dt of the `gone` seconds since the last time; at = the frame's own
//                             time, s (requestAnimationFrame's clock)
//   online.show(at, dt)       after the camera was moved
//   online.start(spawn)       the spawn, moved aside for this player's place in the room
//   online.restarted()        the aircraft was put somewhere else
//
// The others move on the frame's clock like everything else in the picture: read by performance.now() inside the frame, an
// aircraft in formation would shake by what each frame's own work differs (2 ms are half a metre at 250 m/s).
import * as THREE from 'three';
import { $t, DECIMAL } from '../i18n/index.js';
import { beforeGoing } from '../core/leave.js';
import { injectCSS } from '../ui/styles.js';
import { el } from '../ui/util.js';
import { createCrafts } from './crafts.js';
import { createTrack } from './track.js';
import { inviteUrl } from './where.js';
import { FLAG, MAX_PLAYERS, SEND_HZ, isTarget } from './protocol.js';
import { MODE_TEXT, copyText, modeButtons, shortName, whyText } from './words.js';

const CSS = `
.gko{position:absolute;inset:0;pointer-events:none;font:600 12px/1.25 var(--gk-sans);color:#f1f6fb}
.gko button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;touch-action:manipulation}
.gko button:focus-visible{outline:2px solid #fff;outline-offset:1px}
.gko-tag{position:absolute;left:0;top:0;white-space:nowrap;padding:2px 7px;border-radius:7px;background:rgba(6,14,24,.62);will-change:transform}
.gko-tag b{font-weight:750}.gko-tag i{font-style:normal;color:#b9cadb;margin-left:5px}
.gko-tag[data-mode=ghost]{color:#cfd6ff}.gko-tag[data-mode=armed]{color:#ffd2b3}
.gko-box{position:absolute;left:calc(18px*var(--ps,1));top:calc(132px*var(--ps,1));pointer-events:auto;width:max-content;max-width:min(300px,80vw)}
.gkh-touch .gko-box{left:calc(env(safe-area-inset-left,0px) + 52px);top:calc(env(safe-area-inset-top,0px) + 64px)}
.gko-pill{display:flex;align-items:center;gap:7px;padding:7px 11px;border-radius:10px;background:rgba(10,20,34,.78)!important;border:1px solid rgba(255,255,255,.16)!important}
.gko-pill::before{content:"";width:8px;height:8px;border-radius:50%;background:#4be37a}
.gko[data-link=off] .gko-pill::before{background:#ffb648}.gko[data-link=over] .gko-pill::before{background:#ff6259}
.gko-pill small{color:#a9bccd;font:600 11px var(--gk-mono)}
.gko-panel{margin-top:6px;padding:10px 11px;border-radius:12px;background:rgba(9,18,31,.9);border:1px solid rgba(255,255,255,.14);display:grid;gap:9px;max-height:calc(100dvh - 190px*var(--ps,1));overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.gko-panel[hidden],.gko.gko-under{display:none}
.gko-row{display:grid;grid-template-columns:auto 1fr auto;gap:2px 8px;align-items:center}
.gko-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gko-row small{grid-column:2;color:#a9bccd;font-weight:550}
.gko-row em{font-style:normal;display:inline-block;width:14px;text-align:center;color:#71eddf}
.gko-row button{grid-row:1/3;grid-column:3;padding:6px 8px;border-radius:8px;background:#1d3348}
.gko-people{display:grid;gap:8px}
.gko-modes{display:flex;gap:5px}
.gko-modes button{flex:1;padding:7px 8px;border-radius:8px;background:#142232;border:1px solid #2d4054}
.gko-modes button[aria-pressed=true]{background:#38251f;border-color:#ff9568;color:#ffbe99}
.gko-note{color:#b9cadb;font-weight:500}
.gko-invite{padding:9px;border-radius:9px;background:linear-gradient(105deg,#ff7143,#ffae57)!important;color:#111924!important;font-weight:750!important}
`;
const LABEL_FAR = 60000, GHOST_NEAR = 5000;      // m: a ghost's name shows only to those who see it anyway
const v = new THREE.Vector3(), ZERO = new THREE.Vector3();
const far = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', DECIMAL)} km`);

export function createOnline({ client, state, scene, camera, canvas, loader, compile, hud, navMap, quality, night, place, dress }) {
  const crafts = createCrafts({ scene, loader, compile, phone: quality.deviceClass === 'phone', night });
  const others = new Map();       // slot → { player, track, pose, tag, … }
  const mine = { slot: 0, epoch: Math.floor(Date.now() / 1000) & 255, flags: 0, t: 0, pos: null, vel: null, quat: null, gear: 1, burner: 0, throttle: 0, rotor: 0 };
  let flying = false, sentAt = -1, panelAt = -1, open = false, under = false, saidLink = client.link;

  // ---- the panel and the names over the aircraft
  injectCSS('online', CSS);
  const root = el('div', 'gko'), tags = el('div', '', root), box = el('div', 'gko-box', root);
  const pill = el('button', 'gko-pill', box); pill.type = 'button'; pill.setAttribute('aria-expanded', 'false');
  const pillText = el('span', '', pill), pillPing = el('small', '', pill);
  const panel = el('div', 'gko-panel', box); panel.hidden = true;
  const people = el('div', 'gko-people', panel);
  const modes = modeButtons(panel, 'gko-modes', (mode) => client.setMode(mode));
  const note = el('div', 'gko-note', panel);
  const invite = el('button', 'gko-invite', panel, $t('Davet linkini kopyala')); invite.type = 'button';
  invite.onclick = async () => {
    const url = inviteUrl({ room: client.room, map: state.choice.map, night });
    const ok = await copyText(url, panel);
    invite.textContent = ok ? $t('Link kopyalandı') : $t('Linki seçip kopyala');
    setTimeout(() => { invite.textContent = $t('Davet linkini kopyala'); }, 2500);
  };
  const toggle = () => { open = !open; panel.hidden = !open; pill.setAttribute('aria-expanded', String(open)); panelAt = -1; pill.blur(); };
  pill.onclick = toggle;
  // (a click here is no click on the picture, and a key pressed over the panel still flies)
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) box.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  for (const b of [invite, ...modes.buttons]) b.addEventListener('click', () => b.blur());
  hud.mountLayer(root);

  const self = () => client.players.find((p) => p.slot === client.slot);
  function people_() {
    const here = new Set();
    for (const p of client.players) {
      if (p.slot === client.slot) continue;
      here.add(p.slot);
      let o = others.get(p.slot);
      if (o && (o.player.name !== p.name || o.player.aircraft !== p.aircraft)) { drop(p.slot); o = null; }      // (somebody else in that place)
      if (!o) {
        others.set(p.slot, o = { player: p, track: createTrack(), pose: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }, seen: false, d: 0 });
        o.tag = el('div', 'gko-tag', tags); o.tag.style.display = 'none'; el('b', '', o.tag, p.name); o.tagFar = el('i', '', o.tag);
        o.row = el('div', 'gko-row', people); o.arrow = el('em', '', o.row); o.who = el('span', '', o.row); o.what = el('small', '', o.row);
        o.go = el('button', '', o.row, $t('Yanına git')); o.go.type = 'button'; o.go.onclick = () => { o.go.blur(); join(o); };
        crafts.want(p.aircraft);
      }
      o.player = p; o.tag.dataset.mode = p.mode;
      o.who.textContent = `${p.name} · ${shortName(p.aircraft)}`;
    }
    for (const slot of [...others.keys()]) if (!here.has(slot)) drop(slot);
    const me = self();
    if (me) {
      modes.show(me.mode);
      note.textContent = MODE_TEXT[me.mode].long();
      dress(me.mode === 'armed');
    }
    panelAt = -1; navMap.setOthers(others.size ? chart : null); hud.invalidateMinimap?.();
  }
  function drop(slot) { const o = others.get(slot); if (!o) return; o.tag.remove(); o.row.remove(); others.delete(slot); }

  const clear = (o) => o.seen && isTarget(o.player);
  /** Next to somebody who is in the air: behind and to the right of them, at their speed. */
  function join(o) {
    if (!clear(o) || !airborne(o) || !flying) return;
    const { pos, vel, quat } = o.pose, ahead = v.set(0, 0, -1).applyQuaternion(quat), h = Math.atan2(ahead.x, -ahead.z), own = state.def.spec.spawnSpeed;
    const side = 60 + 25 * client.slot, back = 120 + 40 * client.slot;
    const x = pos.x + Math.cos(h) * side - Math.sin(h) * back, z = pos.z + Math.sin(h) * side + Math.cos(h) * back;
    // no higher than this aircraft flies well, and as fast as the thin air there asks for
    const liner = state.def.spec.category === 'airliner', y = Math.max(Math.min(pos.y, liner ? 11000 : 14000), state.world.getGroundHeight(x, z) + 300), need = own * Math.exp(y / 18000);
    place({ x, z, heading: h, altitude: y, speed: Math.min(THREE.MathUtils.clamp(Math.hypot(vel.x, vel.z), need * 0.9, need * 1.4), liner ? 240 : 400) });
    if (open) toggle();      // (it lies over the stick on a phone)
    hud.showMessage($t`${o.player.name} yakınındasın`, 2000);
  }
  const airborne = (o) => o.track.newest && !(o.track.newest.flags & (FLAG.ground | FLAG.crashed));

  /** On the small and the big map: everybody who can be found, never a ghost. */
  function chart(c, PX, PY, big) {
    c.save(); c.font = '700 11px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    for (const o of others.values()) {
      if (!clear(o)) continue;
      const { pos, vel } = o.pose, x = PX(pos.x, pos.z), y = PY(pos.z, pos.x), gs = Math.hypot(vel.x, vel.z);
      const a = gs > 3 ? Math.atan2(PY(pos.z + vel.z, pos.x + vel.x) - y, PX(pos.x + vel.x, pos.z + vel.z) - x) : -Math.PI / 2, r = big ? 9 : 6;
      c.beginPath(); c.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); c.lineTo(x + r * Math.cos(a + 2.5), y + r * Math.sin(a + 2.5)); c.lineTo(x + r * Math.cos(a - 2.5), y + r * Math.sin(a - 2.5)); c.closePath();
      c.fillStyle = '#ffd25e'; c.strokeStyle = 'rgba(5,12,20,.9)'; c.lineWidth = 2; c.stroke(); c.fill();
      if (big) { c.strokeText(o.player.name, x + 12, y); c.fillText(o.player.name, x + 12, y); }
    }
    c.restore();
  }

  client.on('players', people_);
  client.on('states', (list) => { const now = performance.now() / 1000; for (const s of list) { const o = others.get(s.slot); if (o) o.track.push(s, now); } });
  client.on('refused', () => hud.showMessage($t('Biraz sonra yeniden değiştirebilirsin'), 1500));
  client.on('link', (link) => {
    root.dataset.link = link; panelAt = -1;
    if (link === saidLink) return;
    if (link === 'off') hud.showMessage($t('Odayla bağlantı koptu, yeniden bağlanılıyor. Uçuşun sürüyor.'), 4000);
    else if (link === 'on') hud.showMessage($t('Odaya yeniden bağlandın'), 2000);
    else if (client.why !== 'left') hud.showMessage(`${whyText(client.why)} ${$t('Uçuşun tek başına sürüyor.')}`, 6000);
    if (link === 'over') { for (const slot of [...others.keys()]) drop(slot); navMap.setOthers(null); }
    saidLink = link;
  });
  root.dataset.link = client.link;

  function send(away) {
    const f = state.view, vis = f.visual, e = vis.engines && vis.engines[0], l = vis.lights || {};
    mine.slot = client.slot; mine.pos = f.position; mine.quat = f.quaternion; mine.vel = away || f.crashed ? ZERO : f.velocity;
    mine.flags = (f.onGround && FLAG.ground) | (f.crashed && FLAG.crashed) | (away && FLAG.away) | (l.nav && FLAG.nav) | (l.strobe && FLAG.strobe) | (l.landing && FLAG.landing);
    mine.gear = vis.gear ?? 1; mine.burner = (e && e.afterburner) || 0; mine.throttle = (e && e.throttle) || 0; mine.rotor = (vis.rotor && vis.rotor.rpm) || 0;
    client.send(mine);
  }
  // (a hidden page draws no more frames: the last word before that)
  const onHide = () => { if (document.hidden && flying) { mine.t += 0.001; send(true); } };
  document.addEventListener('visibilitychange', onHide);
  const onLeave = () => client.leave();
  beforeGoing.add(onLeave);
  people_();

  function panelNow() {
    const n = client.players.length;
    pillText.textContent = client.link === 'on' ? $t`Online ${n}/${MAX_PLAYERS}` : client.link === 'off' ? $t('Bağlanıyor…') : $t('Oda kapandı');
    pillPing.textContent = client.link === 'on' && client.rtt !== null ? `${Math.max(1, Math.round(client.rtt))} ms` : '';
    if (!open) return;
    const h = (state.view.heading || 0);
    for (const o of others.values()) {
      const p = o.player, t = o.track.newest, found = clear(o);
      o.what.textContent = [MODE_TEXT[p.mode].short(), !p.here ? $t('bağlantısı koptu') : !t ? $t('yükleniyor') : t.flags & FLAG.away ? $t('beklemede') : o.track.link !== 'live' ? $t('bağlantısı zayıf') : found ? far(o.d) : ''].filter(Boolean).join(' · ');
      o.arrow.textContent = found ? '↑' : '';
      if (found) o.arrow.style.transform = `rotate(${Math.atan2(o.pose.pos.x - state.view.position.x, state.view.position.z - o.pose.pos.z) * 180 / Math.PI - h}deg)`;
      o.go.style.display = found && airborne(o) && state.def.spec.category !== 'helicopter' ? '' : 'none';
    }
  }

  const online = {
    client, crafts, others, root,
    begin() { flying = true; },
    start(s) {
      const k = client.slot;
      if (k <= 0 || s.gate) return s;
      const sin = Math.sin(s.heading), cos = Math.cos(s.heading), air = !!s.altitude;
      const ahead = air ? -40 * k : 60 * k, side = air ? (k % 2 ? 1 : -1) * 70 * Math.ceil(k / 2) : 0;       // (on a runway: in a row down the line)
      return { ...s, x: s.x + sin * ahead + cos * side, z: s.z - cos * ahead + sin * side };
    },
    restarted() { mine.epoch = (mine.epoch + 1) & 255; sentAt = -1; },
    fly(dt, gone, at) {
      // the record's clock is the flight's: a frame that took longer than the flight may move in one would be seen flying backwards
      const still = state.paused || state.halted || state.view.crashed;
      mine.t += still ? gone : dt;
      if (!still && gone - dt > 0.15) online.restarted();
      if (!flying || state.simHost.resetting || at - sentAt < 1 / SEND_HZ - 0.004) return;
      sentAt = at;
      send(state.paused || state.halted);
    },
    show(at, dt) {
      const own = state.view.position, W = canvas.clientWidth, H = canvas.clientHeight, list = [];
      camera.updateMatrixWorld();
      for (const [slot, o] of others) {
        const s = o.track.newest;
        o.seen = !!s && o.track.sample(at, o.pose) && o.track.link !== 'lost' && o.player.here;
        if (o.seen) { o.d = o.pose.pos.distanceTo(own); list.push({ aircraft: o.player.aircraft, slot, pos: o.pose.pos, quat: o.pose.quat, armed: o.player.mode === 'armed', flags: s.flags, gear: s.gear, burner: s.burner, throttle: s.throttle, rotor: s.rotor }); }
        let up = false;
        if (o.seen && o.d < (isTarget(o.player) ? LABEL_FAR : GHOST_NEAR)) {
          const kit = crafts.kits.get(o.player.aircraft);
          v.copy(o.pose.pos); v.y += (kit ? kit.top : 3) + 2;
          v.applyMatrix4(camera.matrixWorldInverse);
          if (v.z < -1) {
            v.applyMatrix4(camera.projectionMatrix);
            up = Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
            if (up) o.tag.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H - 10).toFixed(1)}px) translate(-50%,-100%)`;
          }
        }
        if (up !== o.up) { o.up = up; o.tag.style.display = up ? '' : 'none'; }
      }
      crafts.update(dt, list, camera, own, H);
      const away = navMap.isOpen || hud.mode === 'off';      // (the big map lies over the flight; H clears the picture)
      if (under !== away) root.classList.toggle('gko-under', under = away);
      if (at - panelAt > 0.25 || at < panelAt) {
        panelAt = at; panelNow();
        for (const o of others.values()) if (o.up) { const t = far(o.d); if (o.tagText !== t) o.tagFar.textContent = o.tagText = t; }
      }
    },
    dispose() {
      document.removeEventListener('visibilitychange', onHide); beforeGoing.delete(onLeave);
      client.leave(); navMap.setOthers(null); root.remove(); crafts.dispose();
    },
  };
  return online;
}
