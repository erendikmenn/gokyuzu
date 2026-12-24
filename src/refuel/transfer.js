// Fuel through the boom. The tanks fill at the receiver's rate while the nozzle is latched, second by second, through the
// flight model's own `refill` command, so the thread, worker and WASM hosts account for it alike; what has been
// received stays, whatever ends the contact. One command is under way at a time and is checked against the gauge.
const FULL_TIME = 100;                       // s for an empty tank
const TOP_UP = 28;                           // s at least: the last tanks are topped up at a lower pressure

export const flowRate = (capacity) => capacity / FULL_TIME;

/**
 * advance(dt, latched): kilograms per second while latched. `current()` false drops late answers (another flight),
 * `failed()` is called when the gauge did not follow. `full` is the tank's state, `delivered` the kilograms so far.
 */
export function createTransfer({ state, flight, current, failed }) {
  const capacity = state.def.spec.mass.fuelCapacity, flow = flowRate(capacity);
  let rate = flow;
  let owed = 0, waiting = false, kg = 0, practice = 0, full = false;
  const t = {
    capacity,
    get rate() { return rate; },
    get full() { return full; },
    get delivered() { return Math.round(kg); },
    /** 0…1: the gauge (with unlimited fuel: the rehearsal's own progress). */
    get level() { return state.fuelUnlimited ? practice : Math.min(1, (flight.fuel || 0) / capacity); },
    /** A new contact: whatever was burnt since is taken on again. */
    start() {
      owed = 0; full = false;                        // (the rehearsal's progress stays too)
      if (!kg) rate = Math.min(flow, Math.max(capacity * 0.001, (capacity - (flight.fuel || 0)) / TOP_UP));
    },
    advance,
  };
  function advance(dt, latched) {
    if (!latched || full) { owed = 0; return; }
    if (state.fuelUnlimited) { practice = Math.min(1, practice + dt / 45); full = practice >= 1; return; }
    owed += rate * dt;
    if (waiting || !current() || owed < rate) return;
    const before = flight.fuel, free = capacity - before, used = state.refuelUsed;
    if (!Number.isFinite(before) || !(capacity > 0)) { failed(); return; }
    if (free < capacity * 0.002) { full = true; return; }
    const amount = Math.min(owed, free);
    owed = 0; waiting = true; state.refuelUsed = true;
    const accepted = flight.command('refill', amount / free);
    state.simHost.afterSync(() => {
      waiting = false;
      if (!current()) return;
      const got = flight.fuel - before;
      // (engines burn while it flows, and a frame or two may pass before the worker's answer is seen)
      if (accepted === false || !Number.isFinite(got) || got < amount * 0.5 - 3) { state.refuelUsed = used; failed(); return; }
      kg += Math.max(0, got);
      if (flight.fuel > capacity * 0.997) full = true;
    });
  }
  return t;
}
