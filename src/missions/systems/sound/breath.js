// The pilot's breath in the oxygen mask (no DOM, no Web Audio): when he breathes in and out, how hard, and when he strains.
//
//   const b = createBreath(random);  const e = b.step(dt, g, stress, work)      e: null or { kind, take, gain, rate } to play now
//   g load · stress 0..1 what threatens him (a radar's lock, somebody behind us) · work 0..1 how hard he works the stick
//
// Figures: 12 breaths a minute at rest, 18 at take-off, 24 at high g, up to 37 while he recovers; in : out from 1 : 2 at rest to 1 : 1
// at work (NASA NESC-RP-18-01320, Pilot Breathing Assessment). Straining against g: a full breath held for about three seconds, then
// out and in again within a second. In calm level flight it can hardly be heard.
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const STRAIN_ON = 4.6, STRAIN_OFF = 3.4, HOLD = 3;

export function createBreath(random = Math.random, takes = 3) {
  const e = { kind: '', take: 1, gain: 0, rate: 1 };
  let drive = 0, tired = 0, high = 0, strain = false, next = 0.8, out = false, last = 0;
  const breath = (kind, gain, rate) => {
    let k = 1 + Math.min(takes - 1, Math.floor(random() * takes));
    if (k === last) k = 1 + k % takes;                          // (never the same take twice running)
    last = k; e.kind = kind; e.take = k; e.gain = gain; e.rate = rate * (0.97 + 0.06 * random());
    return e;
  };
  return {
    get drive() { return drive; }, get strain() { return strain; },
    /** breaths a minute he would like just now */
    get rate() { return 12.5 + 15 * drive + 9 * tired; },
    reset() { drive = tired = high = 0; strain = false; next = 0.8; out = false; },
    step(dt, g, stress = 0, work = 0) {
      if (!(dt > 0)) return null;
      const load = clamp((g - 1.8) / 5.5);
      const to = 1 - (1 - 0.95 * load) * (1 - 0.7 * clamp(stress)) * (1 - 0.4 * clamp(work));
      drive += (to - drive) * (1 - Math.exp(-dt / (to > drive ? 1.4 : 8)));
      tired = clamp(tired + (load > 0.35 ? load * dt / 14 : -dt / 26));
      high = g > STRAIN_ON ? high + dt : 0;
      next -= dt;
      if (!strain && high > 0.35) { strain = true; if (!out) next = Math.min(next, 0.05); else { next = 0.12; } }   // he takes his breath before the load has built up
      if (strain && g < STRAIN_OFF && next > 0.35 && out) next = 0.25;                                              // the load is off: let go
      if (next > 0) return null;
      if (strain) {
        if (out) {                                          // the held breath bursts out …
          out = false;
          if (g < STRAIN_OFF) { strain = false; next = 0.95; return breath('work_out', 1, 1.05); }
          next = 0.3; return breath('hard_out', 1, 1);
        }
        out = true; next = 0.45 + HOLD * (0.9 + 0.2 * random());                                                    // … and the next one is held
        return breath('hard_in', 1, 1);
      }
      const period = 60 / (12.5 + 15 * drive + 9 * tired), part = 0.34 + 0.14 * drive, hard = drive > 0.42 || tired > 0.5;
      const loud = 0.16 + 0.84 * clamp((drive - 0.08) / 0.4);                                                       // (level flight: hardly there)
      if (!out) { out = true; next = period * part; return breath(hard ? 'work_in' : 'calm_in', hard ? 0.55 + 0.45 * drive : loud, hard ? clamp(0.85 / next, 0.8, 1.25) : clamp(1.45 / next, 0.8, 1.2)); }
      out = false; next = period * (1 - part) * (0.94 + 0.12 * random());
      return breath(hard ? 'work_out' : 'calm_out', hard ? 0.55 + 0.45 * drive : loud, hard ? clamp(1 / next, 0.8, 1.2) : 1);
    },
  };
}
