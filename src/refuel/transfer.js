import { HOLD_TIME } from './meeting.js';

// Commit only whole seconds of contact. At most one command can be in flight.
// Each fraction applies to the remaining capacity on the actual model, so
// fuel consumed while linked is included in subsequent increments.
export function createTransfer({ state, flight, current, failed, completed }) {
  const capacity = state.def.spec.mass.fuelCapacity;
  let confirmed = 0, waiting = false, kg = 0;
  let startFuel = null, startTick = 0;
  const done = () => confirmed >= HOLD_TIME;
  function advance(held, linked = true) {
    if (!linked) {
      // A new connection starts from the live gauge. Never catch up fuel
      // burned during a detour with one sudden jump.
      startFuel = null;
      return;
    }
    if (waiting || done() || !current() || !Number.isFinite(held)) return;
    if (startFuel === null && Number.isFinite(flight.fuel)) {
      startFuel = flight.fuel;
      startTick = confirmed;
    }
    const next = Math.min(HOLD_TIME, Math.floor(held));
    if (next <= confirmed) return;
    if (state.fuelUnlimited) {
      confirmed = next;
      if (done()) completed(0);
      return;
    }
    const before = flight.fuel, previous = state.refuelUsed;
    if (!Number.isFinite(before) || !(capacity > 0)) return failed();
    const final = next === HOLD_TIME;
    const free = Math.max(0, capacity-before);
    // Move the live gauge along a straight ramp even with the engines on.
    // The model clamps against its own current mass, not a predicted value.
    const goal = startFuel + (capacity-startFuel)*(next-startTick)/(HOLD_TIME-startTick);
    const linear = (next-confirmed)/(HOLD_TIME-confirmed);
    const fraction = final ? 1 : free > 0 ? Math.min(1,Math.max(linear,(goal-before)/free)) : linear;
    const amount = free*fraction;
    waiting = true;
    state.refuelUsed = true;
    const accepted = flight.command('refill', fraction);
    // The worker returns a prediction. Wait until the corresponding snapshot
    // is observable, and never let a late reply modify a subsequent flight.
    state.simHost.afterSync(() => {
      if (!current()) return;
      waiting = false;
      const after = flight.fuel;
      // Allow for consumption in an overlapping simulation step, especially
      // when the tank was nearly full and the requested amount is tiny.
      if (accepted === false || !Number.isFinite(after) || after < before+amount-2 ||
          (after === before && amount >= .01) ||
          (final && after < capacity*.995)) {
        state.refuelUsed = previous;
        failed();
        return;
      }
      kg += Math.max(0, after-before);
      confirmed = next;
      if (done()) completed(Math.round(kg));
    });
  }
  return {
    advance,
    get done() { return done(); },
    get delivered() { return Math.round(kg); },
    get confirmed() { return confirmed; },
  };
}
