// One socket follows the local pilot from this modal into the 3D scene.
// Invites open a preview. Nothing connects until the pilot presses Join.
import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { GOAL, LIMIT } from '../duel/rules.js';
import { CAP, DESTINATIONS, displayCode, regionalCity, roomCode, supportsNight, validPlane } from './protocol.js';
import { readInvite, pastedInvite } from './address.js';
import { OnlineSession } from './session.js';
import { shortName, callsign, seatColour, seatStatus, mountInvite } from './invite.js';
import { LOBBY_CSS } from './lobby-style.js';

const LOBBY = `
  <header class="gko-lobby-head">
    <svg viewBox="0 0 380 120" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs>
        <pattern id="gko-grid" patternUnits="userSpaceOnUse" width="26" height="26" patternTransform="rotate(-12)">
          <path d="M0 26V0H26" fill="none" stroke="#83c6d53d"/>
        </pattern>
        <linearGradient id="gko-veil"><stop stop-color="#133040"/><stop offset=".67" stop-color="#133040" stop-opacity="0"/></linearGradient>
      </defs>
      <path d="M0 0H380V120H0Z" fill="url(#gko-grid)"/>
      <g fill="none" stroke="#7fcee248" stroke-width="1">
        <path d="M220-4q22 35-14 39t-22 24q14 20-31 21t-42 45M198-6q39 26-7 37t-21 26q15 18-29 18t-42 50"/>
        <path d="M380 47q-28 10-27 34t-23 23q-25 0-26 18M383 39q-38 10-39 34t-24 23q-25 0-26 28"/>
      </g>
      <path d="M0 0H380V120H0Z" fill="url(#gko-veil)"/>
      <path d="M90 123Q170 121 260 38T397-8" stroke="#6deeda" stroke-width="2" fill="none"/>
      <path d="M163 127Q214 119 291 61T390 35" stroke="#ffbe85" stroke-width="2" fill="none" stroke-dasharray="6 4"/>
      <g transform="translate(259 39) rotate(48)" fill="#90fbea"><path d="M0-21Q3-19 3-7L22 5V9L3 4L2 13L8 18V20H-8V18L-2 13L-3 4L-22 9V5L-3-7Q-3-19 0-21Z"/></g>
      <g transform="translate(287 64) rotate(53)" fill="#ffbd8b"><path d="M0-13L2-3L13 5V7L2 4L2 8L6 11V13H-6V11L-2 8L-2 4L-13 7V5L-2-3Z"/></g>
    </svg>
    <span class="gko-label">ÇEVRİMİÇİ</span>
    <h2 id="gko-title">Birlikte uç</h2>
    <button type="button" class="gko-x" aria-label="Kapat">×</button>
  </header>
  <form class="gko-body">
    <div class="gko-edit">
      <div class="gko-zone">
        <div class="gko-tabs" role="group" aria-label="Oda">
          <button type="button" data-flow="host">Oda kur</button>
          <button type="button" data-flow="join">Kodla katıl</button>
        </div>
        <fieldset class="gko-kind">
          <legend>UÇUŞ MODU</legend>
          <div class="gko-modes">
            <button type="button" data-mode="free">Serbest uçuş<small>En fazla ${CAP.free} pilot</small></button>
            <button type="button" data-mode="tag">Işık düellosu<small>1’e 1 · ${LIMIT / 60} dakika</small></button>
          </div>
          <p class="gko-explain"></p>
        </fieldset>
        <div class="gko-code" hidden>
          <label class="gko-label" for="gko-entry">ODA KODU</label>
          <input id="gko-entry" autocomplete="off" autocorrect="off" autocapitalize="characters"
            spellcheck="false" maxlength="512" aria-describedby="gko-note" placeholder="ABCDE-FG234">
          <p class="gko-explain">Arkadaşının gönderdiği kodu veya davet bağlantısını yapıştır.</p>
        </div>
        <div class="gko-plane">
          <img alt="" hidden>
          <label><span class="gko-label">UÇAĞIN</span><select name="plane"></select></label>
        </div>
      </div>
      <div class="gko-zone">
        <div class="gko-start">
          <label><span class="gko-label">HARİTA</span><select name="map"></select></label>
          <label><span class="gko-label">BAŞLANGIÇ <span></span></span><select name="spawn"></select></label>
        </div>
        <p class="gko-departure gko-summary"></p>
        <label class="gko-route" hidden><span class="gko-label">ORTAK VARIŞ</span><select name="destination"></select></label>
        <p class="gko-hint gko-summary" hidden>Haritayı ve başlangıç noktasını odayı kuran pilot seçer.</p>
      </div>
    </div>
    <div class="gko-joined" hidden>
      <div class="gko-zone">
        <div class="gko-summary"><strong></strong><span></span></div>
        <div>
          <div class="gko-seat-head gko-label"><span></span><span class="gko-ping"></span></div>
          <div class="gko-seats"></div>
        </div>
      </div>
      <div class="gko-zone">
        <div>
          <span class="gko-label">DAVET</span>
          <div class="gko-invite"></div>
        </div>
      </div>
    </div>
    <div class="gko-action">
      <p id="gko-note" class="gko-note" role="status" aria-live="polite"></p>
      <button class="gko-primary" type="submit"><span></span><svg viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12H20M13 5L20 12L13 19"/></svg></button>
      <button class="gko-back" type="button" hidden>Odadan ayrıl</button>
    </div>
  </form>`;

