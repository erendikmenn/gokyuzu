// The online window: opens a room from the menu, or enters the one an invitation (?oda=) names. The connection is made here,
// so that whatever is in the way (a full room, a name that cannot be used) is said where it can be put right.
//
//   openRoom(wish, why, shown)                               from the menu → the client, or null (closed)
//       wish() → { map, spawnId, spawnName, aircraftId, aircraftName, night }: asked when the window opens. shown(): called just before a window does; false: none any more
//   enterRoom({ room, aircraftId, loader })                          → { aircraftId, spawnId, map, night, online: client }, or null
//   rejoin(room)                                             the same flight on a page loaded again → { client }, or { lost: why, in words }
import { AIRCRAFT } from '../aircraft/registry.js';
import { assetUrl } from '../core/assets.js';
import { MAPS, loadMap } from '../maps/index.js';
import { NAME_MAX, cleanName } from '../net/names.js';
import { storesKey } from '../aircraft/display-options.js';
import { el, storageGet } from '../ui/util.js';
import { $t } from '../i18n/index.js';
import { createClient, lastEntry } from './client.js';
import { AIRCRAFT as ALLOWED, PASS_MAX, PASS_MIN, ROOM_MAPS, ROOM_RE } from './protocol.js';
import { door, theMembers } from './door.js';
import { WAIT_MS, onlineReady, roomsAt, roomsUrl, socketUrl } from './where.js';
import { MODE_TEXT, homeOnly, keepMode, lastMode, lobbyDialog, modeButtons, fireRules, shortName, whyText } from './words.js';

const NAME = 'gokyuzu.online.name', SURE_MS = 1000;
const read = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* asked again next time */ } };

// The host can pick a different map without changing the menu underneath.
// A late response must never replace the selected map or create a mixed room.
function choosePlace(parent, enter, locations) {
  const { tabs, aircraft, load } = locations, initial = enter.create;
  const row = el('div', 'gkol-location', parent);
  const map = el('select', '', row), start = el('select', '', row), status = el('p', '', row);
  const plan = el('button', 'gkol-plan', row, $t('Haritadan rota seç'));
  plan.type = 'button';
  map.setAttribute('aria-label', $t('Harita')); start.setAttribute('aria-label', $t('Başlangıç noktası'));
  status.setAttribute('role', 'status');
  for (const m of tabs) el('option', '', map, m.name).value = m.id;
  map.value = initial.map;
  let version = 0, ready = false;
  function show(id, data) {
    const info = data.map;
    const world = id === 'world';
    plan.hidden = !world;
    plan.onclick = async () => {
      if (!ready) return;
      ready = false; map.disabled = start.disabled = plan.disabled = true;
      try {
        const selected = await locations.plan(info, () => plan.isConnected);
        if (selected && plan.isConnected) show(id, selected);
      } catch {
        status.textContent = [info.field.id, info.arrival?.id].filter(Boolean).join(' → ') + ' · ' + $t('Harita yüklenemedi. Tekrar dene.');
      }
      finally { ready = true; map.disabled = start.disabled = plan.disabled = false; }
    };
    const choices = world ? info.module.startOptions(info.spawns, info.runways.airports[0], aircraft) : data.spawns;
    start.replaceChildren();
    for (const s of choices) el('option', '', start, s.name).value = s.id;
    const preferred = id === initial.map ? initial.spawn : id === 'sf' ? aircraft.defaultSpawn : info.defaultSpawns?.[aircraft.id];
    start.value = choices.find(s => s.id === preferred)?.id || choices[0].id;
    const route = world && { from: info.field.id, to: info.arrival?.id || null };
    status.textContent = world ? [route.from, route.to].filter(Boolean).join(' → ') : '';
    const update = () => { enter.create = { map: id, night: initial.night, spawn: start.value, ...(route && { route }) }; };
    start.onchange = update; start.disabled = false; ready = true; update();
  }
  map.onchange = async () => {
    const id = map.value, ticket = ++version;
    ready = false; plan.hidden = true; start.disabled = true; start.replaceChildren(); status.textContent = $t('Harita hazırlanıyor…');
    try {
      const data = await load(id);
      if (ticket === version) show(id, data);
    } catch { if (ticket === version) status.textContent = $t('Harita yüklenemedi. Başka bir harita seç.'); }
  };
  show(initial.map, locations.current);
  return { name: () => start.selectedOptions?.[0]?.textContent, ready: () => ready && !!start.value, lock: on => { plan.disabled = map.disabled = on; start.disabled = on || !ready; } };
}

