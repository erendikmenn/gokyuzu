// The online window: opens a room from the menu, or enters the one an invitation (?oda=) names. The connection is made here,
// so that whatever is in the way (a full room, a name that cannot be used) is said where it can be put right.
//
//   openRoom({ map, spawnId, spawnName, aircraftId, aircraftName, night })   from the menu → the client, or null (closed)
//   enterRoom({ room, aircraftId, loader })                          → { aircraftId, spawnId, map, night, online: client }, or null
//   rejoin(room)                                             the same flight on a page loaded again → { client }, or { lost: why, in words }
import { AIRCRAFT } from '../aircraft/registry.js';
import { assetUrl } from '../core/assets.js';
import { MAPS, loadMap } from '../maps/index.js';
import { NAME_MAX, cleanName } from '../net/names.js';
import { injectCSS } from '../ui/styles.js';
import { storesKey } from '../aircraft/display-options.js';
import { el, storageGet } from '../ui/util.js';
import { $t } from '../i18n/index.js';
import { createClient, lastEntry } from './client.js';
import { AIRCRAFT as ALLOWED, MAX_PLAYERS, PATH, ROOM_MAPS, ROOM_RE } from './protocol.js';
import { onlineReady, socketUrl } from './where.js';
import { MODE_TEXT, homeOnly, keepMode, lastMode, modeButtons, noFire, shortName, whyText } from './words.js';

const CSS = `
.gkol{position:fixed;width:min(560px,94vw);max-height:94dvh;margin:auto;padding:0;overflow:auto;overscroll-behavior:contain;color:#f3f7fb;background:#0b1420;border:1px solid #526177;border-radius:20px;box-shadow:0 24px 90px #000b;font:500 15px/1.4 var(--gk-sans);color-scheme:dark}
.gkol::backdrop{background:rgba(3,9,18,.78)}
.gkol *{box-sizing:border-box}
.gkol button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;touch-action:manipulation}
.gkol button:focus-visible,.gkol input:focus-visible{outline:3px solid #fff;outline-offset:2px}
.gkol header{padding:20px 24px 16px;background:linear-gradient(118deg,#233e58,#132437 58%,#1f2e3a);border-bottom:1px solid #334356}
.gkol header small,.gkol legend{display:block;color:#71eddf;font:700 11px/1.2 var(--gk-mono);letter-spacing:1.4px}
.gkol h2{font-size:34px;letter-spacing:-1px;line-height:1.05;margin:6px 0 6px;font-weight:850}
.gkol p{margin:0;font-size:14px;color:#cfdde9}
.gkol .gkol-x{position:absolute;top:12px;right:14px;background:#0c1826b8;border-radius:50%;font-size:22px;width:44px;height:44px;line-height:1}
.gkol form{padding:18px 24px 22px;display:grid;gap:15px}
.gkol fieldset{border:0;margin:0;padding:0;min-width:0}
.gkol legend{color:#acbed3;padding:0;margin:0 0 7px}
.gkol input{width:100%;font:650 17px var(--gk-sans);color:inherit;background:#142232;border:1px solid #2d4054;border-radius:10px;padding:11px 12px}
.gkol-modes{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.gkol-jets{display:grid;grid-template-columns:repeat(auto-fill,minmax(94px,1fr));gap:8px}
.gkol-modes button,.gkol-jets button{min-height:44px;border:1px solid #2d4054;background:#142232;border-radius:10px;font-weight:680;padding:10px 4px;overflow:hidden}
.gkol-jets button{padding:0 0 6px;font-size:13px;display:flex;flex-direction:column;align-items:center;gap:5px}
.gkol-jets img{display:block;width:100%;aspect-ratio:2.2;object-fit:cover}
.gkol button[aria-pressed=true]{color:#ffbe99;border-color:#ff9568;background:#38251f}
.gkol .gkol-say{margin-top:8px}.gkol header .gkol-home{margin-top:6px;color:#ffd2b3}
.gkol .gkol-foot{position:sticky;bottom:0;margin:0 -24px -22px;padding:10px 24px 16px;background:#0b1420;display:grid;gap:8px}
.gkol .gkol-bad{color:#ffb1a8;font-weight:650}.gkol .gkol-bad:empty{display:none}
.gkol .gkol-fire{margin-top:3px;color:#ffd2b3}
.gkol .gkol-go{border-radius:12px;background:linear-gradient(105deg,#ff7143,#ffae57);color:#111924;padding:13px 18px;font-size:18px;font-weight:800}
.gkol .gkol-go:disabled{background:#4a5564;color:#cfdde9;cursor:default}
@media(max-height:560px){.gkol{width:min(820px,96vw)}.gkol header{padding:11px 18px}.gkol h2{font-size:24px;margin:2px 0}.gkol form{padding:11px 18px 14px;gap:10px;grid-template-columns:1fr 1fr}.gkol .gkol-foot{margin:0 -18px -14px;padding:8px 18px 10px}.gkol-wide{grid-column:1/-1}}
`;
const NAME = 'gokyuzu.online.name';
const read = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* asked again next time */ } };


