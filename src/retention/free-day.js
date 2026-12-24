// A map without free-flight challenges (Türkiye) has no runtime of theirs (src/missions/ff-runtime.js), and with it nothing counted its free flights:
// the daily streak ended at midnight after hours in the air, and the menu says "Bir iniş yap, 2 dakika uç …". This counts them by the same rules: a
// landing or two minutes in the air are the day's flight, runway landings in a row the badge, a crash ends them; the picked badge colours the HUD.
import { noteActivity, noteLanding, applyAccent, streakLine } from './activity.js';

export const AIR_DAY_S = 120;   // s in the air that make a flight "finished" for the daily streak (without a landing)

/** What src/app/main.js drives in place of the challenges' runtime (no panel). */
export function createFreeDay({ state, hud, landing, touch = false }) {
  const f = state.view || state.flight;
  let airT = 0;
  const say = (lines, wait) => lines.forEach((t, i) => setTimeout(() => { if (!f.crashed && hud) hud.showMessage(t, 3200); }, wait + 2800 * i));
  applyAccent();
  if (landing && landing.onResult) landing.onResult((card) => {
    if (f.crashed) return;
    const run = noteLanding(!!(card && card.onRunway && card.stars >= 1)), day = noteActivity('landing');
    say([...(day && day.newDay ? [streakLine(day)] : []), ...((run && run.unlocked) || []).map((b) => `Yeni rozet: ${b.title}`)], touch ? (card.stands || 7) * 1000 + 500 : 0);   // (a telephone's landing card stands there first, the browser's first landing's for 12 s)
  });
  return {
    update(dt, { paused = false } = {}) {
      if (paused || f.crashed || f.onGround || (airT += dt) < AIR_DAY_S) return;
      airT = 0; const day = noteActivity('air'); if (day && day.newDay) say([streakLine(day)], 3000);
    },
    onCrash() { noteLanding(false); return false; },
    onReset() {},
  };
}