function show({ locations, title, intro, note, go, blocked, again, jets, name, mode, enter, members, pass }) {
  const { head, form, close, run } = lobbyDialog();
  const top = el('h2', '', head, title), lead = el('p', '', head, intro); top.id = 'gkol-title'; if (note && !blocked) el('p', 'gkol-home', head, note);
  const field = (text, wide) => { const f = el('fieldset', wide ? 'gkol-wide' : '', form); el('legend', '', f, text); return f; };
  const place = locations && !blocked && choosePlace(field($t('HARİTA VE BAŞLANGIÇ'), true), enter, locations);
  const nameField = field($t('İSMİN')), nameIn = el('input', '', nameField); nameIn.maxLength = NAME_MAX; nameIn.autocomplete = 'off'; nameIn.spellcheck = false; nameIn.placeholder = members ? '' : $t('Boş bırakırsan Pilot'); nameIn.value = members ? members.wanted || members.now?.name || '' : name || read(NAME); nameIn.setAttribute('aria-label', $t('İsmin'));
  const seen = el('p', 'gkol-say', nameField, $t('Odadaki herkes ismini ve uçağını görür. Hayalet değilsen yerini de görür.')); seen.id = 'gkol-seen'; nameIn.setAttribute('aria-describedby', 'gkol-seen');
  const me = members && el('div', 'gkol-me', nameField);
  nameIn.oninput = () => { if (!blocked) bad.textContent = ''; };
  const passIn = pass && !blocked && el('input', '', field(pass === 'new' ? $t('ODA ŞİFRESİ') : $t('ODANIN ŞİFRESİ')));
  if (passIn) { Object.assign(passIn, { name: 'room-pass', autocomplete: 'off', autocapitalize: 'none', maxLength: PASS_MAX, spellcheck: false, placeholder: pass === 'new' ? $t('İstersen yaz, boş kalabilir') : '' }); passIn.setAttribute('aria-label', $t('Oda şifresi')); passIn.setAttribute('autocorrect', 'off'); }
  const teamIn = pass === 'new' && !blocked && el('input', '', el('label', 'gkol-check', field($t('TAKIMLAR')))); if (teamIn) { teamIn.type = 'checkbox'; teamIn.parentNode.append($t('Mavi ve kırmızı takım olsun')); }
  let jet = jets, kind = MODE_TEXT[mode] ? mode : lastMode();
  const modeField = field($t('NASIL UÇACAKSIN')), modes = modeButtons(modeField, 'gkol-modes', (m) => { kind = m; modes.show(m); say.textContent = MODE_TEXT[m].long(); });
  const say = el('p', 'gkol-say', modeField, MODE_TEXT[kind].long()); modes.show(kind);
  el('p', 'gkol-fire', modeField, fireRules());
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
  return run((finish, over) => {
    let busy = false, gone = false;      // gone: the membership was deleted
    close.onclick = () => finish(null);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (gone) { finish(null); return; }
      if (blocked) { if (again) location.reload(); else finish(null); return; }
      if (busy) return;
      if (place && !place.ready()) { bad.textContent = $t('Başlangıç noktası seç.'); return; }
      const checked = cleanName(nameIn.value);
      if (members && checked.ok && !checked.name) { bad.textContent = $t('Bir isim yaz.'); nameIn.focus(); return; }
      if (!checked.ok) { bad.textContent = whyText(`name-${checked.reason}`); nameIn.focus(); return; }
      const word = passIn ? passIn.value.trim() : '';
      if (passIn && (word ? word.length < PASS_MIN : pass !== 'new')) { bad.textContent = word ? $t`Şifre en az ${PASS_MIN} karakter olmalı.` : whyText('pass'); passIn.focus(); return; }
      busy = goBtn.disabled = true; bad.textContent = ''; goBtn.textContent = $t('Bağlanıyor…');
      place?.lock(true);
      const client = createClient({ url: socketUrl() });
      try {
        if (members && checked.name && checked.name !== members.now?.name) await members.rename(checked.name).catch((e) => { throw Object.assign(e, { rename: checked.name !== members.now?.name }); });
        const welcome = await client.enter({ ...enter, ...(teamIn?.checked && { create: { ...enter.create, teams: true } }), name: checked.name || '', aircraft: jet || enter.aircraft, mode: kind, ...(passIn && word && { pass: word }), ...(members && { session: members.session }) });
        if (over()) { client.leave(); return; }
        if (place && client.start) client.start.name = place.name();
        keep(NAME, checked.name || ''); keepMode(kind); members?.content();
        finish({ client, welcome, aircraftId: jet || enter.aircraft });
      } catch (err) {
        client.leave(); place?.lock(false);
        if (members && !members.now) { finish({ out: 'member' }); return; }      // (the members' side has ended the session)
        const old = err.rename && (['closed', 'old-code'].includes(err.why) || (err.why !== 'name-bad' && checked.name === members.wanted)); if (old) nameIn.value = members.now.name;      // (the next press flies: also for somebody whose sign-up could not set it, who never saw the other name. Refused with a new session too: that one may be good for the room all the same, which says so if not)
        bad.textContent = err.rename && err.why !== 'name-bad' ? (old ? $t('Şu an isim değiştirilemiyor. Eski isminle uçabilirsin, yeni ismi daha sonra dene.') : `${$t('İsmin değiştirilemedi.')} ${whyText(err.why === 'line' ? 'silent' : err.why)}`) : whyText(err.why === 'line' ? 'silent' : err.why === 'member' && members ? '?' : err.why); busy = goBtn.disabled = false; goBtn.textContent = go;
      }
    };
    if (me) {
      const link = (text, f) => { const b = el('button', 'gkol-link', me, text); b.type = 'button'; b.onclick = f; return b; };
      link($t('Çıkış yap'), () => { members.signOut(); finish({ left: true }); });
      let sure = 0;      // (when it was pressed last: neither a double click nor a key held down is an answer)
      const name = $t('Üyeliği sil'), drop = link(name, async () => {
        if (busy) return;
        const asked = sure; sure = performance.now();
        if (!asked) { drop.textContent = $t('Silmek için yeniden bas: geri alınamaz'); bad.textContent = $t('Üyeliğini silmek için “Silmek için yeniden bas” yazısına bas. Silinen üyelik geri gelmez.'); drop.scrollIntoView?.({ block: 'center' }); return; }      // (the text just said takes room: on a small phone it would hide the button)
        if (sure - asked < SURE_MS) return;
        busy = true; bad.textContent = ''; drop.textContent = $t('Siliniyor…'); drop.setAttribute('aria-disabled', 'true');
        try {
          await members.remove(); if (over()) return;
          gone = true; for (const f of form.querySelectorAll('fieldset')) f.remove();
          top.textContent = $t('Üyelik'); lead.textContent = '';
          bad.classList.add('gkol-good'); bad.textContent = $t('Üyeliğin silindi.'); goBtn.textContent = $t('Kapat'); goBtn.focus({ preventScroll: true });
        } catch (e) {
          if (!members.now) { finish({ out: 'not-deleted' }); return; }
          busy = false; sure = 0; drop.textContent = name; drop.setAttribute('aria-disabled', 'false'); bad.textContent = whyText({ line: 'silent', 'old-code': 'not-deleted' }[e.why] || e.why);
        }
      });
      form.onkeydown = (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); };
    }
    (!nameIn.value && !blocked ? nameIn : pass === 'ask' && passIn ? passIn : goBtn).focus({ preventScroll: true });
  });
}

