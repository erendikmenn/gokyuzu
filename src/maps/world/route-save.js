// A single browser-local WORLD route. Never serialize the directory, a Three.js frame or a clock.
import { createJourney } from './journey.js';
import { greatCircle } from './geo.js';

export const ROUTE_KEY = 'gokyuzu.world-route';
const MAX_LENGTH = 1024;
const fix = ({ id, lat, lon }) => ({ id, lat, lon });
const validFix = f => Number.isFinite(f?.lat) && Math.abs(f.lat) <= 90 && Number.isFinite(f.lon) &&
  Math.abs(f.lon) <= 180 && typeof f.id === 'string' && f.id.length <= 16 &&
  /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(f.id);

function decode(raw, presets) {
  if (!raw || raw.length > MAX_LENGTH) return null;
  try {
    const s = JSON.parse(raw);
    if (s?.v !== 1 || typeof s.id !== 'string') return null;
    let fields;
    if (s.id === 'catalog') {
      if (!Array.isArray(s.fields) || s.fields.length !== 2 || !s.fields.every(validFix)) return null;
      fields = s.fields.map(fix);
      if (fields[0].id === fields[1].id || greatCircle(...fields).distanceM < 1) return null;
    } else {
      fields = presets.get(s.id);
      if (!fields || s.fields !== undefined) return null;
    }
    const flight = createJourney(...fields);
    if (!flight.restore(s.state)) return null;
    if (s.practice) flight.practice=true;
    return { id: s.id, fields, flight, practice:!!s.practice, direct: !!s.state.directFrom };
  } catch { return null; }
}

// A newly opened page only observes an occupied slot. Its default route, including any URL
// override, cannot claim or clear it. Check for another tab's writes before each mutation.
export function openRouteSave(presets, storage = () => localStorage) {
  let raw, pending, owned = false, problem = '';
  try {
    raw = storage().getItem(ROUTE_KEY);
    pending = decode(raw, presets);
    if (raw !== null && !pending) problem = 'invalid';
  } catch { problem = 'storage'; }

  function current() {
    if (raw === undefined) return false;
    if (storage().getItem(ROUTE_KEY) === raw) return true;
    problem = 'changed';
    return false;
  }

  return {
    get pending() { return pending; },
    get problem() { return problem; },
    get protected() { return !owned && raw !== null; },
    get owned() { return owned; },
    resume() {
      try {
        if (!pending || !current()) return null;
        const saved = pending;
        pending = null;
        owned = true;
        problem = '';
        return saved;
      } catch { problem = 'storage'; return null; }
    },
    save(id, flight, fields, replace = false) {
      if (this.protected && !replace) return false;
      try {
        const next = JSON.stringify({ v: 1, id, fields: id === 'catalog' ? fields.map(fix) : undefined,
          ...(flight.practice?{practice:true}:{}), state: flight.snapshot() });
        if (!decode(next, presets)) { problem = 'invalid'; return false; }
        if (!current()) return false;
        if (raw !== next) storage().setItem(ROUTE_KEY, next);
        raw = next;
        pending = null;
        owned = true;
        problem = '';
        return true;
      } catch { problem = 'storage'; return false; }
    },
    // Switching routes keeps a resume offer. Only arrival or restart of the owner retires it.
    leave() {
      if (owned) pending = decode(raw, presets);
      owned = false;
    },
    finish() {
      if (!owned) return false;
      try {
        if (!current()) return false;
        storage().removeItem(ROUTE_KEY);
        raw = null;
        owned = false;
        problem = '';
        return true;
      } catch { problem = 'storage'; return false; }
    },
  };
}
