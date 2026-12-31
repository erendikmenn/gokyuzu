import { el } from './util.js';
import { $t, tr } from '../i18n/index.js';

// Native menus work with a keyboard, pointer or phone. The runway list below the
// selectors belongs to the departure city, including its local airborne starts.
export function createRoutePicker(parent, { from, to }) {
  const group = el('div', 'gkm-route', parent);
  group.hidden = true;
  function picker(caption) {
    const row = el('label', 'gkm-route-field', group);
    el('span', null, row, caption);
    const input = el('select', null, row);
    input.setAttribute('aria-label', caption);
    return input;
  }
  const origin = picker($t('Kalkış', 'departure'));
  const swap = el('button', 'gkm-route-swap', group, '⇄');
  swap.type = 'button';
  swap.title = $t('Kalkış ve varışı değiştir');
  swap.setAttribute('aria-label', swap.title);
  const target = picker($t('Varış'));
  origin.addEventListener('change', () => from(origin.value));
  target.addEventListener('change', () => to(target.value));
  swap.addEventListener('click', () => { if (target.value) from(target.value); });
  let previous = null;
  // A country's lists carry the map's regions as groups; a map without regions keeps a plain list.
  function groups(input, map) {
    const made = new Map((map.regions || []).filter(r => map.cities.some(c => c.region === r)).map((r) => {
      const g = document.createElement('optgroup');
      g.label = tr(r);
      input.append(g);
      return [r, g];
    }));
    return (city, option) => (made.get(city.region) || input).append(option);
  }
  return function update(map, start, spawns, destination, category) {
    const cities = map?.cities;
    group.hidden = !cities || !start?.city;
    parent.closest('.gkm')?.classList.toggle('gkm-regional', !group.hidden);
    if (group.hidden) { previous = null; return; }
    const need = map.runwayNeed?.[category] || 0;
    if (previous !== start.id + need) {
      previous = start.id + need;
      origin.replaceChildren();
      target.replaceChildren();
      target.add(new Option($t('Serbest uçuş'), ''));
      const narrow = window.matchMedia('(max-width: 360px), (max-width: 750px) and (orientation: landscape)').matches;
      const leave = groups(origin, map), arrive = groups(target, map);
      for (const city of cities) {
        const short = city.longest < need ? $t(' · kısa pist') : '';
        leave(city, new Option(narrow ? tr(city.name) : tr(city.name)+short, city.id));
        if (city.id === start.city) continue;
        const end = spawns.find(s => s.airport === city.airport) || city;
        const km = Math.round((map.distance?.(start, end) ?? Math.hypot(start.x-end.x, start.z-end.z))/1000);
        arrive(city, new Option(narrow ? tr(city.name) : tr(city.name)+' · '+km+' km'+short, city.id));
      }
    }
    origin.value = start.city;
    target.value = destination || '';
    swap.disabled = !destination;
  };
}

export const ROUTE_PICKER_CSS = `
.gkm-route:not([hidden]) { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center; column-gap: 5px; margin-top: calc(10 * var(--u1)); }
.gkm-route-field { position: relative; display: grid; padding: 6px 10px; color: var(--gk-dim);
  background: rgba(134, 168, 213, .075); border: 1px solid rgba(180, 205, 255, .13); border-radius: 10px; cursor: pointer; }
.gkm-route-field:focus-within { outline: 2px solid var(--gk-orange); outline-offset: 1px; }
.gkm-route-field:hover { border-color: rgba(255, 255, 255, .36); }
.gkm-route-field > span { font: 700 9px var(--gk-sans); letter-spacing: .14em; text-transform: uppercase; }
.gkm-route-field::after { content: ''; position: absolute; transform: rotate(45deg); top: 42%; right: 12px; width: 5px; height: 5px;
  border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; pointer-events: none; }
.gkm-route select { border: 0; appearance: none; -webkit-appearance: none; width: 100%; outline: none;
  background: transparent; color: var(--gk-fg); padding: 2px 14px 0 0; margin: 0;
  font: 700 max(12px, calc(14 * var(--u1))) var(--gk-sans); cursor: pointer; color-scheme: dark; }
.gkm-route-swap { border-radius: 50%; width: 33px; height: 33px; border: 1px solid rgba(100,236,216,.3);
  background: rgba(50, 220, 190, .09); color: #6cedd6 !important; cursor: pointer; font: 700 18px var(--gk-sans) !important; }
.gkm-route-swap:disabled { opacity: .34; border-color: transparent; background: transparent; cursor: default; }
.gkm-route-swap:not(:disabled):hover { background: rgba(50,220,190,.2); }
.gkm.gkm-touch .gkm-route { margin-top: 6px; gap: 3px; }
.gkm.gkm-touch .gkm-route-field { padding: 4px 7px; }
.gkm.gkm-touch .gkm-route-field::after { right: 8px; }
.gkm.gkm-touch .gkm-route select { font-size: 12px; padding-right: 10px; }
.gkm-region-start { display: none; }
@media (max-height: 730px) and (max-width: 560px) and (orientation: portrait), (max-height: 370px) and (orientation: landscape) {
  .gkm.gkm-touch.gkm-regional .gkm-side-body { display: flex; flex-direction: column; overflow-y: auto; padding-top: 5px; }
  .gkm.gkm-touch.gkm-regional .gkm-list { order: -1; flex: none; }
  .gkm.gkm-touch.gkm-regional .gkm-spawns, .gkm.gkm-touch.gkm-regional .gkm-pick { display: none; }
  .gkm.gkm-touch.gkm-regional .gkm-region-start { display: block; width: 100%; margin: 0; padding: 4px 8px;
    height: 34px; border: 1px solid rgba(255, 162, 87, .5); color: var(--gk-fg); border-radius: 8px;
    background-color: #241f26; color-scheme: dark; font: 650 12px var(--gk-sans); }
  .gkm.gkm-touch.gkm-regional .gkm-side-map { flex-wrap: nowrap; }
  .gkm.gkm-touch.gkm-regional .gkm-tod button span, .gkm.gkm-touch.gkm-regional .gkm-set-i { display: none; }
  .gkm.gkm-touch.gkm-regional .gkm-tod button { padding: 3px 6px; }
  .gkm.gkm-touch.gkm-regional .gkm-sets { flex: 1 1 0; min-width: 0; gap: 3px; }
  .gkm.gkm-touch.gkm-regional .gkm-set { grid-template-columns: 34px minmax(0,1fr); gap: 2px; }
  .gkm.gkm-touch.gkm-regional .gkm-set > .gkm-h { display: block; font-size: 9px; }
  .gkm.gkm-touch.gkm-regional .gkm-seg button { min-height: 25px; font-size: 11px !important; padding: 3px 0; }
}
`;