export async function openRoom(wish, why, shown = () => true, locations) {
  const barred = ({ map, aircraftId }) => (!ROOM_MAPS.includes(map) || (map === 'world' && !MAPS.world) ? $t('Dünya haritasında online uçuş henüz yok. San Francisco, İstanbul veya Türkiye haritasını seç.')
    : !ALLOWED.includes(aircraftId) ? $t('Bu uçakla online uçuş henüz yok.') : '');
  const who = barred(wish()) || !roomsAt() ? {} : await door(why, shown);
  if (!who || !shown()) return null;
  const { map, spawnId, spawnName, aircraftId, aircraftName, night } = wish(), blocked = barred({ map, aircraftId });
  const r = await show({ members: who.members,
    locations: locations?.(), title: $t('Oda aç'), intro: locations ? $t`${aircraftName} · Oda açılınca davet linkini arkadaşlarına gönderirsin.` : $t`${aircraftName} · ${spawnName}. Oda açılınca davet linkini arkadaşlarına gönderirsin.`, note: roomsAt() ? '' : homeOnly(), go: $t('Oda aç ve uç'), blocked, pass: 'new',
    enter: { create: { map, night: !!night, spawn: spawnId }, aircraft: aircraftId },
  });
  return r?.out ? openRoom(wish, r.out, shown, locations) : (r && r.client) || null;
}

