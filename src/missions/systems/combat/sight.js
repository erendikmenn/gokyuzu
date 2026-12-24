// The target box and the one short warning of the air combat missions, in the look of the mission pointer
// (src/ui/mission-parts.js). Neither is there unless it has something to say: the box while the aircraft ahead is on the
// screen and near, the warning while somebody sits behind the player.
//   const sight = createSight(hud, { touch })
//   sight.box(camera, pos | null, k, on)     every frame; k 0..1 = the bar: how much of the five seconds is done, of his will gone, of the
//                                            shot there; on = it counts this moment (the colour). Behind the mission's card or the strip of numbers it
//                                            waits below them, where the pointer's arrow stands too, so that its bar and their words can both be read
//   sight.friend(camera, pos | null)     a small green mark with its name over the aircraft one guards, while it is on the screen
//   sight.warn(text | '', k)             k 0..1 = how much the other one has
//   sight.lane(on)                       while the fight lasts, what is said on the radio stands at the very bottom, as subtitles do: above the
//                                        aircraft it lay over the box and its bar
import { injectCSS } from '../../../ui/styles.js';
import { el } from '../../../ui/util.js';

const CSS = `
.gkb { position: absolute; inset: 0; pointer-events: none; font-family: var(--gk-sans); }
.gkb-box { position: absolute; left: 0; top: 0; width: 0; height: 0; display: none; will-change: transform; color: #ffa24a; }
.gkb-box.on { display: block; } .gkb-box.in { color: #5cf2c8; }
.gkb-box i { position: absolute; left: -32px; top: -32px; width: 64px; height: 64px; box-sizing: border-box; border: 2px solid currentColor; border-radius: 4px;      /* (the pointer's distance stands inside it) */
  clip-path: polygon(0 0, 22% 0, 22% 22%, 0 22%, 0 78%, 22% 78%, 22% 100%, 0 100%, 100% 100%, 78% 100%, 78% 78%, 100% 78%, 100% 22%, 78% 22%, 78% 0, 100% 0, 100% 100%, 0 100%); filter: drop-shadow(0 0 3px rgba(0, 0, 0, .8)); }
.gkb-bar { position: absolute; left: -32px; top: 37px; width: 64px; height: 5px; border-radius: 3px; background: rgba(0, 0, 0, .45); overflow: hidden; visibility: hidden; }
.gkb-box.some .gkb-bar { visibility: visible; }
.gkb-bar b, .gkb-warn b { display: block; height: 100%; width: 100%; transform-origin: left; background: currentColor; }
.gkb-friend { position: absolute; left: 0; top: 0; display: none; will-change: transform; color: #7dffb0; font: 700 11px var(--gk-sans); text-shadow: 0 0 3px rgba(0, 0, 0, .9); }
.gkb-friend.on { display: block; } .gkb-friend u { position: absolute; left: -5px; top: -30px; border: 5px solid transparent; border-top: 7px solid currentColor; } .gkb-friend span { position: absolute; bottom: 32px; transform: translateX(-50%); white-space: nowrap; }
.gkb-warn { position: absolute; left: 50%; bottom: max(calc(126px * var(--ps, 1)), calc(var(--gk-bottom, 0px) + 78px)); transform: translateX(-50%); display: none; padding: 7px 14px 8px; border-radius: 11px; color: #ffb4a0; font-weight: 750; font-size: 14px; white-space: nowrap; text-align: center; }      /* (just above the small chip) */
.gkb-warn.on { display: block; } .gkb-warn.aside { margin-left: 210px; } .gkb-warn.aside.left { margin-left: -210px; }
/* (with fingers: no further than the buttons (the room beside them: src/ui/touch.js), and to the left only as far as the middle, for the thumb is on the stick) */
html.gk-touch .gkb-warn.aside { margin: 0; transform: none; left: auto; right: calc(100vw - var(--gkx-mid-x, 50vw) - var(--gkx-mid-w, 400px) / 2 + 4px); } html.gk-touch .gkb-warn.aside.left { right: calc(50vw - 4px); }
.gkb-warn u { display: block; height: 4px; margin-top: 5px; border-radius: 2px; background: rgba(255, 255, 255, .16); overflow: hidden; text-decoration: none; }
html.gk-touch .gkb-warn { font-size: 13px; padding: 5px 11px 6px; }
html.gk-touch.gkx-phone .gkb-warn { bottom: 84px; font-size: 12px; padding: 4px 10px 5px; } html.gk-touch.gkx-phone .gkb-warn u { height: 3px; margin-top: 4px; }
/* the words, below the chip; with a hint of the tutorial at the bottom (--gk-bottom) above it and the chip */
.gkh.gkh.gkh.gkh.gkh.gkb-low .gkh-toast { top: auto !important; bottom: max(10px, env(safe-area-inset-bottom, 0px), min(var(--gk-bottom, 0px) * 9, var(--gk-bottom, 0px) + 36px)); translate: none !important; font-size: clamp(13px, calc(20px * var(--s, 1)), 20px); padding: 6px 18px; }
html.gk-touch.gkx-phone .gkh.gkh.gkh.gkh.gkh.gkb-low .gkh-toast { max-width: min(390px, 46vw); font-size: 14.5px; padding: 5px 14px; }
`;

