// A chosen load on its way: as text (the menu's store, a ?stores= link), checked, and as what the flight model and the cockpit get
// (./loaded-spec.js). Pure, runs in Node.
//   readLoad('f16', 'hava')                  → that preset's load
//   readLoad('f16', '1:aim120c,9:aim120c')   → { 1: 'aim120c', 9: 'aim120c' }; null for none or for one that does not fit
//   writeLoad(load)                          → the text again
//   flightLoad('f16', load)                  → { mass, drag, fuel, list } for loadedSpec
//   sharedLoad('f16', anything)             → the text of a load that fits this aircraft, or '' (what a page tells an online room: asked by the server and by every page that draws it)
//   overweight(spec, 'f16', load)            → kg above the greatest take-off weight with full tanks, 0 when it may fly
import { checkLoad, loadDrag, loadFuel, loadList, loadMass, presetOf } from './mounts.js';

export function readLoad(aircraftId, text) {
  if (!text || text === 'sade') return null;
  const preset = presetOf(aircraftId, text);
  if (preset) return preset.load;
  const load = {};
  for (const part of String(text).split(',')) {
    const m = /^(\d{1,2}):([a-z0-9]{2,12})$/.exec(part);
    if (!m) return null;
    load[m[1]] = m[2];
  }
  return checkLoad(aircraftId, load).length ? null : load;
}

export const writeLoad = (load) => Object.keys(load || {}).filter((k) => load[k]).sort((a, b) => a - b).map((k) => `${k}:${load[k]}`).join(',');

export function sharedLoad(aircraftId, text) {
  const load = typeof text === 'string' && text.length <= 200 ? readLoad(aircraftId, text) : null;
  return load ? writeLoad(load) : '';
}

export const flightLoad = (aircraftId, load) => ({ mass: loadMass(aircraftId, load), drag: loadDrag(aircraftId, load), fuel: loadFuel(aircraftId, load), list: loadList(aircraftId, load) });

export const overweight = (spec, aircraftId, load) => Math.max(0, spec.mass.typical + loadMass(aircraftId, load) + loadFuel(aircraftId, load) - spec.mass.mtow);
