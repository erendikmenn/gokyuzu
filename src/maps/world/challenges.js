import { injectCSS } from '../../ui/styles.js';
import { el, fmtDist, fmtInt, wrap180 } from '../../ui/util.js';
import { greatCircle } from './geo.js';
import { $t } from '../../i18n/index.js';

// Ground fixes stay put even if the pilot leaves the route or uses direct-to.
export const missions = {
  istanbul: { name: $t('Haliç'), lat: 41.017, lon: 28.9736, altitudeM: 1100, headingDeg: 50 },
  ankara: { name: 'Kızılay', lat: 39.92544, lon: 32.84952, altitudeM: 1810, headingDeg: 42 },
  izmir: { name: 'Alsancak', lat: 38.42956, lon: 27.14236, altitudeM: 1020, headingDeg: 49 },
  antalya: { name: 'Kaleiçi', lat: 36.88701, lon: 30.70366, altitudeM: 1130, headingDeg: 49 },
  lagoon: { name: 'Ovacık', lat: 36.596, lon: 29.11159, altitudeM: 1200, headingDeg: 5 },
  bay: { name: 'Oyster Point', lat: 37.64632, lon: -122.38539, altitudeM: 1290, headingDeg: 344 },
  zurich: { name: $t('Glatt Vadisi'), lat: 47.49429, lon: 8.53988, altitudeM: 1570, headingDeg: 351 },
  ice: { name: 'Aletsch', lat: 46.54283, lon: 8.15445, altitudeM: 5180, headingDeg: 76 },
  alps: { name: 'Chamonix', lat: 45.94255, lon: 6.98157, altitudeM: 5500, headingDeg: 70 },
};
const ids = Object.keys(missions);
const radius = 1350, centre = 650, heightTolerance = 20, courseTolerance = 8;

// The shutter grades a single pose. Pausing is free, but the selected time scale still counts.
export function gradePhoto(id, point, rate) {
  if (!ids.includes(id) || !point || ![point.lat, point.lon, point.altitudeM, point.headingDeg].every(Number.isFinite)
    || Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180 || !Number.isFinite(rate) || rate < 1) return null;
  const target = missions[id], arc = greatCircle(point, target);
  const distanceM = arc.distanceM, climbM = target.altitudeM - point.altitudeM;
  const turnDeg = wrap180(target.headingDeg - point.headingDeg);
  const behind = Math.abs(wrap180(arc.at(0).headingDeg - point.headingDeg)) > 90;
  let stars = 0;
  if (distanceM <= radius) stars = 1;
  if (distanceM <= 950 && Math.abs(climbM) <= 120 && Math.abs(turnDeg) <= 25 && rate <= 4) stars = 2;
  if (distanceM <= centre && Math.abs(climbM) <= heightTolerance && Math.abs(turnDeg) <= courseTolerance && rate === 1) stars = 3;
  return { stars, distanceM, climbM, turnDeg, behind };
}

export function photoAlbum(storage = () => localStorage) {
  const scores = new Map();
  function best(id, stars = 0) {
    if (!ids.includes(id)) return 0;
    const key = 'gokyuzu.world-photo.' + id;
    let record = scores.get(id) || 0;
    if (!scores.has(id) || stars > record) {
      try {
        const saved = storage().getItem(key);
        if (/^[123]$/.test(saved)) record = Math.max(record, Number(saved));
      } catch { /* The album also works in memory. */ }
      if (Number.isInteger(stars) && stars > record && stars <= 3) {
        record = stars;
        try { storage().setItem(key, String(record)); } catch { /* Keep the session record. */ }
      }
      scores.set(id, record);
    }
    return record;
  }
  return {
    best,
    total: () => ids.reduce((sum, id) => sum + best(id), 0),
    next(id, available) {
      const index = ids.indexOf(id);
      const rest = [...ids.slice(index + 1), ...ids.slice(0, index)].filter(key => available.includes(key));
      return rest.find(key => !best(key)) || rest.find(key => best(key) < 3) || rest[0];
    },
  };
}

function hint({ stars, climbM, turnDeg, behind }, rate, paused) {
  if (!stars && behind) return $t('Hedef arkada · Geri dön');
  if (rate > 1) return $t('Zamanı 1× yap');
  if (Math.abs(climbM) > heightTolerance) return fmtInt(Math.abs(climbM)) + ' m ' + (climbM > 0 ? $t('yüksel') : $t('alçal'));
  if (Math.abs(turnDeg) > courseTolerance) return fmtInt(Math.abs(turnDeg)) + '° ' + (turnDeg > 0 ? $t('sağa dön') : $t('sola dön'));
  if (stars === 3) return $t('Tam kadraj · Şimdi çek!');
  if (stars) return behind ? $t('Uzaklaşıyorsun · Çek!') : $t('Merkeze yaklaş');
  return paused ? $t('Yaklaşmak için devam et') : $t`${fmtInt(radius)} m içinde çek`;
}