// No coordinates arrive over the socket. Resolve the optional common route
// against each browser's own city table and selected departure.
export function routeChoices(data, departure) {
  if (data?.map?.id !== 'tr' || !departure?.city || departure.final ||
      departure.city !== regionalCity(departure.id) || !Array.isArray(data.map.cities) ||
      !data.map.cities.some((c) => c.id === departure.city)) return [];
  return data.map.cities.filter((c) => DESTINATIONS.includes(c.id) && c.id !== departure.city);
}

export function chooseRoom({ maps, map, spawn, aircraft, list, night, thumbnail, destination = '' }) {
  injectCSS('online-lobby', LOBBY_CSS);
  const dialog = el('dialog', 'gko-lobby', document.body);
  dialog.setAttribute('aria-labelledby', 'gko-title');
  dialog.innerHTML = LOBBY;
  const find = (selector) => dialog.querySelector(selector);
  const submit = find('.gko-primary'), back = find('.gko-back'), field = find('#gko-entry');
  const planes = find('[name=plane]'), start = find('[name=spawn]'), areas = find('[name=map]');
  const route = find('[name=destination]'), routeField = find('.gko-route');
  const note = find('.gko-note'), ping = find('.gko-ping');
  const flow = dialog.querySelectorAll('[data-flow]'), modes = dialog.querySelectorAll('[data-mode]');
  const editing = find('.gko-edit'), joined = find('.gko-joined');
  const invited = location.hash.startsWith('#oda=');
  const invite = invited ? readInvite(location) : '';
  if (invited) {
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* sandboxed view */ }
  }
  if (invite) field.value = displayCode(invite);
  let join = invited, mode = 'free', jets = false, done = false;
  let session = null, departure = null, loading = false, loadId = 0;
  let region = null, chosen = destination;
  const area = (id) => maps.list.find((m) => m.id === id);
  const plane = (id) => list.find((a) => a.id === id);
  const nightAt = (id) => !!night && supportsNight(id);
  const options = (select, entries, selected) => {
    select.replaceChildren();
    for (const item of entries) select.add(new Option(item.name, item.id));
    if (entries.some((item) => item.id === selected)) select.value = selected;
  };

  function tell(message, error = false) {
    note.textContent = message;
    note.toggleAttribute('data-error', error);
  }
  function setPrimary() {
    const pending = session && !departure;
    submit.disabled = session ? !session.online || !!pending : !planes.value || (!join && (loading || !start.value));
    find('.gko-primary span').textContent = pending ? 'Bağlanıyor…' : session ? (session.setup.destination ? 'Rotayla uç' : 'Uçuşa başla')
      : join ? 'Odaya katıl' : 'Özel oda kur';
    back.hidden = !session;
    back.textContent = pending ? 'Vazgeç' : 'Odadan ayrıl';
    for (const el of editing.querySelectorAll('select,button,input')) el.disabled = !!session;
    start.disabled = !!session || loading;
  }
  async function showImage() {
    const img = find('.gko-plane img'), selected = planes.value;
    img.hidden = true;
    if (!selected) return;
    const url = await thumbnail(plane(selected));
    if (done || selected !== planes.value || !url) return;
    img.src = url;
    img.hidden = false;
  }
  function filterPlanes() {
    const tag = join ? jets : mode === 'tag';
    options(planes, list.filter((a) => validPlane(a.id, tag ? 'tag' : 'free')), planes.value || aircraft);
    showImage();
  }

  function showDeparture() {
    find('.gko-departure').textContent = start.selectedOptions[0]?.title || '';
    const p = region?.spawns.find((s) => s.id === start.value);
    const choices = join || mode === 'tag' ? [] : routeChoices(region, p);
    routeField.hidden = !choices.length;
    if (choices.length) options(route, [{ id: '', name: 'Rota yok' }, ...choices], chosen);
  }

  async function loadSpawns() {
    const id = ++loadId, m = areas.value;
    loading = true;
    region = null;
    routeField.hidden = true;
    find('.gko-start .gko-label span').textContent = nightAt(m) ? 'GECE' : 'GÜNDÜZ';
    start.replaceChildren();
    setPrimary();
    try {
      const d = await maps.load(m);
      if (id !== loadId || done) return;
      region = d;
      options(start, d.spawns.map((p) => ({
        id: p.id,
        name: p.airport && !p.airborne ? p.airport + ' · ' + p.id.split('-').pop()
          : p.name.replace(/^Havada · /, '').split(/,| \(/)[0],
      })), m === map ? spawn : d.map.defaultSpawns?.[planes.value]);
      d.spawns.forEach((p, i) => { start.options[i].title = p.name; });
      showDeparture();
      if (!start.value) throw new Error('spawn');
    } catch {
      if (!done && id === loadId && !join) tell('Başlangıç noktaları yüklenemedi. Farklı bir harita seç.', true);
    } finally {
      if (!done && id === loadId) { loading = false; setPrimary(); }
    }
  }
  function selectMode() {
    for (const b of flow) b.setAttribute('aria-pressed', String((b.dataset.flow === 'join') === join));
    for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    find('.gko-kind').hidden = find('.gko-start').hidden = find('.gko-departure').hidden = join;
    find('.gko-code').hidden = find('.gko-hint').hidden = !join;
    find('.gko-kind p').textContent = mode === 'free'
      ? 'Pistten birlikte kalkın, tur atın veya iniş çalışın.'
      : 'Seçtiğiniz bölgede havada başlarsınız. İlk ' + GOAL + ' puanı alan kazanır.';
    tell(join ? 'Odaya girdiğinde diğer pilotları ve başlangıç noktasını göreceksin.'
      : 'Yalnızca davet kodunu bilenler katılabilir.');
    filterPlanes();
    showDeparture();
    setPrimary();
  }

  function roster() {
    const { pilots, id, setup } = session;
    const cap = CAP[setup.mode];
    find('.gko-seat-head span').textContent = 'PİLOTLAR  ' + pilots.length + ' / ' + cap;
    const seats = find('.gko-seats');
    seats.replaceChildren();
    for (const p of pilots) {
      const row = el('div', 'gko-pilot', seats);
      row.style.setProperty('--pilot', seatColour(p.id));
      el('b', null, row, callsign(p.id, id));
      el('small', null, row, shortName(plane(p.plane)));
      el('span', null, row, seatStatus(p));
    }
    if (pilots.length === 1) el('div', 'gko-empty', seats, 'Arkadaşını davet et');
  }

  function leave(message = '') {
    if (session) {
      session.onChange = null;
      session.close();
    }
    session = departure = null;
    editing.hidden = false;
    joined.hidden = true;
    ping.textContent = '';
    field.removeAttribute('aria-invalid');
    selectMode();
    if (message) tell(message, true);
  }

  async function preview(s) {
    const setup = s.setup;
    const m = area(setup.map);
    let target, origin;
    try {
      if (!m) throw new Error('map');
      const d = await maps.load(m.id);
      if (done || session !== s) return;
      departure = d.spawns.find((p) => p.id === setup.spawn);
      if (!departure) throw new Error('spawn');
      if (setup.destination) {
        target = routeChoices(d, departure).find((c) => c.id === setup.destination);
        if (!target) throw new Error('destination');
        origin = d.map.cities.find((c) => c.id === departure.city);
      }
    } catch {
      if (!done && session === s) leave('Bu harita veya başlangıç noktası yüklenemedi. Oyunu güncelleyip tekrar dene.');
      return;
    }
    const tag = setup.mode === 'tag';
    editing.hidden = true;
    joined.hidden = false;
    find('.gko-joined strong').textContent = target
      ? origin.name + ' → ' + target.name
      : (tag ? 'Işık düellosu' : 'Serbest uçuş') + ' · ' + m.name;
    find('.gko-joined .gko-summary span').textContent =
      (setup.night ? 'Gece' : 'Gündüz') + ' · ' + (tag ? 'Havada · ' + departure.id : departure.name);
    const invitation = find('.gko-invite');
    invitation.replaceChildren();
    mountInvite(invitation, s, tell);
    roster();
    setPrimary();
    tell(tag ? 'İki pilot da uçuşa başlayınca geri sayım başlar.' : 'Hemen uçabilirsin. Arkadaşların daha sonra da katılabilir.');
    submit.focus({ preventScroll: true });
  }

  function connect() {
    const code = join ? pastedInvite(field.value, location.origin) : roomCode();
    if (!code) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      tell('Davet bağlantısını veya 10 karakterli oda kodunu kontrol et.', true);
      return;
    }
    const setup = join ? null : { map: areas.value, mode, spawn: start.value, night: nightAt(areas.value) };
    if (setup && !routeField.hidden && route.value) setup.destination = route.value;
    session = new OnlineSession({ code, plane: planes.value, setup });
    setPrimary();
    tell('Oda sunucusuna bağlanılıyor…');
    session.onChange = (type) => {
      if (type === 'closed') {
        if (session.reason === 'jet') jets = true;
        leave(session.message);
      } else if (type === 'retry') {
        tell('Bağlantı kesildi. Aynı odaya yeniden bağlanılıyor…', true);
        setPrimary();
      } else if (type === 'welcome') {
        if (!departure) preview(session);
        else { roster(); setPrimary(); tell('Yeniden bağlandın.'); }
      } else if (type === 'roster' && departure) roster();
      else if (type === 'pong') ping.textContent = session.latency + ' ms';
    };
    session.connect();
  }

  return new Promise((resolve) => {
    function finish(selection) {
      if (done) return;
      done = true;
      if (session) {
        session.onChange = null;
        if (!selection) session.close();
      }
      dialog.close();
      dialog.remove();
      resolve(selection);
    }
    for (const b of flow) b.addEventListener('click', () => {
      join = b.dataset.flow === 'join'; selectMode(); if (join) field.focus();
    });
    for (const b of modes) b.addEventListener('click', () => { mode = b.dataset.mode; selectMode(); });
    field.addEventListener('input', () => {
      field.removeAttribute('aria-invalid');
      if (jets) { jets = false; filterPlanes(); }
      const key = pastedInvite(field.value, location.origin);
      if (key) field.value = displayCode(key);
    });
    find('form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (done || submit.disabled) return;
      if (!session) return connect();
      if (session.online && departure) finish({ session, departure });
    });
    planes.addEventListener('change', showImage);
    start.addEventListener('change', showDeparture);
    route.addEventListener('change', () => { chosen = route.value; });
    areas.addEventListener('change', loadSpawns);
    back.addEventListener('click', () => leave());
    find('.gko-x').addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    for (const type of ['keydown', 'keyup']) dialog.addEventListener(type, (e) => e.stopPropagation());

    options(areas, maps.list, map);
    selectMode();
    loadSpawns();
    dialog.showModal();
    if (invited && !invite) tell('Davet bağlantısı geçersiz. Oda kodunu elle girebilirsin.', true);
    (invited && invite ? submit : join ? field : flow[0]).focus({ preventScroll: true });
  });
}
