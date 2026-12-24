// The boxes that come up in a flight's first two seconds (the "DESTEKLİ UÇUŞ" chip with its glow, the line under it, the first message, the F1
// button), painted once under the loading screen. The browser draws soft shadows with programs of its own and compiles each when a box that needs
// it first shows; on Windows the game's frames wait for that: 20-55 ms, two or three times in the flight's first 1.5 s.
// So do the blend modes that give the small map's first aerial tile the chart's colours (35 ms on an integrated card, while the loading screen fades).
import { chartTile } from './map-tiles.js';
import { injectCSS } from './styles.js';

// (as long as the longest message of a flight's beginning: on a large screen a wide box of blurred glass is drawn by programs that a narrow one does not
// need. With one word in it here, the first long message cost a frame of 80 ms at 4K and of 18 ms at 1440p)
const LINE = 'Oyun yavaş çalışırsa grafik kalitesini Ayarlar’dan düşürebilirsin (şu an: Yüksek). (P → Ayarlar)';
// (.gkh-chip: the answer to a key, "Kamera: Kokpit", "İniş takımı", to the first one a player presses)
const SOON = [['.gka-chip', 'show hint'], ['.gka-call', 'on vis'], ['.gkh-toast', 'show', LINE], ['.gkt-f1', 'on'], ['.gkh-chip', 'show', 'Kamera: Kokpit']];
const CSS = '.gkr, .gkr::after { animation: none !important; transition: none !important; opacity: 1 !important; visibility: visible !important; } canvas.gkr { position: absolute; left: 0; top: 0; pointer-events: none; }';

/** Shows copies of them in `root` (the instruments' element), and the elements in `more` with them. Returns what takes them away. */
export function rehearse(root, more = []) {
  injectCSS('rehearsal', CSS);
  const made = [];
  for (const e of more) { e.classList.add('gkr'); e.setAttribute('aria-hidden', 'true'); e.inert = true; root.append(e); made.push(e); }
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
  try {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;   // (as large as a real one: small canvases are not always drawn by the card)
    const g = tile.getContext('2d');
    g.fillStyle = '#789'; g.fillRect(0, 0, 512, 256);
    const c = chartTile(tile);
    c.className = 'gkr'; c.setAttribute('aria-hidden', 'true');
    root.append(c); made.push(c);
  } catch { /* no memory for a canvas: the boxes above still have to be taken away */ }
  return () => { for (const c of made) c.remove(); };
}
