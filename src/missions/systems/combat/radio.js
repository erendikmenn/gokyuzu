// What happens in a fight and is worth a word on the radio (who says what, the voices, the captions: src/missions/systems/sound/
// radio-lines.js). An event is told once, when it happens.
//   const radio = createRadio(env)      radio(event, { who, brg, km, ft, clock, dir, n, blue, red }) → true: it is said, and written while it is
//                                       said; false: nobody says it here, whoever tells it writes it himself: radio('back', …) || say(…)
//   radio.heard = (event, d) => …       (tests, tools) d is always the same object, what does not belong to the event is null
//   who 'lider' (the leader, the wingman) | 'iki' (the player) | 'bhm' | 'kule' | 'hakem' | 'f4' | 'mavi' | 'kirmizi' · brg deg on the map · km · ft
//   clock 1..12 from the player's nose · dir 'sag' | 'sol' | 'asagi' | 'yukari' · n a count · blue, red the exercise's score
//   Aegean    takeoff join contact visual sort lock lock-lost breaks check-six help saved turning back crossed key-near edge bingo low recall
//             home cleared landed f4-start f4-held f4-free f4-done
//   exercise  fight-on hit regen over time-up, and lock lock-lost breaks low edge check-six help saved
import { wrap360, bearing } from '../../util.js';

const KEYS = ['who', 'brg', 'km', 'ft', 'clock', 'dir', 'n', 'blue', 'red'];
export function createRadio(env) {
  const d = Object.fromEntries(KEYS.map((k) => [k, null]));
  const radio = (event, o = null) => {
    for (const k of KEYS) d[k] = o && o[k] != null ? o[k] : null;
    if (radio.heard) radio.heard(event, d);      // (tests, tools)
    const s = env.sys.sound; return !!(s && s.radio && s.radio(event, d));
  };
  radio.heard = null;
  return radio;
}
/** Where c is from the player's nose, 1 to 12. */
export const clockOf = (p, c) => (Math.round(wrap360(bearing(p.pos.x, p.pos.z, c.pos.x, c.pos.z) - p.hdg) / 30) + 11) % 12 + 1;
