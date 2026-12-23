// The boxes that come up in a flight's first two seconds (the "DESTEKLİ UÇUŞ" chip with its glow, the line under it, the first message, the F1
// button), painted once under the loading screen. The browser draws soft shadows with programs of its own and compiles each when a box that needs
// it first shows; on Windows the game's frames wait for that: 20-55 ms, two or three times in the flight's first 1.5 s.
import { injectCSS } from './styles.js';

const SOON = [['.gka-chip', 'show hint'], ['.gka-call', 'on vis'], ['.gkh-toast', 'show'], ['.gkt-f1', 'on']];
const CSS = '.gkr, .gkr::after { animation: none !important; transition: none !important; opacity: 1 !important; visibility: visible !important; }';

/** Shows copies of them in `root` (the instruments' element). Returns what takes them away. */
export function rehearse(root) {
  injectCSS('rehearsal', CSS);
  const made = [];
  for (const [box, shown] of SOON) {
    const own = root.querySelector(box);
    if (!own) continue;
    const c = own.cloneNode(true);
    c.classList.add('gkr', ...shown.split(' '));
    for (const a of ['id', 'role', 'aria-live', 'aria-label']) c.removeAttribute(a);   // (nothing to read out)
    c.setAttribute('aria-hidden', 'true');
    c.inert = true;
    if (!c.textContent.trim()) c.textContent = 'Hazır';
    own.after(c);
    made.push(c);
  }
  return () => { for (const c of made) c.remove(); };
}
