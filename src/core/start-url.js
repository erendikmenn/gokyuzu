// The address that starts the chosen flight again, after a loading error ("Tekrar dene", src/app/main.js) and after a lost picture
// (src/core/gpu-guard.js). One list for both: each kept its own, and a picture lost under the loading screen came back without the
// mission, the duel, the paint and the destination that had been chosen.
import { savedFlight } from './gpu-resume.js';

/** Is the flight on its way? Not while a mission's or duel's card is up or its countdown runs: that one starts again from its beginning. */
export const underWay = (state) => !!(state.flight && state.readyAt) && !['brief', 'countdown'].includes(state.mission?.phase);

const CHOSEN = ['aircraft', 'spawn', 'mission', 'daily', 'mode', 'difficulty', 'round', 'city', 'livery', 'stores', 'ammo', 'to', 'night', 'fuel'];

/**
 * Write what was chosen into `q` (URLSearchParams), over whatever an older choice left there. Nothing chosen yet: `q` stays as it is.
 * A flight already on its way comes back as free flight from where it was (src/core/gpu-resume.js): its mission or duel is not named,
 * a refresh later would start it from the beginning. Where the flight could not be saved it does start from the beginning.
 */
export function writeChoice(q, state) {
  const c = state.choice;
  if (!c) return q;
  const again = !(underWay(state) && savedFlight());
  for (const k of CHOSEN) q.delete(k);
  if (c.map) q.set('map', c.map);   // (the spawn's coordinates belong to it)
  if (state.fuelUnlimited) q.set('fuel', 'unlimited');
  if (again && c.mission) {   // (it brings its own aircraft, start and time of day)
    q.set('mission', c.mission.id);
    if (c.mission.daily) q.set('daily', c.mission.daily);
    return q;
  }
  q.set('aircraft', c.aircraftId); q.set('spawn', c.spawnId);
  if (state.night) q.set('night', '1');
  if (again && c.duel) {
    q.set('mode', 'dogfight'); q.set('difficulty', c.duel);
    if (c.duelAmmo === 'unlimited') q.set('ammo', c.duelAmmo);
    if (c.round != null) q.set('round', String(c.round));
  }
  if (c.livery != null) q.set('livery', c.livery);   // ('' = the standard paint, kept: no livery= means the aircraft's own choice)
  if (c.stores && c.stores !== 'sade' && !c.duel && !c.mission) {
    q.set('stores', c.stores);
    if (c.ammo === 'unlimited') q.set('ammo', c.ammo);
  }
  if (c.destination) q.set('to', c.destination);
  return q;
}
