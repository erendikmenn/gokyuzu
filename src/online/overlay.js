// In-flight room controls live outside the simulation. Update dynamic text
// only on network events, and the roster ranges only while it is open.
import { AIRCRAFT } from '../aircraft/registry.js';
import { injectCSS } from '../ui/styles.js';
import { el } from '../ui/util.js';
import { CAP, PILOTS, SIGNALS } from './protocol.js';
import { shortName, seatColour, seatStatus, callsign, mountInvite, INVITE_CSS } from './invite.js';
import { markers, distance, hide, setText, MARKER_CSS } from './markers.js';

const CSS = `
.gko-flight{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:8;color:white;
  font:550 14px/1.3 var(--gk-sans);font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none}
.gko-flight *{box-sizing:border-box}
.gko-flight [hidden]{display:none !important}
.gko-flight button,.gko-flight input{pointer-events:auto;touch-action:manipulation}
.gko-flight button{font:650 13px/1.2 var(--gk-sans);border-radius:9px;background:#1e344b;
  padding:8px 10px;color:#edf7ff;cursor:pointer;border:1px solid #91b7c745;min-height:36px}
.gko-flight button:not(:disabled):hover{background:#2b4964;border-color:#82cbd6}
.gko-flight button:disabled{opacity:.6;cursor:default}
.gko-flight button:focus-visible,.gko-flight input:focus-visible{outline:2px solid #b0fff0;outline-offset:2px}
.gko-flight button.gko-chip{position:absolute;left:max(14px,env(safe-area-inset-left));top:clamp(105px,12.5vh,160px);
  background:#071a2aeb;display:flex;align-items:center;gap:8px;border-radius:20px;
  border-color:#86d4cf80;box-shadow:0 3px 13px #0002;padding:8px 12px;z-index:2}
.gko-flight.gko-deck .gko-chip{top:16px}
.gko-chip svg{width:18px;height:18px;color:#81f6d3}
.gko-chip small{color:#82efd7;font:650 11px var(--gk-mono)}
.gko-chip[data-retry] small{color:#ffbf89}
.gko-flight .gko-drawer{position:absolute;left:max(14px,env(safe-area-inset-left));top:clamp(147px,calc(12.5vh + 43px),203px);
  width:min(375px,95vw);max-height:calc(100% - 220px);padding:14px;display:grid;gap:12px;
  background:#0c1929fa;pointer-events:auto;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  border:1px solid #91b7c75e;border-radius:16px;box-shadow:0 18px 50px #02061975;z-index:3}
.gko-flight.gko-deck .gko-drawer{top:60px;max-height:calc(100% - 82px)}
.gko-drawer h3{font-size:20px;letter-spacing:-.5px;font-weight:750;margin:0}
.gko-drawer header{display:flex;align-items:center;justify-content:space-between;gap:10px}
.gko-flight .gko-close{border-radius:50%;font-size:22px;padding:2px;min-width:36px}
.gko-flight .gko-leave{color:#ffc4a3;background:#402820;border-color:#b781654f}
.gko-roster{display:grid;gap:5px}
.gko-roster>div{display:flex;align-items:center;gap:6px;padding:4px 0;min-height:31px;border-bottom:1px solid #8aa9b622}
.gko-roster b{font-size:13px}
.gko-roster small{color:#c3d7e8;font:550 11px var(--gk-mono)}
.gko-roster span{margin-left:auto;font-size:12px}
.gko-roster button{padding:6px 8px;color:#9bf6df;font-size:12px}
.gko-say{display:grid;grid-template-columns:repeat(2,1fr);gap:5px}
.gko-echo{position:absolute;left:max(14px,env(safe-area-inset-left));top:clamp(147px,calc(12.5vh + 43px),203px);max-width:38%;
  border:1px solid #97bece88;background:#091b2ef0;border-radius:12px;padding:10px 15px;
  text-align:center;font-size:15px;box-shadow:0 4px 12px #0002}
.gko-alert{font-size:13px;color:#8df5dc}
.gko-flight.gko-deck .gko-echo{top:59px}
.gko-flight.gko-touch .gko-chip{top:var(--gkx-top,66px);left:calc(max(68px,8vw) + env(safe-area-inset-left));
  font-size:12px;min-height:37px;gap:5px;padding:6px 8px}
.gko-flight.gko-touch.gko-deck .gko-chip{left:calc(env(safe-area-inset-left) + 8px);max-width:clamp(90px,calc(50vw - 245px),186px);min-height:42px}
.gko-flight.gko-touch.gko-deck .gko-chip span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gko-flight.gko-touch.gko-deck .gko-chip svg{flex-shrink:0}
@media(max-width:816px){.gko-flight.gko-touch.gko-deck .gko-chip small{display:none}}
@media(max-width:735px){.gko-flight.gko-touch.gko-deck .gko-chip{flex-direction:column;gap:1px;min-width:74px;padding:3px 6px;font-size:10px}}
.gko-flight.gko-touch .gko-drawer{top:50%;left:50%;transform:translate(-50%,-50%);max-height:95%}
.gko-flight.gko-touch .gko-echo{font-size:13px;top:calc(var(--gkx-top,66px) + 42px);
  left:calc(max(68px,8vw) + env(safe-area-inset-left));max-width:35%;padding:8px 11px}
@media(max-width:730px) {
  .gko-flight.gko-touch .gko-chip small {display:none}
}
.gko-flight .gko-invite button svg{display:none}
.gko-flight .gko-invite button{padding:7px 8px}
${INVITE_CSS}
${MARKER_CSS}
@media(max-height:600px){
  .gko-flight .gko-drawer{padding:10px;gap:8px;max-height:94%;top:50%;transform:translateY(-50%)}
  .gko-flight.gko-deck .gko-drawer{max-height:94%;top:50%}
  .gko-flight .gko-roster>div{padding:2px 0}
  .gko-flight .gko-say{grid-template-columns:repeat(3,1fr)}
  .gko-flight .gko-say button{padding:5px;font-size:12px}
  .gko-flight .gko-close{min-height:32px}
}
`;

