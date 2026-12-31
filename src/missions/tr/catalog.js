// Türkiye's missions (CONTRACTS-SF.md §12.2): the list the menu, the runtime and tests/missions-tr.test.mjs read. The missions
// are written in five files beside this one, by kind; a definition has the fields of src/missions/catalog.js, and
//   build(params) → { start, objectives, limit?, score, stars, route?, routeKt?, failures?, props?, weather?, sun?, systems?, … }
//     sun      { el, az } degrees: the mission's own sun (sunrise, evening); without it the map's day
//     air      { haze, snowLine }: its own air and snow (haze: times the day's; snowLine: metres, terrain-material.js)
//     destination 'LTAC': a whole flight; the map plans the autopilot's route to that airfield with the approach
//     systems  ['air', 'combat', 'rescue', 'show', 'snow', 'sound']: what it needs beyond objectives (src/missions/systems/index.js)
//   night: true (or built.night: decided with the parameters) · livery: '<id>' the paint it is flown in ('' = the plain one) · noFlares: true
//     (without a livery: the pilot's own paint, and PAINT below when he flies the standard one, which carries foreign marks)
//   tribute: { line, date, share? }   a commemorative flight: no score, stars, time limit or "başarısız"; the run ends with this
//     sentence. Hitting the ground goes dark and starts over. No flares.
//   on: ['0318', …]   the days (month, day) it is "Günün görevi"; tributes come up on their own days only
// Geometry comes from runways.json and src/missions/tr/geo.js; no DOM, no three.js.
import { hashString, rng, istanbulDay, parseDay } from '../util.js';
import { useRunways } from './geo.js';
import { MISSIONS as REMEMBER } from './remember.js';
import { MISSIONS as ALERT } from './alert.js';
import { MISSIONS as COMBAT } from './combat.js';
import { MISSIONS as RESCUE } from './rescue.js';
import { MISSIONS as ROUTES, BRIDGES } from './routes.js';
import { $t, DECIMAL, THOUSANDS } from '../../i18n/index.js';

export { useRunways, BRIDGES };
export const MAP_ID = 'tr';
// This map has missions but no dedicated free-flight challenge module.
export const HAS_CHALLENGES = false;

export const MISSIONS = [...ROUTES, ...ALERT, ...COMBAT, ...RESCUE, ...REMEMBER];
export const missionById = (id) => MISSIONS.find((m) => m.id === id) || null;

/** Turkish paint of a mission without its own `livery` (assets/aircraft/<id>/liveries.json). */
const PAINT = { f16: 'gri', f4: 'panterler', nf5: 'turkishstars', uh60: 'kkk' };

const dots = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS);
const km = (m) => (m / 1000).toFixed(1).replace('.', DECIMAL).replace(`${DECIMAL}0`, '');

/** A playable mission: the definition built with its parameters (daily: the day's variation), {placeholders} filled. */
export function buildMission(id, day = null) {
  const def = missionById(id);
  if (!def) return null;
  const d = parseDay(day);
  const params = { ...def.params, ...(d && def.daily ? def.daily(rng(hashString(`gokyuzu-var-${d}-${id}`))) : {}) };
  const built = def.build(params), w = built.weather || null;
  const wind = w && w.windKt ? $t`${String(w.windFromDeg).padStart(3, '0')}° ${w.windKt} kt${w.gustKt > w.windKt ? $t`, hamle ${w.gustKt} kt` : ''}` : '';
  const fill = (s) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => {
    if (k === 'alt') return dots(params.altFt ?? built.altFt);
    if (k === 'dist') return km(built.dist ?? params.dist ?? 0);
    if (k === 'wind') return wind;
    const v = built.text?.[k] ?? params[k];
    return v != null ? String(v) : m;
  });
  const m = {
    ...built, id, def, day: d, params, map: MAP_ID, title: def.title, short: def.short, aircraft: def.aircraft, level: def.level, minutes: def.minutes,
    teaches: def.teaches, brief: fill(def.brief), touchBrief: fill(def.touchBrief), goal: fill(def.goal), note: d && def.dailyNote ? def.dailyNote(params) : '',
    night: !!(built.night ?? def.night), conditions: [built.night ?? def.night ? $t('Gece') : '', wind && $t`Rüzgâr ${wind}`, built.sky || ''].filter(Boolean).join(' · '),
    board: null,   // the ranking service does not know this map's missions yet
    noFlares: !!(def.noFlares || def.tribute),
  };
  if (def.radio !== undefined && m.radio === undefined) m.radio = def.radio;      // what may be said on the radio (systems/sound/radio-lines.js)
  if (def.livery != null) m.livery = def.livery;
  else if (PAINT[def.aircraft]) m.paint = PAINT[def.aircraft];
  if (def.tribute) { m.tribute = def.tribute; m.score = {}; m.stars = [0, 0, 0]; delete m.limit; }
  return m;
}

// ---- daily mission: a memorial day's own flight, else every scored mission once per cycle in a shuffled order ----
const DAY0 = Date.UTC(2026, 0, 1);
const dayIndex = (d) => Math.round((Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)) - DAY0) / 86400e3);
const pool = MISSIONS.filter((m) => !m.tribute).map((m) => m.id);
function order(cycle) {
  const ids = pool.slice(), r = rng(hashString(`gokyuzu-tr-daily-cycle-${cycle}`));
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids;
}
/** The memorial day's own flight, else null (day: index from DAY0). */
const ownFlight = (i) => { const md = new Date(DAY0 + i * 86400e3).toISOString().slice(5, 10).replace('-', ''); return MISSIONS.find((m) => m.on && m.on.includes(md))?.id ?? null; };
function inOrder(i) {
  const n = pool.length, cycle = Math.floor(i / n), o = order(cycle);
  if (n > 2 && o[0] === order(cycle - 1)[n - 1]) [o[0], o[1]] = [o[1], o[0]];   // never the same one two days running
  return o[((i % n) + n) % n];
}
/** Its turn falls beside the memorial day it belongs to: it changes places with the day after. */
const beside = (i) => { const id = inOrder(i); return id === ownFlight(i - 1) || id === ownFlight(i + 1); };
export function dailyMissionId(day = istanbulDay()) {
  const i = dayIndex(parseDay(day) || istanbulDay());
  return ownFlight(i) ?? (beside(i) ? inOrder(i + 1) : beside(i - 1) ? inOrder(i - 1) : inOrder(i));
}
