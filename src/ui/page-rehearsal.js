// The boxes that come up in a flight's first two seconds (the "DESTEKLİ UÇUŞ" chip with its glow, the line under it, the first message, the F1
// button), painted once under the loading screen. The browser draws soft shadows with programs of its own and compiles each when a box that needs
// it first shows; on Windows the game's frames wait for that: 20-55 ms, two or three times in the flight's first 1.5 s.
import { injectCSS } from './styles.js';

// (as long as the longest message of a flight's beginning: on a large screen a wide box of blurred glass is drawn by programs that a narrow one does not
// need. With one word in it here, the first long message cost a frame of 80 ms at 4K and of 18 ms at 1440p)
const LINE = 'Oyun yavaş çalışırsa grafik kalitesini Ayarlar’dan düşürebilirsin (şu an: Yüksek). (P → Ayarlar)';
const SOON = [['.gka-chip', 'show hint'], ['.gka-call', 'on vis'], ['.gkh-toast', 'show', LINE], ['.gkt-f1', 'on']];
const CSS = '.gkr, .gkr::after { animation: none !important; transition: none !important; opacity: 1 !important; visibility: visible !important; }';

/** Shows copies of them in `root` (the instruments' element). Returns what takes them away. */
export function rehearse(root) {
  injectCSS('rehearsal', CSS);
  const made = [];
  for (const [box, shown, line] of SOON) {
    const own = root.querySelector(box);
    if (!own) continue;
    const c = own.cloneNode(true);
    c.classList.add('gkr', ...shown.split(' '));
    for (const a of ['id', 'role', 'aria-live', 'aria-label']) c.removeAttribute(a);   // (nothing to read out)
    c.setAttribute('aria-hidden', 'true');
    c.inert = true;
    if (line) c.textContent = line; else if (!c.textContent.trim()) c.textContent = 'Hazır';
    own.after(c);
    made.push(c);
  }
  return () => { for (const c of made) c.remove(); };
}
