// Two small local slots. Rotate only a checked record from the same flight. The last good save
// remains usable if the new write fails, storage is full or the most recent JSON is damaged.
import { checkpoint, validCheckpoint } from './long-haul-save.js';

export const SAVE_KEY = 'gokyuzu.long-haul';
const BACKUP = SAVE_KEY + '.previous';
const MAX = 160000;

// Keep deep links to other flights, missions, duels and online rooms independent of the saved free flight.
export function offerCheckpoint(params, s) {
  if (!s || params.has('oda') || params.has('mission') || params.has('mode') || params.has('daily') || params.get('sim') === 'worker') return false;
  return ['map', 'aircraft', 'spawn'].every((k) => !params.has(k) || params.get(k) === s[k]);
}
function decode(raw) {
  try {
    if (!raw || raw.length > MAX) return null;
    const s = JSON.parse(raw);
    return validCheckpoint(s) ? s : null;
  } catch { return null; }
}

function allowBackup(raw) {
  if (!raw || raw.length > MAX) return false;
  try {
    const s = JSON.parse(raw);
    return s?.v === 1 && s.status === 'airborne' && !s.crashed && !s.onGround && !s.ended && !s.ditched;
  } catch { return true; }   // truncated JSON
}

export function openCruiseStore() {
  let raw, previous;
  try { raw = localStorage.getItem(SAVE_KEY); previous = localStorage.getItem(BACKUP); } catch { /* blocked */ }
  const latest = decode(raw), older = allowBackup(raw) ? decode(previous) : null;
  const sameFlight = !latest || (older && latest.aircraft === older.aircraft && latest.map === older.map && latest.spawn === older.spawn);
  let rotate = !!latest;
  return {
    latest: latest || older || null,
    backup: latest && sameFlight ? older : null,
    recovered: !!(!latest && older),
    // An older tab must not overwrite or clear a flight saved more recently elsewhere.
    current() { try { return localStorage.getItem(SAVE_KEY) === raw; } catch { return false; } },
    // The primary passed schema checks but failed a later world / aircraft check. Do not put it over the good backup.
    rolledBack() { rotate = false; },
    get occupied() { return !!(raw && (latest || older)); },
    write(s, first = false) {
      try {
        if (!this.current() || (first && this.occupied) || !validCheckpoint(s)) return false;
        // Two tabs can save exactly the same paused pose in the same millisecond.
        const next = JSON.stringify({ ...s, revision: Math.random().toString(36) });
        if (next.length > MAX) return false;
        if (first) localStorage.removeItem(BACKUP);
        else if (rotate) localStorage.setItem(BACKUP, raw);
        localStorage.setItem(SAVE_KEY, next);
        raw = next;
        rotate = true;
        return true;
      } catch { return false; }
    },
    clear() {
      try {
        if (!this.current()) return false;
        localStorage.removeItem(SAVE_KEY);   // no primary: never resurrect a backup
        raw = null;
        rotate = false;
        localStorage.removeItem(BACKUP);
        return true;
      } catch { return false; }
    },
  };
}

// No interval or storage work during ordinary flight. An explicit save or the first speed selection
// starts the recorder. A touchdown, crash, ditch, restart or intentional exit ends this flight.
export function createRecorder(state, store, restored = false) {
  let timer = null, resets = state.view.resets;
  function end() {
    if (timer === null) return;
    clearInterval(timer);
    timer = null;
    store.clear();
  }
  function arm() {
    resets = state.view.resets;
    timer = setInterval(() => {
      if (!state.paused && !document.hidden) save();
    }, 30000);
  }
  function save() {
    const f = state.view;
    if (timer !== null && (f.resets !== resets || f.crashed || f.onGround || f.ditched || state.ended)) { end(); return 'ended'; }
    const s = checkpoint(state);
    if (!s) return 'unsafe';
    if (timer === null && store.occupied) return 'occupied';
    if (!store.write(s, timer === null)) return 'storage';
    if (timer === null) arm();
    state.longHaulUsed = true;
    return 'saved';
  }
  if (restored) arm();
  return {
    get active() { return timer !== null; },
    save, end,
    flush() { if (timer !== null) return save(); },
  };
}
