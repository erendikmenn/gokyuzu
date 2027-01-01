// The armourer's page of the menu: which store hangs on which station (src/weapons/mounts.js), with the weight the flight will
// have. A dialog of its own chunk, opened by the menu's "Mühimmat" row. The aircraft is drawn from behind, left wing left.
//   openLoadout({ aircraft, spec, text }) → Promise: the load as text ('sade': none, a preset's id, '1:aim120c,…'), or null when left as it was
//   loadoutName(aircraftId, text)         → what the row shows
import { el } from './util.js';
import { injectCSS } from './styles.js';
import { $t } from '../i18n/index.js';
import { PRESETS, checkLoad, countOf, loadDrag, loadFuel, loadMass, presetOf, stationsOf, storeOf } from '../weapons/mounts.js';
import { overweight, readLoad, writeLoad } from '../weapons/carry.js';

/** The presets that are not simply called after their store. */
const NAMES = { hava: $t('Hava-hava'), yerli: $t('Gökdoğan ve Bozdoğan'), ic: $t('İç yuvalar') };
const nameOf = (p) => NAMES[p.id] ?? p.name;
const KIND = { tank370: $t('370 galonluk tank'), tank600: $t('600 galonluk tank') };
const storeName = (id) => KIND[id] ?? storeOf(id)?.name ?? id;

/** Without a load the F-4 keeps the three empty tanks of its model, so that choice is not called clean. */
const bareName = (id) => (id === 'f4' ? $t('Boş tanklarla') : $t('Temiz'));
export const fits = (aircraftId, text, spec) => { const load = readLoad(aircraftId, text); return text === 'sade' || !!load && !(spec && overweight(spec, aircraftId, load) > 0); };

export function loadoutName(aircraftId, text) {
  const p = presetOf(aircraftId, text);
  return p ? nameOf(p) : readLoad(aircraftId, text) ? $t('Kendi seçimim') : bareName(aircraftId);
}

const armed = load => Object.values(load || {}).some(k => k && !storeOf(k).fuelKg);
export const hasAmmo = (id, text) => armed(readLoad(id, text));

const CSS = `
.gkld { width: min(760px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); box-sizing: border-box; padding: 18px 20px; border: 1px solid rgba(255, 255, 255, .14); border-radius: 18px;
  background: #0d141f; color: #e8f0fc; font: 500 14px/1.4 var(--gk-font, system-ui, sans-serif); overflow: auto; }
.gkld::backdrop { background: rgba(4, 8, 14, .66); }
.gkld h2 { margin: 0 0 2px; font-size: 19px; }
.gkld p { margin: 0; color: #a9b8cb; font-size: 12.5px; }
.gkld-presets { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0; }
.gkld button { font: inherit; color: inherit; cursor: pointer; border: 1px solid rgba(255, 255, 255, .16); border-radius: 10px; background: rgba(255, 255, 255, .05); padding: 7px 12px; min-height: 36px; }
.gkld button[aria-pressed=true] { border-color: #ff8250; background: rgba(255, 107, 61, .16); color: #ffe2d2; }
.gkld button:focus-visible, .gkld select:focus-visible, .gkld input:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.gkld-wings { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; }
.gkld-wings > div { display: grid; gap: 6px; align-content: start; }
.gkld-mid { grid-column: 1 / -1; }
.gkld label.st { display: grid; grid-template-columns: 34px minmax(0, 1fr); align-items: center; gap: 8px; }
.gkld label.st b { text-align: center; padding: 6px 0; border-radius: 8px; background: rgba(255, 255, 255, .07); font-size: 13px; }
.gkld select { width: 100%; min-width: 0; min-height: 36px; padding: 6px 8px; border-radius: 9px; border: 1px solid rgba(255, 255, 255, .16); background: #162131; color: inherit; font: inherit; }
.gkld label.bad select { border-color: #ff6b5e; }
.gkld-options { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 24px; margin: 10px 0; }
.gkld-same { display: flex; align-items: center; gap: 8px; min-height: 32px; cursor: pointer; }
.gkld-same input { width: 18px; height: 18px; }
.gkld:not(.gkw-editor) { accent-color: #ff8250; }
.gkld-same:has(:disabled) { color: #98a7ba; cursor: default; }
.gkld-same:has(:checked:enabled).gkld-ammo { color: #ffb48e; }
.gkld-sum { display: flex; flex-wrap: wrap; gap: 4px 20px; padding: 10px 12px; border-radius: 10px; background: rgba(255, 255, 255, .05); font-variant-numeric: tabular-nums; }
.gkld-warn { min-height: 1.4em; margin-top: 8px !important; color: #ffb09f !important; }
.gkld-end { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
.gkld-end .go { background: #ff6b3d; border-color: #ff6b3d; color: #1a0b04; font-weight: 700; }
.gkld-end .go:disabled { opacity: .45; cursor: default; }
@media (pointer: coarse) { .gkld button, .gkld select, .gkld-same { min-height: 44px; } }
@media (max-height: 620px) {
  .gkld:not(.gkw-editor) { scroll-padding-bottom: 66px; }
  .gkld:not(.gkw-editor) .gkld-end { position: sticky; bottom: -18px; padding: 8px 0; background: #0d141f; border-top: 1px solid #ffffff20; }
}
@media (max-width: 520px) { .gkld { padding: 14px 12px; } .gkld-wings { gap: 6px 8px; } .gkld label.st { grid-template-columns: 26px minmax(0, 1fr); gap: 5px; } .gkld select { font-size: 12.5px; padding: 6px 4px; } }
`;