export function createSight(hud, { touch = false } = {}) {
  injectCSS('combat-sight', CSS);
  const root = el('div', 'gkb');
  if (hud && hud.element) hud.element.prepend(root); else document.body.appendChild(root);      // (first in the HUD: the panels and the words lie over the box's corners, not under them)
  const box = el('div', 'gkb-box', root); el('i', null, box);
  const bar = el('b', null, el('div', 'gkb-bar', box));
  const pal = el('div', 'gkb-friend', root); el('u', null, pal); const palName = el('span', null, pal, '');
  const warn = el('div', 'gkb-warn gkq-glass', root);
  warn.setAttribute('role', 'alert');
  const text = el('span', null, warn), fill = el('b', null, el('u', null, warn));
  let W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight, lx = -1, ly = -1, on = false, inside = false, some = false, lk = -1, shown = '', lw = -1, low = false, beside = 0, pal1 = false, px = -1, py = -1, sx = 0, sy = 0;
  addEventListener('resize', () => { W = root.clientWidth || innerWidth; H = root.clientHeight || innerHeight; lx = -1; });
  /** The warning goes to the side of him who is where it stands: to the right, or to the left if he is right of the middle; a little late back, so that it does not jump. */
  function stand(dx, y) {
    const e = beside ? 20 : 0, a = !shown || Math.abs(dx) > 130 + e || y < H * (H < 500 ? 0.58 : 0.66) - e ? 0 : dx > 40 + e * beside ? -1 : 1;
    if (a !== beside) { beside = a; warn.classList.toggle('aside', a !== 0); warn.classList.toggle('left', a < 0); }
  }
  const off = () => { if (on) { on = false; box.classList.remove('on'); } stand(0, 0); };
  /** Where a point of the world is on the screen (sx, sy); false behind the camera. */
  function spot(camera, p) {
    const e = camera.matrixWorldInverse.elements;
    const x = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12], y = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13], z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14];
    if (z > -1) return false;
    const ty = Math.tan(camera.fov * Math.PI / 360);
    sx = (x / -z / (ty * camera.aspect) * 0.5 + 0.5) * W; sy = (-y / -z / ty * 0.5 + 0.5) * H;
    return true;
  }
  const cards = [0, 0, 0].map(() => ({ l: 0, r: 0, t: 0, b: 0 })); let look = 0;      // what always stands on the screen, from the top down; looked up three times a second
  function panels() {
    look = 20; let n = 0; const D = root.ownerDocument;
    if (D?.querySelectorAll) for (const e of D.querySelectorAll('.gkh-strip, .gkq-strip')) {
      const b = e.getBoundingClientRect(); if (!(b.width > 0) || n >= cards.length || getComputedStyle(e).visibility === 'hidden') continue;
      const q = cards[n++]; q.l = b.left - 32; q.r = b.right + 32; q.t = b.top - 42; q.b = b.bottom + 36;
    }
    for (let i = n; i < cards.length; i++) cards[i].l = cards[i].r = 0;
  }
  return {
    box(camera, p, k, now = k > 0) {
      if (!camera || !p) return off();
      if (!spot(camera, p)) return off();
      if (--look <= 0) panels();
      for (let i = 0; i < 2; i++) for (const q of cards) if (sx > q.l && sx < q.r && sy > q.t && sy < q.b) sy = q.b;      // (twice: they stand one under the other)
      if (sx < 36 || sx > W - 36 || sy < 46 || sy > H - 36) return off();      // (at the edge the pointer's arrow says where he is)
      if (Math.abs(sx - lx) >= 0.5 || Math.abs(sy - ly) >= 0.5) { lx = sx; ly = sy; box.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`; }
      if (now !== inside) { inside = now; box.classList.toggle('in', now); }
      if ((now || k > 0) !== some) { some = !some; box.classList.toggle('some', some); }
      const q = Math.round(k * 64);
      if (q !== lk) { lk = q; bar.style.transform = `scaleX(${q / 64})`; }
      if (!on) { on = true; box.classList.add('on'); }
      stand(sx - W / 2, sy);
    },
    friend(camera, p, name = '') {
      const v = !!camera && !!p && spot(camera, p) && sx > 30 && sx < W - 30 && sy > 60 && sy < H - 20;
      if (v !== pal1) { pal1 = v; pal.classList.toggle('on', v); }
      if (!v) return;
      if (palName.textContent !== name) palName.textContent = name;
      if (Math.abs(sx - px) >= 0.5 || Math.abs(sy - py) >= 0.5) { px = sx; py = sy; pal.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`; }
    },
    warn(t, k = 0) {
      if (t !== shown) { shown = t; if (t) text.textContent = t; warn.classList.toggle('on', !!t); }
      const q = Math.round(k * 60);
      if (t && q !== lw) { lw = q; fill.style.transform = `scaleX(${q / 60})`; }
    },
    lane(v) { if (v !== low) { low = v; if (hud && hud.element) hud.element.classList.toggle('gkb-low', v); } },
    clear() { off(); this.friend(null, null); this.warn(''); this.lane(false); },
    debug: () => ({ box: on, inside, warn: shown, touch }),
  };
}
