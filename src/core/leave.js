// Leaving the game: an accidental tab close / reload during a flight asks for confirmation first; the game's own
// "back to menu" navigation goes through goToMenu() and is not asked about.
import { clearResume } from './gpu-resume.js';
import { activeMap, rememberMap } from '../maps/index.js';

let intentional = false, reloading = false;

/**
 * Every page change of the game's own (menu, next mission, a challenge flown as a mission) puts the new page in the place of the old one.
 * With an entry in the history Safari also kept the whole old page for "back": its world, its context and everything on the card, under
 * the next flight (Istanbul, tablet, low: the second flight's peak 2115 MB after 1418, tools/perf/page-change.mjs). iPads close the page or take
 * its picture for less. "Back" from the menu leaves the game, as it does before the first flight.
 */
export function goTo(url) { intentional = true; for (const f of beforeGoing) try { f(); } catch (e) { console.warn(e); } location.replace(url); }
/** What has to be said before the page goes (an online room is left, not dropped: src/online/runtime.js). */
export const beforeGoing = new Set();

export function goToMenu() {
  clearResume();   // an intentional exit is never resumed as if the tab had crashed (src/core/gpu-resume.js)
  // the menu opens on the map just flown: a deep link (?mission=ist-…, a challenge link) chooses the map without the
  // menu's stored choice, and "Menü" used to come back to the San Francisco menu
  try { rememberMap(activeMap().id); } catch { /* ignore */ }
  goTo(location.pathname);
}

/** The same page once more, because the player asked for it (the language, src/ui/panels.js). Not `onLeave`, which ends a long flight's record for good:
 *  its save is written as the page closes, and the next page offers to fly on. */
export function reloadGame() { reloading = true; location.reload(); }

export function guardUnload(isFlying, onLeave) {
  window.addEventListener('beforeunload', (e) => {
    if (reloading) return;
    if (intentional) { onLeave?.(); return; }
    if (!isFlying()) return;
    e.preventDefault();
    e.returnValue = '';   // older Safari / Chrome need a value to show the dialog
  });
}