function show({ title, intro, note, go, blocked, again, jets, name, mode, enter }) {
  injectCSS('online-lobby', CSS);
  const dialog = el('dialog', 'gkol'), head = el('header', '', dialog);
  dialog.setAttribute('aria-labelledby', 'gkol-title');
  el('small', '', head, $t`ONLINE · EN ÇOK ${MAX_PLAYERS} KİŞİ`); el('h2', '', head, title).id = 'gkol-title'; el('p', '', head, intro); if (note && !blocked) el('p', 'gkol-home', head, note);
  const close = el('button', 'gkol-x', head, '×'); close.type = 'button'; close.setAttribute('aria-label', $t('Kapat'));
  const form = el('form', '', dialog); form.noValidate = true;
  const field = (text, wide) => { const f = el('fieldset', wide ? 'gkol-wide' : '', form); el('legend', '', f, text); return f; };
  const nameField = field($t('İSMİN')), nameIn = el('input', '', nameField); nameIn.maxLength = NAME_MAX; nameIn.autocomplete = 'off'; nameIn.spellcheck = false; nameIn.placeholder = $t('Boş bırakırsan Pilot'); nameIn.value = name || read(NAME); nameIn.setAttribute('aria-label', $t('İsmin'));
  const seen = el('p', 'gkol-say', nameField, $t('Odadaki herkes ismini ve uçağını görür. Hayalet değilsen yerini de görür.')); seen.id = 'gkol-seen'; nameIn.setAttribute('aria-describedby', 'gkol-seen');
  nameIn.oninput = () => { if (!blocked) bad.textContent = ''; };
  let jet = jets, kind = MODE_TEXT[mode] ? mode : lastMode();
  const modeField = field($t('NASIL UÇACAKSIN')), modes = modeButtons(modeField, 'gkol-modes', (m) => { kind = m; modes.show(m); say.textContent = MODE_TEXT[m].long(); });
  const say = el('p', 'gkol-say', modeField, MODE_TEXT[kind].long()); modes.show(kind);
  el('p', 'gkol-fire', modeField, noFire());
  if (jets && !blocked) {
    const grid = el('div', 'gkol-jets', field($t('UÇAĞIN'), true));
    for (const a of AIRCRAFT) {
      if (!ALLOWED.includes(a.id)) continue;
      const b = el('button', '', grid); b.type = 'button'; b.setAttribute('aria-pressed', String(a.id === jet));
      const img = el('img', '', b); img.alt = ''; img.src = assetUrl(`renders/aircraft/${a.id}/thumb.jpg`);
      b.append(shortName(a.id));
      b.onclick = () => { jet = a.id; for (const o of grid.children) o.setAttribute('aria-pressed', String(o === b)); };
    }
  }
  // What is in the way is said next to the button: on a phone everything above it scrolls.
  const foot = el('div', 'gkol-foot gkol-wide', form), bad = el('p', 'gkol-bad', foot, blocked || ''); bad.setAttribute('role', 'alert');
  const goBtn = el('button', 'gkol-go', foot, blocked ? (again ? $t('Yeniden dene') : $t('Menüye dön')) : go); goBtn.type = 'submit';
  if (blocked) for (const f of form.querySelectorAll('fieldset')) f.remove();      // (nothing to fill in)
  document.body.append(dialog);
  return new Promise((done) => {
    let busy = false, over = false;
    // (a key pressed while nothing has the focus, after a click on the text or past the last button: not the game's, whose Tab leaves for the menu)
    const beside = (e) => { if (!dialog.contains(e.target)) e.stopImmediatePropagation(); };
    const finish = (r) => { if (over) return; over = true; for (const t of ['keydown', 'keyup']) removeEventListener(t, beside, true); dialog.close(); dialog.remove(); done(r); };
    for (const t of ['keydown', 'keyup']) { dialog.addEventListener(t, (e) => e.stopPropagation()); addEventListener(t, beside, true); }
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    close.onclick = () => finish(null);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (blocked) { if (again) location.reload(); else finish(null); return; }
      if (busy) return;
      const checked = cleanName(nameIn.value);
      if (!checked.ok) { bad.textContent = whyText(`name-${checked.reason}`); nameIn.focus(); return; }
      busy = goBtn.disabled = true; bad.textContent = ''; goBtn.textContent = $t('Bağlanıyor…');
      const client = createClient({ url: socketUrl() });
      try {
        const welcome = await client.enter({ ...enter, name: checked.name || '', aircraft: jet || enter.aircraft, mode: kind });
        if (over) { client.leave(); return; }
        keep(NAME, checked.name || ''); keepMode(kind);
        finish({ client, welcome, aircraftId: jet || enter.aircraft });
      } catch (err) { client.leave(); bad.textContent = whyText(err.why); busy = goBtn.disabled = false; goBtn.textContent = go; }
    };
    dialog.showModal(); (nameIn.value || blocked ? goBtn : nameIn).focus({ preventScroll: true });
  });
}

