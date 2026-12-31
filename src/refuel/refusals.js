// Statistics: the player asked for the tanker and could not have it (`refuel` st=no, CONTRACTS-SF.md §11). Each reason once
// a flight, however often it is asked for. main.js asks here where no refuelling is loaded (airliners, the helicopter, missions,
// dogfights, a challenge started from the menu), runtime.js tells the rest. why: ac the aircraft cannot take fuel · ground ·
// low (below 80 m) · mission (a mission, a dogfight, a followed challenge) · wait (the refuelling is still being loaded) ·
// load (it or its tanker could not be loaded).
import { trackEvent } from '../core/telemetry.js';
import { $t } from '../i18n/index.js';

/** The aircraft with a receptacle (receivers.js has them with their drawing, too much for the first load; one test holds both together). */
export const RECEIVERS = new Set(['f4', 'f16', 'f22', 'f35', 'kaan']);

export function createRefusals(ac, track = trackEvent) {
  const told = new Set();
  return (why) => { if (!told.has(why)) { told.add(why); track('refuel', { st: 'no', ac, why }); } };
}
/** At the start of a flight: why there is nothing to call yet. followed: the menu started it for a challenge. */
export const whyNone = (state, followed) => (!RECEIVERS.has(state.def.id) ? 'ac' : state.mission || state.duel || followed ? 'mission' : 'wait');
/** Does the key mean anything now? Not in the menu, a pause, the map, a card, or after a crash. */
export const listens = (state, mapOpen) => !!(state.readyAt && !state.paused && !state.helpVisible && !mapOpen && !state.halted && !state.leaving && !state.mission?.hold && !state.view?.crashed);
/** The key in a flight without a refuelling. */
export function askedInVain(state, mapOpen) { if (listens(state, mapOpen)) state.noRefuel?.(state.noRefuelWhy); }

/**
 * The refuelling is loaded in a quiet moment after the start. Who calls the tanker before that is told so, has it loaded at once and the
 * call answered when it is there; where it could not be loaded, the next call tries again (some browsers keep a failed module: then it fails at once).
 * load: () => Promise of the refuelling (nothing: this flight is over) · say: (text, ms) · failed: (error, called)
 * able: false for an aircraft that cannot take fuel (nothing is promised, the refuelling says why)
 * forget(): the flight begins again; what was asked for in the last one is not answered in this one
 */
export function onCall({ load, say, failed, able = true }) {
  let loading = null, called = false;
  const begin = () => (loading ??= load().then((refuel) => { if (refuel && called) refuel.answer(); }, (e) => {
    const was = called; loading = null; called = false;
    if (was) say($t('İkmal yüklenemedi'), 2400);
    failed(e, was);
  }));
  return { begin, call() { if (!called && able) say($t('İkmal hazırlanıyor…'), 1500); called = true; return begin(); }, forget() { called = false; } };
}
