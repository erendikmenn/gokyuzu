// A calm word before the country's border (interface of a system: src/missions/systems/index.js), for missions that start near it.
// Said when the way ahead leaves the country within AHEAD metres (or LEAD seconds: at 450 kt a turn away takes 5 km), again
// every AGAIN seconds as long as it does; which way to turn: away
// from the border, and when both sides are free the short way to the mission's first target. No country is named.
// `turn` (−1 left, 1 right, 0) holds as long as the way ahead leaves the country: the strip's arrow shows it instead of the target,
// which may lie beyond the border, and the marker at the edge of the screen goes (src/missions/runtime.js).
import { abroad } from '../../../maps/tr-names.js';
import { $t } from '../../../i18n/index.js';

export const AHEAD = 3000, LEAD = 26, AGAIN = 12;
const D = Math.PI / 180, wrap = (v) => ((v % 360) + 540) % 360 - 180;

/** Which way out: −1 left, 1 right, 0 no border ahead. `hdg`: the grid heading one flies (deg); `far`: how far one looks (m); `t`: the target or null. */
export function way(x, z, hdg, far, t) {
  const out = (a, d) => abroad(x + Math.sin((hdg + a) * D) * d, z - Math.cos((hdg + a) * D) * d);
  if (!out(0, far) && !out(-25, far) && !out(25, far)) return 0;
  const left = out(-60, far * 1.3) + out(-100, far * 1.3), right = out(60, far * 1.3) + out(100, far * 1.3);
  if (left !== right) return left < right ? -1 : 1;
  return t && wrap(Math.atan2(t.x - x, -(t.z - z)) / D - hdg) > 0 ? 1 : -1;
}

export function create({ say, flight, mission }) {
  let wait = 0, look = 0, turn = 0, target = null;
  return {
    get turn() { return turn; },
    reset() { wait = look = turn = 0; const o = mission.objectives[0]; target = o?.gates?.[0] || null; },
    update(dt, s, phase) {
      if (phase !== 'run' || dt <= 0) return;
      wait -= dt;
      if ((look -= dt) > 0) return;
      look = 0.5;                                          // (twice a second is enough: 100 m of way)
      const v = flight()?.velocity;
      if (s.onGround || !v || v.x * v.x + v.z * v.z < 900) { turn = 0; return; }
      const w = way(s.x, s.z, Math.atan2(v.x, -v.z) / D, Math.max(AHEAD, Math.hypot(v.x, v.z) * LEAD), target);
      turn = w && (turn || w);                              // (the side once named stays: no change of mind in the middle of the turn)
      if (w && wait <= 0) { wait = AGAIN; say($t`Sınıra yaklaşıyorsun: ${turn < 0 ? $t('sola') : $t('sağa')} dön`, 'warn'); }
    },
  };
}