export function createChallenges(root) {
  const doc = root.ownerDocument, route = doc.getElementById('route'), restart = doc.getElementById('restart');
  const album = photoAlbum();
  injectCSS('world-challenge', `
    #challenge { min-width:0; font:600 12px/1.5 var(--gk-sans); overflow-wrap:anywhere }
    #challenge .pair { flex-wrap:wrap; gap:0 6px }
    #challenge strong { color:var(--gk-teal); font-size:14px }
    #challenge .photo-actions { display:flex; gap:5px; margin-top:4px }
    #challenge button { flex:auto; padding:5px 3px; font-size:12px; min-width:0; overflow-wrap:anywhere }
    #challenge button:first-child { flex:0 1 42% }
    #challenge button:first-child:enabled { border-color:var(--gk-teal); color:var(--gk-teal) }
    #challenge [role=status] { color:var(--gk-orange-2) }
    @media(max-width:850px) { #challenge { margin-top:6px } }
  `);
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', $t('Fotoğraf görevi'));
  const header = el('div', 'pair', root);
  const name = el('strong', '', header), record = el('small', '', header);
  const goal = el('div', '', root);
  const line = el('div', 'pair', root);
  const range = el('span', '', line), tip = el('span', '', line);
  const distance = el('span', '', range), preview = el('span', '', range);
  preview.setAttribute('role', 'status');
  const actions = el('div', 'photo-actions', root);
  const shoot = el('button', '', actions, $t('Fotoğraf çek · F'));
  const retry = el('button', '', actions, $t('Tekrar'));
  const next = el('button', '', actions, $t('Sonraki →'));
  for (const button of [shoot, retry, next]) button.type = 'button';
  shoot.setAttribute('aria-keyshortcuts', 'F');
  const result = el('div', '', root);
  result.setAttribute('role', 'status');
  let current, nextId, tookPhoto = false;

  function resetAttempt() {
    current = null;
    tookPhoto = false;
    result.textContent = '';
  }

  function refreshAlbum(id) {
    record.textContent = $t`En iyi ${album.best(id)}★ · Albüm ${album.total()}/${ids.length * 3}`;
    nextId = album.next(id, Array.from(route.options, option => option.value));
    next.hidden = !nextId;
    if (nextId) next.setAttribute('aria-label', $t`Sonraki görev · ${missions[nextId].name}`);
  }
  function update({ id, point, active, paused, rate, arrived, practice=false }) {
    rate = Number(rate);
    const frame = active && gradePhoto(id, point, rate);
    root.hidden = !frame;
    if (current && current.id !== id) resetAttempt();
    if (!frame) return;
    // R and the flight slider can start another approach without clicking restart.
    // Switching to the chart and back at the same position keeps the last shot.
    if (tookPhoto && !arrived && !frame.stars && !frame.behind) resetAttempt();
    if (!current) {
      const target = missions[id];
      name.textContent = target.name;
      goal.textContent = $t`3★ ≤${centre} m · İrtifa ${fmtInt(target.altitudeM)} m · Baş ${target.headingDeg}° · 1×`;
      refreshAlbum(id);
    }
    current = { id, point, rate, arrived };
    distance.textContent = fmtDist(Math.ceil(frame.distanceM));
    const score = !arrived && frame.stars ? ` · ${frame.stars}★` : '';
    // Announce changes in the possible score, never the 5 Hz distance feed.
    if (preview.textContent !== score) {
      preview.textContent = score;
      preview.setAttribute('aria-label', score ? $t`Şimdi çekersen ${frame.stars} yıldız` : $t('Kadraj dışında'));
    }
    tip.textContent = arrived ? (tookPhoto ? $t('Uçuş bitti') : $t('Kareyi kaçırdın')) : hint(frame, rate, paused);
    if (practice) tip.textContent=$t('Önizleme · Yıldız için tekrar uç');
    shoot.disabled = practice || arrived || !frame.stars;
    retry.hidden = !practice && !arrived && !tookPhoto && (frame.stars > 0 || !frame.behind);
  }
  shoot.onclick = () => {
    if (root.hidden || !current || current.arrived || shoot.disabled) return;
    // Journey mutates its point between reports. Sample again at the actual button press.
    const { id, point, rate } = current;
    const frame = gradePhoto(id, point, rate);
    if (!frame) return;
    tookPhoto = true;
    const previous = album.best(id);
    album.best(id, frame.stars);
    refreshAlbum(id);
    const award = album.total() === ids.length * 3 ? $t(' · Albüm tamam!') : frame.stars > previous ? $t(' · Yeni rekor!') : '';
    result.textContent = $t`Son kare · ${frame.stars} yıldız · ${fmtDist(frame.distanceM)}${award}`;
    retry.hidden = false;
  };
  restart.addEventListener('click', resetAttempt);
  retry.onclick = () => restart.click();
  next.onclick = () => {
    if (!nextId) return;
    resetAttempt();
    route.value = nextId;
    route.dispatchEvent(new Event('change', { bubbles: true }));
  };
  doc.addEventListener('keydown', event => {
    if (event.code !== 'KeyF' || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
      event.defaultPrevented || root.hidden || root.closest('[inert]') || shoot.disabled ||
      event.target.closest?.('input, select, textarea, [contenteditable], dialog')) return;
    event.preventDefault();
    shoot.click();
  });
  return { update };
}
