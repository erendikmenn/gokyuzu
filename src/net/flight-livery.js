// The display livery of this page's flight (src/app/main.js), for the leaderboard (src/net/leaderboard.js `lv`). A
// result keeps the livery it was flown with from the moment it is made: a failed submission offered again on a later
// flight (src/missions/ff-runtime.js, "Sıralama") sends its own, never the livery flown then.
// No imports: the flight code reads it without loading the leaderboard client.
export const LV_RE = /^[a-z0-9_-]{1,24}$/;
let flight = null;   // { ac, lv }

/** The display livery of this page's flight ('' / null: the standard paint). */
export function setFlightLivery(ac, lv) { flight = ac && lv && LV_RE.test(lv) ? { ac, lv } : null; }

/** The livery a result of aircraft `ac` flown now carries: its id, or null (standard paint / another aircraft). */
export function flightLiveryFor(ac) { return flight && flight.ac === ac ? flight.lv : null; }