export async function enterRoom(wish, why) {
  const { room, aircraftId, loader } = wish, last = lastEntry(room);
  let info = null, blocked = '', again = false, who = {};
  // (a member may be in the full room already, on another device: the room server knows, and tells whoever is not)
  const signed = ROOM_RE.test(room) ? theMembers().then((m) => !!m?.now, () => false) : false;      // (asked at the same time as the room, waited for only when it is full)
  const look = async () => {
    info = null; blocked = ''; again = false;
    if (!ROOM_RE.test(room)) blocked = whyText('gone');
    else try {
      const res = await fetch(roomsUrl(room), { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) });
      if (res.ok) info = await res.json(); else { again = res.status !== 404; blocked = whyText(!again ? 'gone' : res.status === 403 ? 'outside' : 'silent'); }
    } catch { again = true; blocked = whyText('silent'); }
    if (info && !info.free && !last && !await signed) { again = true; blocked = whyText('full'); }
  };
  await look();
  // (nobody signs up for a room that is gone or full)
  if (roomsAt() && !blocked) { const since = performance.now(); who = await door(why); if (!who) return null; if (performance.now() - since > 3000) await look(); }
  onlineReady();                                         // (what the invitation may name)
  const here = info ? [...info.players] : [];
  const own = last ? here.findIndex((p) => p.name === last.shown) : -1;
  if (own >= 0) here.splice(own, 1);                     // (a page loaded again: its own place is kept for it)
  let from = '';
  if (info) {
    try {
      if (info.map === 'world') {
        const { map } = await loadMap('world', loader);
        const route = info.route;
        if (map.field.id !== route.from || (map.arrival?.id || null) !== route.to) await map.selectAirport(route.from, route.to);
        if (!map.spawns.some(s => s.id === info.spawn)) throw Error('unknown start');
      }
      from = await startName(info.map, info.spawn, loader);
    } catch { blocked = $t('Harita yüklenemedi. Tekrar dene.'); again = true; }
  }
  const jets = [aircraftId, last && last.aircraft, here[0] && here[0].aircraft, 'f16'].find((id) => ALLOWED.includes(id) && AIRCRAFT.some((a) => a.id === id));
  const r = await show({ members: who.members,
    title: last ? $t('Odaya dön') : $t('Odaya katıl'), go: $t('Katıl ve uç'), blocked, again, jets, name: last && last.name, mode: last && last.mode, enter: { room, ...(last?.pass && { pass: last.pass }) }, pass: info?.locked && !last && 'ask',
    intro: !info ? $t('Davet linkinin odası açılamadı.') : info.locked ? $t`${from} · Şifreli oda, içeride ${info.inside} kişi var` : here.length ? $t`${from} · Odada: ${here.map((p) => `${p.name} (${shortName(p.aircraft)})`).join(', ')}` : $t`${from} · Odada şu an kimse yok`,
  });
  if (r?.out || r?.left) return enterRoom(wish, r.out);      // (signed out: somebody else may sign in for the same room)
  return r && { aircraftId: r.aircraftId, spawnId: r.welcome.spawn, map: r.welcome.map, ...(r.welcome.route?.to && { destination: r.welcome.route.to }), night: r.welcome.night, livery: null, stores: storageGet(storesKey(r.aircraftId)) || '', online: r.client };
}

/** Where the room starts: San Francisco, KSFO Pist 28R. */
async function startName(map, id, loader) {
  const name = MAPS[map].name;
  try { const { spawns } = await loadMap(map, loader), s = spawns.find((x) => x.id === id); return s ? `${name}, ${s.name}` : name; } catch { return name; }
}

export async function rejoin(room, asked) {
  const last = lastEntry(room);
  if (!last) return {};
  onlineReady();                                         // (what the invitation may name)
  const client = createClient({ url: socketUrl() });
  try {
    const members = await theMembers();
    await client.enter({ room, name: last.name, aircraft: last.aircraft, mode: last.mode, ...(last.pass && { pass: last.pass }), ...(members && { session: members.session }) }); return { client }; } catch (e) { client.leave(); if (e.why === 'member' && !asked && roomsAt() && await door('member')) return rejoin(room, true); return { lost: `${whyText(e.why)} ${$t('Uçuşun tek başına sürüyor.')}` }; }
}
