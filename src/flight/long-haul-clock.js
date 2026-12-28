// One tick is a normal flight frame (navigation, AP, fuel, failures and the model's own finer integration).
// The caller keeps rendering, sound and streaming on the presentation clock. Never pass a scaled dt to the model.
export const CRUISE_RATES = Object.freeze([1, 2, 4, 8, 16]);
export const TICK = 1 / 60;
export const MAX_TICKS = 60;   // up to 16× at 16 fps, one sim second of work per refresh
const EPS = 1e-9;

/** Feed only foreground elapsed seconds. stopReason reads the current model after EVERY tick, before another can run.
 *  A short hitch carries over. A sustained overload or a safety stop cancels acceleration and reports the unflown
 *  seconds to the caller. Never try to catch up after a stop, pause, hidden tab or restore. */
export function createCruiseClock() {
  let rate = 1, credit = 0, wall = 0, simulated = 0, effective = 1;
  function resetMeter(initial) { wall = simulated = 0; effective = initial; }
  const clock = {
    get rate() { return rate; },
    // Count only integrated ticks, excluding paused time and any outstanding credit.
    get effectiveRate() { return effective; },
    get pending() { return credit * TICK; },
    reason: '', cancelled: 0,
    select(next) {
      if (!CRUISE_RATES.includes(next)) return false;
      if (next === 1) clock.stop();
      else { if (rate !== next) resetMeter(0); rate = next; clock.reason = ''; clock.cancelled = 0; }
      return true;
    },
    stop(reason = '') {
      clock.cancelled = credit * TICK;
      clock.reason = reason;
      rate = 1;
      credit = 0;
      resetMeter(1);
    },
    advance(elapsed, step, stopReason) {
      if (!(elapsed >= 0) || !Number.isFinite(elapsed)) { clock.stop('clock'); return 0; }
      credit += elapsed * rate / TICK;
      if (credit > 2 * MAX_TICKS + EPS) { clock.stop('overload'); return 0; }
      const due = Math.min(MAX_TICKS, Math.floor(credit + EPS));
      for (let i = 0; i < due; i++) {
        credit = Math.max(0, credit - 1);
        step(TICK);
        const reason = stopReason();
        if (reason) { clock.stop(reason); return (i + 1) * TICK; }
      }
      wall += elapsed;
      simulated += due * TICK;
      if (wall >= .75) {
        effective = simulated / wall;
        wall = simulated = 0;
      }
      return due * TICK;
    },
  };
  return clock;
}