export async function openRoom({ map, spawnId, spawnName, aircraftId, aircraftName, night }) {
  const blocked = !ROOM_MAPS.includes(map) ? $t('Dünya haritasında online uçuş henüz yok. San Francisco, İstanbul veya Türkiye haritasını seç.')
    : !ALLOWED.includes(aircraftId) ? $t('Bu uçakla online uçuş henüz yok.') : '';
  const r = await show({
    title: $t('Oda aç'), intro: $t`${aircraftName} · ${spawnName}. Oda açılınca davet linkini arkadaşlarına gönderirsin.`, note: homeOnly(), go: $t('Oda aç ve uç'), blocked,
    enter: { create: { map, night: !!night, spawn: spawnId }, aircraft: aircraftId },
  });
  return r && r.client;
}

export async function enterRoom({ room, aircraftId, loader }) {
  let info = null, blocked = '', again = false;
  if (!ROOM_RE.test(room)) blocked = whyText('gone');
  else try {
    const res = await fetch(`${PATH}/${room}`, { cache: 'no-store' });
    if (res.ok) info = await res.json(); else { again = res.status !== 404; blocked = whyText(!again ? 'gone' : res.status === 403 ? 'outside' : 'silent'); }
  } catch { again = true; blocked = whyText('silent'); }
  onlineReady();                                         // (what the invitation may name)
  const last = lastEntry(room), here = info ? [...info.players] : [];
  const own = last ? here.findIndex((p) => p.name === last.shown) : -1;
  if (own >= 0) here.splice(own, 1);                     // (a page loaded again: its own place is kept for it)
  if (info && !info.free && !last) { again = true; blocked = whyText('full'); }
  const from = info && (await startName(info.map, info.spawn, loader));
  const jets = [aircraftId, last && last.aircraft, here[0] && here[0].aircraft, 'f16'].find((id) => ALLOWED.includes(id) && AIRCRAFT.some((a) => a.id === id));
  const r = await show({
    title: last ? $t('Odaya dön') : $t('Odaya katıl'), go: $t('Katıl ve uç'), blocked, again, jets, name: last && last.name, mode: last && last.mode, enter: { room },
    intro: !info ? $t('Davet linkinin odası açılamadı.') : here.length ? $t`${from} · Odada: ${here.map((p) => `${p.name} (${shortName(p.aircraft)})`).join(', ')}` : $t`${from} · Odada şu an kimse yok`,
  });
  return r && { aircraftId: r.aircraftId, spawnId: r.welcome.spawn, map: r.welcome.map, night: r.welcome.night, livery: null, stores: storageGet(storesKey(r.aircraftId)) || '', online: r.client };
}

/** Where the room starts: San Francisco, KSFO Pist 28R. */
async function startName(map, id, loader) {
  const name = MAPS[map].name;
  try { const { spawns } = await loadMap(map, loader), s = spawns.find((x) => x.id === id); return s ? `${name}, ${s.name}` : name; } catch { return name; }
}

export async function rejoin(room) {
  const last = lastEntry(room);
  if (!last) return {};
  onlineReady();                                         // (what the invitation may name)
  const client = createClient({ url: socketUrl() });
  try { await client.enter({ room, name: last.name, aircraft: last.aircraft, mode: last.mode }); return { client }; } catch (e) { client.leave(); return { lost: `${whyText(e.why)} ${$t('Uçuşun tek başına sürüyor.')}` }; }
}
