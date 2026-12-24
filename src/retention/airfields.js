// "81 meydan": the airfields of the Türkiye map the player has landed on in free flight, each once. Kept only in this browser
// (localStorage `gokyuzu.meydan` = { v, on: { ICAO: 'YYYYMMDD' first landing } }: no account, nothing sent anywhere).
// The landing card (src/ui/landing.js) records a landing and says when it was a new airfield; the big map (src/ui/map.js)
// marks the airfields and counts them. Pure functions and an optional storage: tests/airfields.test.mjs.
import { istanbulDay } from '../missions/util.js';

export const STORE = 'gokyuzu.meydan';
const ICAO = /^[A-Z]{4}$/, DAY = /^\d{8}$/, NEAR = 500;   // m from a runway: a helicopter on the apron has landed there too
let on = null;                                            // this page's list: it counts on when the storage is blocked

const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
function read(s) {
  const out = {};
  try { for (const [k, v] of Object.entries(JSON.parse(s?.getItem(STORE) || '{}')?.on || {})) if (ICAO.test(k) && DAY.test(v)) out[k] = v; } catch { /* unreadable: starts again */ }
  return out;
}
/** { ICAO: day } of every airfield landed on. */
export const landedFields = (s = store()) => (on ||= read(s));
/** The page's list forgotten: read again from the storage. */
export function reload() { on = null; }

/** The first landing on an airfield? Written at once (with what another tab has added). */
export function recordField(icao, s = store(), day = istanbulDay()) {
  if (!ICAO.test(icao || '')) return false;
  on = { ...landedFields(s), ...read(s) };
  if (on[icao]) return false;
  on[icao] = day;
  try { s?.setItem(STORE, JSON.stringify({ v: 1, on })); } catch { /* blocked: this page still knows */ }
  return true;
}
/** How many of the map's airfields are in the list. */
export const countFields = (runways, list = landedFields()) => (runways?.airports || []).reduce((n, a) => n + (list[a.icao] ? 1 : 0), 0);

/** The airfield a rated landing (landing-score.js card, touchdown) belongs to: its runway, for a helicopter also the ground beside one. → ICAO | null */
export function fieldOf(card, td, runways) {
  if (card?.onRunway && card.runway) return card.runway.split(' ')[0];
  if (card?.cat !== 'helicopter' || !td) return null;
  let best = null, near = NEAR;
  for (const a of runways?.airports || []) for (const { ends: [p, q] } of a.runways) {
    const dx = q.x - p.x, dz = q.z - p.z, k = Math.max(0, Math.min(1, ((td.x - p.x) * dx + (td.z - p.z) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(td.x - p.x - k * dx, td.z - p.z - k * dz);
    if (d < near) { near = d; best = a.icao; }
  }
  return best;
}
