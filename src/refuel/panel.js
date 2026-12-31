// The refuelling's place on the instruments: the call button that grows into a small card, the two buttons beside it
// (fly it yourself / hand it back, film view), the marker in the air, and for a player who flies himself the cues the
// director lights give: how far up, down, left, right, ahead or back, the speed to hold and the closing speed.
import { Vector3, Quaternion } from 'three';
import { injectCSS } from '../ui/styles.js';
import { $t, DECIMAL } from '../i18n/index.js';

const CSS = `
.gkrf { position:absolute; inset:0; pointer-events:none; font-family:var(--gk-sans,system-ui,sans-serif);
  color:#f5fbff; --rf-accent:#68dfec; --rf-safe:env(safe-area-inset-right,0px) }
.gkrf[hidden], .gkrf [hidden] { display:none!important }
.gkrf .rf-box { position:absolute; top:calc(250px * var(--ps,1)); right:calc(14px * var(--ps,1)); display:flex; flex-direction:row-reverse; align-items:flex-start; gap:7px }
.gkrf .rf-side { display:flex; flex-direction:column; align-items:stretch; gap:5px }
.gkrf button { position:relative; display:flex; align-items:center; gap:9px; border-radius:12px; padding:9px 11px;
  color:inherit; border:1px solid #a9def04f; background:linear-gradient(116deg,#122b3ce8,#071422eb);
  box-shadow:0 3px 12px #00102642,inset 0 1px #fff1; font:650 13px/1.3 var(--gk-sans,system-ui,sans-serif);
  pointer-events:auto; cursor:pointer; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent }
.gkrf button:hover, .gkrf button:focus-visible { border-color:var(--rf-accent); outline:none }
.gkrf button svg { flex:none; width:18px; height:18px; color:var(--rf-accent) }
.gkrf kbd { font:700 10.5px/1.45 var(--gk-mono,monospace); padding:1px 5px; border-radius:5px;
  color:#d8ebf6; background:#47607150; border:1px solid #dceaff36 }
.gkrf .rf-hit { display:none }
.gkrf.active .rf-main { padding:11px 12px 13px; min-width:214px; text-align:left; gap:10px; overflow:hidden }
.gkrf.active .rf-main svg { display:none }
.gkrf.active .rf-main .rf-hit { display:block; font-size:19px; font-weight:400; color:#d5e1ed; margin-left:auto }
.gkrf.active .rf-title { color:var(--rf-accent); font-size:11px; letter-spacing:.065em; font-variant-numeric:tabular-nums }
.gkrf .rf-detail { font-size:12px; font-weight:550; display:block; margin-top:3px; color:#edf7ff; font-variant-numeric:tabular-nums }
.gkrf .rf-meter { position:absolute; inset:auto 0 0; height:4px; background:#e0fcff19 }
.gkrf .rf-meter i { display:block; height:100%; background:var(--rf-accent); transform-origin:left }
.gkrf.locked { --rf-accent:#77ffd2 }
.gkrf.manual { --rf-accent:#ffd27a } .gkrf.manual.locked { --rf-accent:#77ffd2 }
.gkrf .rf-more { font-size:11.5px; padding:4px 8px; border-radius:9px; gap:7px } .gkrf .rf-more svg { width:15px; height:15px } .gkrf .rf-more kbd { margin-left:auto }
.gkrf .rf-pin { position:absolute; left:0; top:0; width:0; height:0; color:var(--rf-accent); will-change:transform }
.gkrf .rf-arrow { display:block; width:16px; height:16px; position:absolute; top:-8px; left:-8px;
  border:2px solid currentColor; box-shadow:0 0 4px #02182b, inset 0 0 3px #02182b; border-radius:50% }
.gkrf .rf-pin.lost .rf-arrow { border-radius:1px; border-left:0; border-bottom:0; width:13px; height:13px; background:#0a213455 }
.gkrf .rf-marker { position:absolute; top:-36px; left:0; transform:translateX(-50%);
  width:max-content; padding:3px 7px; background:#07182cd9; color:inherit; border:1px solid #70bfe761;
  border-radius:6px; font:700 11px/1.3 var(--gk-mono,monospace); letter-spacing:.02em; white-space:nowrap }
.gkrf .rf-pin.above .rf-marker { top:15px }
.gkrf .rf-guide { position:absolute; left:50%; bottom:21%; transform:translateX(-50%); display:flex; gap:6px; align-items:stretch; white-space:nowrap; font-variant-numeric:tabular-nums }
.gkrf .rf-guide span { min-width:88px; text-align:center; padding:6px 10px 7px; border-radius:10px; background:#07182cd4; border:1px solid #ffffff24; font:650 13px/1.25 var(--gk-sans,system-ui,sans-serif) }
.gkrf .rf-guide small { display:block; font:600 10px/1.3 var(--gk-sans,system-ui,sans-serif); letter-spacing:.05em; opacity:.68 }
.gkrf .rf-guide .want { border-color:#ffd27a9e; color:#ffdf9e } .gkrf .rf-guide .good { border-color:#77ffd27a; color:#a9ffe2 } .gkrf .rf-guide .bad { border-color:#ff8d7ab0; color:#ffb7a8 }
html.gk-touch .gkrf .rf-box, .gkrf.small .rf-box { gap:6px }
html.gk-touch .gkrf button, .gkrf.small button {
  --bs:var(--gkx-slot-s,44px); width:var(--bs); min-width:0; height:var(--bs); padding:1px 2px; gap:2px;
  flex-direction:column; justify-content:center; border-radius:12px; text-align:center; font-size:9px; letter-spacing:.04em }
.gkrf.small .rf-box { top:calc(env(safe-area-inset-top,0px) + 62px); right:calc(var(--rf-safe) + 74px) }
html.gk-touch .gkrf .rf-box { position:static; display:block } html.gk-touch .gkrf .rf-side { display:contents }
html.gk-touch .gkrf button { position:absolute; left:var(--rf-left); top:var(--rf-top) }
html.gk-touch .gkrf kbd, .gkrf.small kbd { display:none }
html.gk-touch .gkrf.active .rf-main, .gkrf.small.active .rf-main { padding:3px 1px 5px; min-width:0; text-align:center; gap:0 }
html.gk-touch .gkrf.active .rf-main .rf-hit, .gkrf.small.active .rf-main .rf-hit { display:none }
html.gk-touch .gkrf.active .rf-title, .gkrf.small.active .rf-title { font-size:8.5px; letter-spacing:0 }
html.gk-touch .gkrf.active .rf-detail, .gkrf.small.active .rf-detail { font-size:10px; margin-top:1px }
html.gk-touch .gkrf .rf-more, .gkrf.small .rf-more { font-size:8.5px; padding:1px 2px; line-height:1.15 }
html.gk-touch .gkrf .rf-marker { font-size:10px }
html.gk-touch .gkrf .rf-guide { bottom:calc(60px + env(safe-area-inset-bottom,0px)); gap:4px } html.gk-touch .gkrf .rf-guide span { min-width:62px; padding:4px 6px; font-size:11px } html.gk-touch .gkrf .rf-guide small { font-size:8px }
`;
const PUMP = '<path d="M2 21h13M4 20V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15M7 7h3m-3 3h3m3 4h2a2 2 0 0 1 2 2v1a2 2 0 0 0 4 0V8l-4-4m1 2v3l3 2"/>';
const STICK = '<path d="M12 14V6m0 0a2 2 0 1 0 0-.1M5 20h14M7 20c0-4 2-6 5-6s5 2 5 6"/>', FILM = '<path d="M3 6h18v12H3zM7 6v12M17 6v12M3 10h4m10 0h4M3 14h4m10 0h4"/>';
const svg = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${d}</svg>`;

export const formatDistance = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1).replace('.', DECIMAL) + ' km');
const one = (x) => x.toFixed(1).replace('.', DECIMAL);
const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };

/** Its element, empty and hidden. */
function shell(keys) {
  injectCSS('refuel', CSS);
  const root = document.createElement('div');
  root.className = 'gkrf'; root.hidden = true;
  root.innerHTML = `
    <div class="rf-box">
      <button type="button" class="rf-main" data-qa="refuel">${svg(PUMP)}<span><span class="rf-title"></span><span class="rf-detail" hidden></span></span>
        <kbd>${keys.call}</kbd><span aria-hidden="true" class="rf-hit">×</span><span aria-hidden="true" class="rf-meter" hidden><i></i></span></button>
      <div class="rf-side"><button type="button" class="rf-more" data-qa="refuel-pilot" hidden>${svg(STICK)}<span></span><kbd>${keys.pilot}</kbd></button>
      <button type="button" class="rf-more" data-qa="refuel-cine" hidden>${svg(FILM)}<span>${$t('Sinematik')}</span><kbd>${keys.film}</kbd></button></div>
    </div>
    <div class="rf-guide" hidden><span></span><span></span><span></span><span></span></div>
    <div class="rf-pin" hidden><i class="rf-arrow"></i><span class="rf-marker"></span></div>`;
  return root;
}

/** What it shows from the call to the contact, all at once: the button, the card with its two, the cues, the marker in sight and at the rim of the
 *  picture. For ui/page-rehearsal.js: nothing is behind the buttons. */
export function panelSample() {
  const call = shell({ call: 'F2', pilot: 'F3', film: 'F4' }), card = shell({ call: 'F2', pilot: 'F3', film: 'F4' });
  const set = (root, name, text) => { root.querySelector(name).textContent = text; };
  call.hidden = false; set(call, '.rf-title', $t('İkmal iste'));
  card.className = 'gkrf active manual';
  for (const e of [card, ...card.querySelectorAll('[hidden]')]) e.hidden = false;
  set(card, '.rf-title', $t('GÖK-01 · 14,5 km')); set(card, '.rf-detail', $t('Arkasına geç · 310 kt koru')); set(card, '[data-qa="refuel-pilot"] span', $t('Otomatik')); set(card, '.rf-marker', $t('GÖK-01 · 14,5 km'));
  card.querySelector('.rf-meter i').style.transform = 'scaleX(.4)';
  for (const [k, e] of [...card.querySelector('.rf-guide').children].entries()) { e.className = ['want', 'good', 'bad', 'want'][k]; e.innerHTML = `<small>${$t('YÜKSEKLİK')}</small><b>${$t('▲ Yukarı 12 m')}</b>`; }
  const pin = card.querySelector('.rf-pin'), rim = pin.cloneNode(true);
  pin.style.transform = 'translate3d(300px,300px,0)';
  rim.className = 'rf-pin lost'; rim.style.transform = 'translate3d(90px,400px,0)'; rim.firstChild.style.transform = 'rotate(.6rad)';
  card.append(rim);
  return [call, card];
}

/** act: { call, pilot, film } button handlers; keys: their keys. */
export function createPanel(hud, act, keys) {
  const root = shell(keys);
  const el = (name) => root.querySelector(name);
  const main = el('.rf-main'), pilot = el('[data-qa="refuel-pilot"]'), film = el('[data-qa="refuel-cine"]');
  const title = el('.rf-title'), detail = el('.rf-detail'), pilotText = pilot.querySelector('span');
  const track = el('.rf-meter'), bar = el('.rf-meter i'), pin = el('.rf-pin'), arrow = el('.rf-arrow'), label = el('.rf-marker');
  const guide = el('.rf-guide'), cells = [...guide.children].map((c) => { c.innerHTML = '<small></small><b></b>'; return { root: c, head: c.firstChild, text: c.lastChild, tone: '' }; });
  hud.mountLayer(root);
  for (const [b, fn] of [[main, act.call], [pilot, act.pilot], [film, act.film]]) {
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); fn(); });
  }
  const target = new Vector3(), inverse = new Quaternion();
  let small = false, touch = false, nextLayout = 0, state = '';

  /** Touch screens: each button takes a free cell beside the AP button's row, clear of everything else on the glass. */
  function placeTouch(tab) {
    const ap = document.querySelector('.gkx-btn[data-id="ap"]')?.getBoundingClientRect();
    if (!ap?.width) return;
    const w = ap.width, gap = Math.round(Math.max(5, w * 0.14));
    const tape = document.querySelectorAll('.gkh-tape')[1]?.getBoundingClientRect();
    const hits = [tab, ...Array.from(document.querySelectorAll('.gkx-btn,.gkh-tape,.gka-chip,.gkt-card,.gkx-thr,.gkh-fma.on'), (e) => e.getBoundingClientRect())].filter((r) => r && r.width > 0);
    const free = (x, y) => x > 1 && y > 0 && x + w < innerWidth && y + w < innerHeight && hits.every((r) => r.right + 2 <= x || r.left - 2 >= x + w || r.bottom + 2 <= y || r.top - 2 >= y + w);
    const cells = [];
    for (let n = 1; n <= 6; n++) { const x = ap.left - n * (w + gap); if (x <= innerWidth / 2) break; cells.push([x, ap.top]); }
    const x0 = (tape?.width ? tape.left : ap.left - w) - gap - w;
    for (let n = 1; n <= 3; n++) for (let k = 0; k < 3; k++) cells.push([x0 - k * (w + gap), ap.top + n * (w + gap)]);
    for (const b of [main, pilot, film]) {
      if (b.hidden) continue;
      const [x, y] = cells.find((c) => free(...c)) || cells[0];
      hits.push({ left: x, right: x + w, top: y, bottom: y + w, width: w });
      const at = Math.round(x) + '/' + Math.round(y);
      if (b.dataset.at === at) continue;
      b.dataset.at = at;
      b.style.setProperty('--rf-left', Math.round(x) + 'px'); b.style.setProperty('--rf-top', Math.round(y) + 'px');
    }
  }
  function layout() {
    const now = performance.now();
    if (now < nextLayout) return;
    nextLayout = now + 650;
    touch = document.documentElement.classList.contains('gk-touch');
    small = touch || innerWidth < 700 || innerHeight < 480;
    root.classList.toggle('small', small);
    const tab = document.querySelector('.gkf-tab')?.getBoundingClientRect(), box = el('.rf-box');
    if (touch) return placeTouch(tab);
    if (tab?.width > 0 && !small) box.style.top = Math.round(tab.bottom + 9) + 'px'; else box.style.removeProperty('top');
  }
  function aim(p, text, camera) {
    target.copy(p).sub(camera.position).applyQuaternion(inverse.copy(camera.quaternion).invert());
    const behind = target.z >= 0;
    if (behind) target.z = -Math.max(1, Math.abs(target.z));
    target.applyMatrix4(camera.projectionMatrix);
    let x = target.x * innerWidth / 2, y = -target.y * innerHeight / 2;
    if (!Number.isFinite(x + y)) { pin.hidden = true; return; }
    if (behind && Math.abs(x) < 2) x = 1;
    const w = Math.max(1, innerWidth / 2 - (small ? 96 : 82)), h = Math.max(1, innerHeight / 2 - (small ? 91 : 105));
    const edge = Math.max(Math.abs(x) / w, Math.abs(y) / h, 0.0001), lost = behind || edge > 1;
    if (lost) { x /= edge; y /= edge; }
    pin.hidden = false;
    pin.classList.toggle('lost', lost);
    pin.classList.toggle('above', y < -h + 32);
    pin.style.transform = `translate3d(${Math.round(x + innerWidth / 2)}px,${Math.round(y + innerHeight / 2)}px,0)`;
    arrow.style.transform = lost ? `rotate(${Math.atan2(y, x) + Math.PI / 4}rad)` : '';
    write(label, text);
  }
  function cell(i, head, text, tone) {
    const c = cells[i];
    write(c.head, head); write(c.text, text);
    if (c.tone !== tone) { c.tone = tone; c.root.className = tone; }
  }
  /** g: { up, right, forward } in metres to go, kt (indicated now), hold (kt), closing (m/s), near. */
  function cues(g) {
    const ok = g.near ? 0.8 : 3, say = (v, plus, minus) => (Math.abs(v) < ok ? [$t('TAMAM'), 'good'] : [`${v > 0 ? plus : minus} ${Math.abs(v) < 10 ? one(Math.abs(v)) : Math.round(Math.abs(v))} m`, 'want']);
    const [u, ut] = say(g.up, $t('▲ Yukarı'), $t('▼ Aşağı')), [r, rt] = say(g.right, $t('▶ Sağa'), $t('◀ Sola')), [f, ft] = say(g.forward, $t('İleri'), $t('Geri'));
    cell(0, $t('YÜKSEKLİK'), u, ut); cell(1, $t('YANAL'), r, rt); cell(2, $t('MESAFE'), f, ft);
    const fast = g.closing > Math.max(1.6, g.forward * 0.14);
    cell(3, g.near ? $t`KAPANMA ${one(g.closing)} m/s` : $t`${g.hold} KT KORU`, `${Math.round(g.kt)} kt`, fast ? 'bad' : Math.abs(g.kt - g.hold) < 6 ? 'good' : 'want');
  }

  /**
   * s: null (only the call button) or { title, text, short: [title, text] for small screens, level 0…1, latched, manual,
   * pilot: the second button's text or '', film: show the third, pin: { at, text } or null, guide or null }.
   */
  function update(s, visible, camera, practice) {
    if (root.hidden === visible) { root.hidden = !visible; nextLayout = 0; }
    if (!visible) return;
    const key = s ? `${s.manual}${!!s.latched}${s.pilot}${s.film}${small}` : `call${small}${practice}`;
    if (key !== state) {
      state = key; nextLayout = 0;
      root.classList.toggle('active', !!s); root.classList.toggle('manual', !!s?.manual); root.classList.toggle('locked', !!s?.latched);
      detail.hidden = track.hidden = !s;
      pilot.hidden = !s?.pilot; film.hidden = !s?.film;
      main.setAttribute('aria-label', s ? $t('İkmali bitir') : $t('Havada ikmal iste'));
      main.title = s ? $t('İkmali bitir') : $t`GÖK-01 çağır · ${keys.call} · ${practice ? $t('İkmal provası') : $t('İkmal sonrası skor kaydedilmez')}`;
    }
    layout();
    if (!s) { write(title, small ? $t('İKMAL') : $t('İkmal iste')); pin.hidden = guide.hidden = true; return; }
    bar.style.transform = `scaleX(${(s.level || 0).toFixed(4)})`;
    write(title, small ? s.short[0] : s.title); write(detail, small ? s.short[1] : s.text);
    if (s.pilot) write(pilotText, s.pilot);
    guide.hidden = !s.guide;
    if (s.guide) cues(s.guide);
    if (s.pin) aim(s.pin.at, s.pin.text, camera); else pin.hidden = true;
  }
  return { update, root };
}
