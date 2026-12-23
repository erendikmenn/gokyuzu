// Statistics: the player asked for the tanker and could not have it (`refuel` st=no, CONTRACTS-SF.md §11). Each reason once
// a flight, however often the key is pressed. main.js tells it where no refuelling is loaded (airliners, the helicopter,
// missions, dogfights), runtime.js the rest. why: ac the aircraft cannot take fuel · ground · low (below 80 m) · mission (a
// mission, a dogfight, a followed challenge) · load (the refuelling or its tanker is not there: not loaded yet, or failed).
import { trackEvent } from '../core/telemetry.js';

export function createRefusals(ac, track = trackEvent) {
  const told = new Set();
  return (why) => { if (!told.has(why)) { told.add(why); track('refuel', { st: 'no', ac, why }); } };
}
/** Why there is nothing to call in this flight (main.js: no state.refuel). */
export const whyNone = (state) => (state.def.spec.category !== 'fighter' ? 'ac' : state.mission || state.duel ? 'mission' : 'load');
