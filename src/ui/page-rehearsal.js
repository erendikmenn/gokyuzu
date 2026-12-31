// The boxes that come up in a flight's first two seconds (the "DESTEKLİ UÇUŞ" chip with its glow, the line under it, the first message, the F1
// button), painted once under the loading screen. The browser draws soft shadows with programs of its own and compiles each when a box that needs
// it first shows; on Windows the game's frames wait for that: 20-55 ms, two or three times in the flight's first 1.5 s.
// So do the blend modes that give the small map's first aerial tile the chart's colours (35 ms on an integrated card, while the loading screen fades).
import { chartTile } from './map-tiles.js';
import { injectCSS } from './styles.js';
import { $t } from '../i18n/index.js';

// (as long as the longest message of a flight's beginning: on a large screen a wide box of blurred glass is drawn by programs that a narrow one does not
// need. With one word in it here, the first long message cost a frame of 80 ms at 4K and of 18 ms at 1440p)
const LINE = $t('Oyun yavaş çalışırsa grafik kalitesini Ayarlar’dan düşürebilirsin (şu an: Yüksek). (P → Ayarlar)');
// (.gkh-chip: the answer to a key, "Kamera: Kokpit", "İniş takımı", to the first one a player presses)
const SOON = [['.gka-chip', 'show hint'], ['.gka-call', 'on vis'], ['.gkh-toast', 'show', LINE], ['.gkt-f1', 'on'], ['.gkh-chip', 'show', $t('Kamera: Kokpit')]];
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
    if (line) c.textContent = line; else if (!c.textContent.trim()) c.textContent = $t('Hazır');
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

// The first look at the big map (J) stood still for 200 ms on an RTX 3060 and on a Radeon: the browser compiled the one program that enlarges a photo
// smoothly onto a canvas. It is had while the menu is read (or, without a menu, as the loading screen comes up): the smallest photo there is, drawn
// the way map.js chart() draws the map's own, under curves as there are on the map.
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJ8Axf/Z';
/** Paints it in a corner of `root`, two frames long. */
export async function rehearseChart(root, frame = () => new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 250); })) {
  const img = new Image();
  img.src = PHOTO;
  await img.decode();
  const c = document.createElement('canvas'), g = c.getContext('2d');
  if (!g) return;
  c.width = c.height = 512;
  // (in a box with round corners, on top: what puts the page together has a program for a canvas in such a window too, 62-90 ms. As dark as the
  // map's sea, 6 px, two frames)
  const win = document.createElement('div');
  win.setAttribute('aria-hidden', 'true');
  win.style.cssText = 'position:absolute;left:0;top:0;width:6px;height:6px;border-radius:2px;overflow:hidden;pointer-events:none;z-index:2147483647;background:#0a1729';
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  win.append(c);
  g.fillStyle = '#0a1729'; g.fillRect(0, 0, 512, 512);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(img, -8.5, -8.5, 540, 540);
  g.beginPath(); g.arc(256, 256, 90, 0.3, 5); g.strokeStyle = '#0c1a2e'; g.lineWidth = 3; g.stroke();
  root.append(win);
  try { await frame(); await frame(); } finally { win.remove(); }
}
