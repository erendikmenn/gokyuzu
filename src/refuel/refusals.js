// Statistics: the player asked for the tanker and could not have it (`refuel` st=no, CONTRACTS-SF.md §11). Each reason once
// a flight, however often it is asked for. main.js asks here where no refuelling is loaded (airliners, the helicopter, missions,
// dogfights, a challenge started from the menu), runtime.js tells the rest. why: ac the aircraft cannot take fuel · ground ·
// low (below 80 m) · mission (a mission, a dogfight, a followed challenge) · wait (the refuelling is still being loaded) ·
// load (it or its tanker could not be loaded).
import { trackEvent } from '../core/telemetry.js';

/** The aircraft with a receptacle (receivers.js has them with their drawing, too much for the first load; one test holds both together). */
export const RECEIVERS = new Set(['f4', 'f16', 'f22', 'f35', 'kaan']);

export function createRefusals(ac, track = trackEvent) {
  const told = new Set();
  return (why) => { if (!told.has(why)) { told.add(why); track('refuel', { st: 'no', ac, why }); } };
}
/** At the start of a flight: why there is nothing to call yet. followed: the menu started it for a challenge. */
export const whyNone = (state, followed) => (!RECEIVERS.has(state.def.id) ? 'ac' : state.mission || state.duel || followed ? 'mission' : 'wait');
/** The key in a flight without a refuelling; it means nothing in the menu, a pause, the map, a card, or after a crash. */
export function askedInVain(state, mapOpen) {
  if (state.readyAt && !state.paused && !state.helpVisible && !mapOpen && !state.halted && !state.leaving && !state.mission?.hold && !state.view?.crashed) state.noRefuel?.(state.noRefuelWhy);
}