export function openLoadout({ aircraft, spec, text, rearm = false, ammo, onAmmo }) {
  injectCSS('gk-loadout', CSS);
  const id = aircraft.id, stations = stationsOf(id), box = el('dialog', 'gkld', document.body), back = document.activeElement;
  if (rearm) box.classList.add('gkw-editor');
  let load = { ...readLoad(id, text) }, same = stations.every((s) => !s.side || load[s.id] === load[twin(s)?.id]);
  function twin(s) { return stations.find((t) => t.side === -s.side && t.side && Math.abs(t.x + s.x) < 1e-6 && t.z === s.z); }
  const h = el('h2', null, box, $t`Mühimmat · ${aircraft.name}`);
  h.id = 'gkld-h'; box.setAttribute('aria-labelledby', h.id);
  el('p', null, box, rearm ? $t('Hazır bir yük seç veya istasyonları düzenle. En az bir füze veya bomba seçmelisin.') : $t('Yük uçağı ağırlaştırır ve yavaşlatır. Tek kişilik serbest uçuşta F7 ile mühimmat seç. Havada F8 ile kilitlen, ⌫ (Backspace) ile ateşle veya bırak. Mühimmat bitince F9 ile ikmal iste.'));
  if (id === 'kaan') el('p', null, box, $t('KAAN’ın istasyonları açıklanan bilgilere göre tahmindir; gövde içindeki yük görünmez.'));
  else if (stations.some(s => s.bay)) el('p', null, box, $t('Gövde içindeki mühimmat ateşlenene kadar dışarıdan görünmez.'));
  const chips = el('div', 'gkld-presets', box), buttons = new Map();
  for (const p of [{ id: 'sade', name: bareName(id), load: {} }, ...PRESETS[id]]) {
    const b = el('button', null, chips, nameOf(p));
    b.type = 'button';
    b.addEventListener('click', () => { load = { ...p.load }; paint(); });
    buttons.set(b, writeLoad(p.load));
  }
  const options = el('div', 'gkld-options', box);
  const wings = el('div', 'gkld-wings', box), left = el('div', null, wings), right = el('div', null, wings), middle = el('div', 'gkld-mid', wings);
  const picks = new Map();
  for (const s of [...stations].sort((a, b) => Math.abs(b.x) - Math.abs(a.x))) {
    const row = el('label', 'st', s.side < 0 ? left : s.side > 0 ? right : middle);
    el('b', null, row, s.label);
    const pick = el('select', null, row);
    pick.setAttribute('aria-label', s.bay ? $t`Gövde içi, yuva ${s.label}` : s.side < 0 ? $t`Sol kanat, istasyon ${s.label}` : s.side > 0 ? $t`Sağ kanat, istasyon ${s.label}` : $t`Gövde altı, istasyon ${s.label}`);
    el('option', null, pick, $t('Boş', 'station')).value = '';
    for (const k of s.takes) { const n = countOf(s, k); el('option', null, pick, (n > 1 ? `${n} × ` : '') + storeName(k)).value = k; }
    pick.addEventListener('change', () => {
      const t = same && twin(s);
      for (const at of t ? [s, t] : [s]) { if (pick.value) load[at.id] = pick.value; else delete load[at.id]; }
      paint();
    });
    picks.set(s.id, { row, pick });
  }
  const sameRow = el('label', 'gkld-same', options), tick = el('input', null, sameRow);
  tick.type = 'checkbox'; tick.checked = same;
  el('span', null, sameRow, $t('İki kanat aynı'));
  tick.addEventListener('change', () => {
    same = tick.checked;
    if (same) for (const s of stations) if (s.side < 0) { const t = twin(s); if (t) { if (load[s.id]) load[t.id] = load[s.id]; else delete load[t.id]; } }
    paint();
  });
  let infinite;
  if (!rearm) {
    const row = el('label', 'gkld-same gkld-ammo', options);
    infinite = el('input', null, row);
    infinite.type = 'checkbox';
    infinite.checked = ammo === 'unlimited';
    el('span', null, row, $t('Sınırsız mühimmat'));
    el('b', null, row, '∞').setAttribute('aria-hidden', 'true');
    row.title = $t('Tek kişilik serbest uçuşta füzeler, bombalar ve top mermileri tükenmez.');
  }
  const sum = el('div', 'gkld-sum', box), warn = el('p', 'gkld-warn', box), end = el('div', 'gkld-end', box);
  warn.setAttribute('role', 'status');
  const no = el('button', null, end, $t('Vazgeç')), ok = el('button', 'go', end, rearm ? $t('Seçimi kullan') : $t('Tak'));
  no.type = ok.type = 'button';

  const kg = (v) => `${Math.round(v).toLocaleString(document.documentElement.lang || 'tr')} kg`;
  function paint() {
    const now = writeLoad(load), bad = checkLoad(id, load), over = overweight(spec, id, load);
    for (const [b, t] of buttons) b.setAttribute('aria-pressed', String(t === now));
    for (const [k, { row, pick }] of picks) { pick.value = load[k] || ''; row.classList.toggle('bad', bad.some((p) => p.station === k)); }
    sum.textContent = '';
    el('span', null, sum, $t`Yük: ${kg(loadMass(id, load))}`);
    if (loadFuel(id, load)) el('span', null, sum, $t`Tanklardaki yakıt: ${kg(loadFuel(id, load))}`);
    el('span', null, sum, $t`Kalkış: ${kg(spec.mass.typical + loadMass(id, load) + loadFuel(id, load))} / ${kg(spec.mass.mtow)}`);
    el('span', null, sum, $t`Sürükleme: +%${Math.round(100 * loadDrag(id, load) / (spec.wingArea * (spec.aero.CD0Mach ? spec.aero.CD0Mach.y[0] : spec.aero.CD0)))}`);
    warn.textContent = over > 0 ? $t`${kg(over)} fazla: bu ağırlıkla kalkamaz` : bad.length ? $t`İstasyon ${bad[0].station}: buraya takılmaz`
      : stations.some((s) => s.side && load[s.id] !== load[twin(s)?.id]) ? $t('Tek yana takılan yük uçağı yana yatırmaz.') : id === 'f4' && !now ? $t('Hiçbir şey seçmezsen üç boş tank takılı kalır.') : '';
    if (infinite) infinite.disabled = !armed(load);
    ok.disabled = over > 0 || bad.length > 0 || (rearm && !armed(load));
  }
  paint();
  box.addEventListener('keydown', (e) => e.stopPropagation());   // (not on to the game; the menu listens before this and rests by shared.modalOpen; Esc closes the dialog by itself)
  return new Promise((resolve) => {
    let result = null;
    no.addEventListener('click', () => box.close());
    ok.addEventListener('click', () => {
      const now = writeLoad(load), p = PRESETS[id].find((k) => writeLoad(k.load) === now);
      result = !now ? 'sade' : p ? p.id : now;
      if (infinite && !infinite.disabled) onAmmo?.(infinite.checked ? 'unlimited' : 'limited');
      box.close();
    });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { box.remove(); back?.focus?.(); resolve(result); });
    box.showModal();
  });
}