export function flightOverlay({ state, session, touch, fleet, regroup, leave }) {
  injectCSS('online-flight', CSS);
  const tag = session.setup.mode === 'tag';
  const root = el('div', 'gko-flight' + (touch ? ' gko-touch' : ''), state.hud.element);
  root.hidden = true;
  root.innerHTML = `
    <button class="gko-chip" aria-controls="gko-drawer" aria-label="Uçuş odası" aria-expanded="false" title="Uçuş odası (F2)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"
        aria-hidden="true"><circle cx="9" cy="8" r="3.6"/><path d="M2 20v-2q0-4 7-4t7 4v2M16 5a3 3 0 0 1 0 6m3 4q3 1 3 4"/></svg>
      <span></span><small></small>
    </button>
    <section class="gko-drawer" id="gko-drawer" aria-label="Uçuş odası" hidden>
      <header><h3>Uçuş odası</h3><button class="gko-close" aria-label="Kapat">×</button></header>
      <div class="gko-invite"></div>
      <div class="gko-roster"></div>
      <div class="gko-say" role="group" aria-label="Hazır mesajlar"></div>
      <div class="gko-alert" role="status" hidden></div>
      <button class="gko-leave">Odadan ayrıl</button>
    </section>
    <div class="gko-echo" role="status" hidden></div>`;
  const find = (s) => root.querySelector(s);
  const chip = find('.gko-chip'), drawer = find('.gko-drawer'), close = find('.gko-close');
  const count = find('.gko-chip span'), latency = find('.gko-chip small');
  const seats = find('.gko-roster'), speak = find('.gko-say');
  const notice = find('.gko-alert'), echo = find('.gko-echo');
  const marks = markers(root, touch, tag);
  let until = 0, sent = -Infinity, refresh = 0, deck = null;
  const reads = new Map();

  function tell(message) {
    const node = drawer.hidden ? echo : notice;
    hide(echo, true); hide(notice, true);
    setText(node, message);
    hide(node, false);
    until = performance.now() + 2800;
  }

  function toggle(open = drawer.hidden, focus = false) {
    hide(drawer, !open);
    chip.setAttribute('aria-expanded', String(open));
    if (open) { roster(); refresh = 0; }
    if (focus) (open ? close : chip).focus({ preventScroll: true });
  }
  function signal(i) {
    const now = performance.now();
    if (now - sent < 2000) return tell('Mesajlar arasında iki saniye bekle.');
    if (!session.online || !session.emit({ t: 'signal', id: i })) return tell('Bağlantı bekleniyor…');
    sent = now;
    toggle(false);
  }
  mountInvite(find('.gko-invite'), session, tell);
  chip.addEventListener('click', () => toggle());
  close.addEventListener('click', () => toggle(false));
  find('.gko-leave').addEventListener('click', leave);
  SIGNALS.forEach((message, i) => el('button', null, speak, message).addEventListener('click', () => signal(i)));

  function ping() {
    chip.toggleAttribute('data-retry', !session.online);
    setText(latency, session.online ? (session.latency == null ? '…' : (session.latency || '<1') + ' ms') : 'Bağlanıyor…');
  }
  function roster() {
    ping();
    setText(count, PILOTS[session.id] + ' · ' + session.pilots.length + '/' + CAP[session.setup.mode]);
    if (drawer.hidden) return;
    reads.clear();
    seats.replaceChildren();
    for (const p of session.pilots) {
      const row = el('div', null, seats);
      el('b', null, row, callsign(p.id, session.id)).style.color = seatColour(p.id);
      el('small', null, row, shortName(AIRCRAFT.find((a) => a.id === p.plane)));
      const status = el('span', null, row, seatStatus(p));
      if (!p.flying || !p.connected || p.away || p.id === session.id) continue;
      reads.set(p.id, status);
      if (tag) continue;
      const button = el('button', null, row, 'Yanına uç');
      button.setAttribute('aria-label', PILOTS[p.id] + ' adlı pilotun yanına uç');
      button.title = 'Uçuşu bu pilotun yakınında yeniden başlat';
      button.addEventListener('click', () => {
        const error = regroup(p.id);
        if (error) tell(error); else toggle(false);
      });
    }
  }

  function update(now, covered) {
    hide(root, covered);
    if (covered) return;
    const cockpit = state.cameraRig.view === 'cockpit';
    if (cockpit !== deck) { deck = cockpit; root.classList.toggle('gko-deck', cockpit); }
    if (until && now > until) { hide(notice, true); hide(echo, true); until = 0; }
    if (!drawer.hidden && now >= refresh) {
      for (const [id, label] of reads) {
        const d = fleet.seats[id]?.distance;
        setText(label, Number.isFinite(d) ? distance(d) : 'Uçuşta');
      }
      refresh = now + 250;
    }
    marks.update(fleet.seats, now, deck);
  }

  // Tab normally leaves the game. Within the panel it should move focus.
  // Preserve keyup for the flight controls, even when a panel just opened.
  function handleKey(e) {
    if (root.hidden || e.metaKey || e.ctrlKey || e.altKey) return false;
    const key = e.code;
    const inside = root.contains(e.target);
    if (key === 'Tab' && (!drawer.hidden || inside)) { e.stopImmediatePropagation(); return true; }
    if (inside && (key === 'Space' || key === 'Enter' || key === 'NumpadEnter')) {
      e.stopImmediatePropagation(); return true;
    }
    if (key === 'F2' || (key === 'Escape' && !drawer.hidden)) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type === 'keydown' && !e.repeat) toggle(drawer.hidden, drawer.hidden);
      return true;
    }
    return false;
  }
  // Clicking a control should not leave Space bound to that button.
  root.addEventListener('click', (e) => { if (e.detail > 0) e.target.closest('button')?.blur(); });
  return { root, toggle, update, ping, roster, tell, handleKey, get open() { return !drawer.hidden; },
    dispose() { marks.dispose(); root.remove(); } };
}
