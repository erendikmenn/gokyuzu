// The target box and the one short warning of the air combat missions, in the look of the mission pointer
// (src/ui/mission-parts.js). Neither is there unless it has something to say: the box while the aircraft ahead is on the
// screen and near, the warning while somebody sits behind the player.
//   const sight = createSight(hud, { touch })
//   sight.box(camera, pos | null, k, on)     every frame; k 0..1 = the bar: how much of the five seconds is done, of his will gone, of the
//                                            shot there; on = it counts this moment (the colour)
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
.gkb-bar { position: absolute; left: -32px; top: -42px; width: 64px; height: 5px; border-radius: 3px; background: rgba(0, 0, 0, .45); overflow: hidden; visibility: hidden; }
.gkb-box.some .gkb-bar { visibility: visible; }
.gkb-bar b, .gkb-warn b { display: block; height: 100%; width: 100%; transform-origin: left; background: currentColor; }
.gkb-warn { position: absolute; left: 50%; bottom: max(calc(126px * var(--ps, 1)), calc(var(--gk-bottom, 0px) + 78px)); transform: translateX(-50%); display: none; padding: 7px 14px 8px; border-radius: 11px; color: #ffb4a0; font-weight: 750; font-size: 14px; white-space: nowrap; text-align: center; }      /* (just above the small chip) */
.gkb-warn.on { display: block; } .gkb-warn.aside { margin-left: 210px; }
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
  if (hud && hud.mountLayer) hud.mountLayer(root); else document.body.appendChild(root);
  const box = el('div', 'gkb-box', root); el('i', null, box);
  const bar = el('b', null, el('div', 'gkb-bar', box));
  const warn = el('div', 'gkb-warn gkq-glass', root);
  warn.setAttribute('role', 'alert');
  const text = el('span', null, warn), fill = el('b', null, el('u', null, warn));
  let W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight, lx = -1, ly = -1, on = false, inside = false, some = false, lk = -1, shown = '', lw = -1, low = false, beside = false;
  addEventListener('resize', () => { W = root.clientWidth || innerWidth; H = root.clientHeight || innerHeight; lx = -1; });
  const off = () => { if (on) { on = false; box.classList.remove('on'); } };
  return {
    box(camera, p, k, now = k > 0) {
      if (!camera || !p) return off();
      const e = camera.matrixWorldInverse.elements;
      const x = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12], y = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13], z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14];
      if (z > -1) return off();
      const ty = Math.tan(camera.fov * Math.PI / 360), nx = x / -z / (ty * camera.aspect), ny = y / -z / ty;
      const sx = (nx * 0.5 + 0.5) * W, sy = (-ny * 0.5 + 0.5) * H;
      if (sx < 36 || sx > W - 36 || sy < 46 || sy > H - 36) return off();      // (at the edge the pointer's arrow says where he is)
      if (Math.abs(sx - lx) >= 0.5 || Math.abs(sy - ly) >= 0.5) { lx = sx; ly = sy; box.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`; }
      if (now !== inside) { inside = now; box.classList.toggle('in', now); }
      if ((now || k > 0) !== some) { some = !some; box.classList.toggle('some', some); }
      const q = Math.round(k * 64);
      if (q !== lk) { lk = q; bar.style.transform = `scaleX(${q / 64})`; }
      if (!on) { on = true; box.classList.add('on'); }
      const a = !!shown && Math.abs(sx - W / 2) < 130 && sy > H * 0.66; if (a !== beside) { beside = a; warn.classList.toggle('aside', a); }      // (he is where the warning stands)
    },
    warn(t, k = 0) {
      if (t !== shown) { shown = t; if (t) text.textContent = t; warn.classList.toggle('on', !!t); }
      const q = Math.round(k * 60);
      if (t && q !== lw) { lw = q; fill.style.transform = `scaleX(${q / 60})`; }
    },
    lane(v) { if (v !== low) { low = v; if (hud && hud.element) hud.element.classList.toggle('gkb-low', v); } },
    clear() { off(); this.warn(''); this.lane(false); },
    debug: () => ({ box: on, inside, warn: shown, touch }),
  };
}
