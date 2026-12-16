// Screen-space pilot markers. Projected peer centres and apparent span come
// from the same interpolated transform used by the 3D renderer. No layout
// reads inside the per-frame marker loop.
import { PILOTS, MAX_PLAYERS } from './protocol.js';
import { seatColour } from './invite.js';
import { el } from '../ui/util.js';

export const hide = (node, value) => { if (node.hidden !== value) node.hidden = value; };
export const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
export const distance = (n) => n < 1000 ? Math.round(n) + ' m' : (n / 1000).toFixed(n < 10000 ? 1 : 0).replace('.', ',') + ' km';

export const MARKER_CSS = `
.gko-mark{position:absolute;left:0;top:0;pointer-events:none;will-change:transform;
  font:650 12px/1.25 var(--gk-sans);font-variant-numeric:tabular-nums;color:var(--pilot)}
.gko-mark div{display:flex;position:relative;align-items:center;gap:6px;transform:translate(-50%,-50%);
  background:#081726d9;border:1px solid #f3fdff40;border-radius:7px;padding:4px 7px;
  white-space:nowrap;box-shadow:0 1px 6px #04102242}
.gko-mark:not(.gko-edge,.gko-compact) div:after{content:"";position:absolute;top:100%;left:50%;transform:translateX(-50%);
  border:5px solid transparent;border-top-color:var(--pilot)}
.gko-mark.gko-below:not(.gko-edge,.gko-compact) div:after{top:auto;bottom:100%;transform:translateX(-50%) rotate(180deg)}
.gko-flight .gko-mark.gko-compact div{width:7px;height:7px;background:var(--pilot);border:1px solid #10263a;padding:0;border-radius:50%}
.gko-mark.gko-compact :is(span,b){display:none}
.gko-mark b{font-weight:760}
.gko-mark span{color:#f9fcff;font-size:11px}
.gko-mark i{display:none}
.gko-mark.gko-edge div{transform:translate(-50%,-50%);border-radius:20px}
.gko-mark.gko-edge i{display:block;width:13px;height:13px;background:var(--pilot);clip-path:polygon(0 0,100% 50%,0 100%,24% 50%)}
.gko-touch .gko-mark div{padding:3px 6px;gap:4px}
.gko-touch .gko-mark b{font-size:11px}
.gko-touch .gko-mark span{font-size:10px}
`;

export function markers(root, touch, tag) {
  const tags = Array.from({ length: MAX_PLAYERS }, (_, id) => {
    const node = el('div', 'gko-mark', root);
    node.style.setProperty('--pilot', seatColour(id));
    node.setAttribute('aria-hidden', 'true');
    node.hidden = true;
    const row = el('div', null, node), arrow = el('i', null, row);
    el('b', null, row, PILOTS[id]);
    return { node, arrow, range: el('span', null, row), x: NaN, y: NaN, edge: false, compact: false, below: false, next: 0 };
  });
  let w, h;
  const resize = () => { w = innerWidth * .5; h = innerHeight * .5; };
  window.addEventListener('resize', resize);
  resize();

  // The shortcut and approach card can move to the side of a touch cockpit.
  // Measure only when their size/visibility or the viewport changes, never
  // once per pilot per frame. The row also includes the short-lived AP tip.
  let landing = null, observer;
  if (touch && !tag && typeof ResizeObserver !== 'undefined') {
    const rows = root.parentElement.querySelectorAll('.gka-row, .gka-app');
    observer = new ResizeObserver(() => {
      landing = null;
      for (const row of rows) {
        const r = row.getBoundingClientRect();
        if (r.width && r.height) { landing = r; break; }
      }
    });
    for (const row of rows) observer.observe(row);
    observer.observe(root);
  }
  function bottomLimit(x, compact) {
    // Half the maximum callsign + arrow + distance, with room for rounding.
    const pad = compact ? 6 : 72;
    return landing && x + pad > landing.left && x - pad < landing.right
      ? landing.top - (compact ? 6 : 20) : Infinity;
  }

  function place(mark, seat, x, y, now, edge, below = false, compact = false) {
    if (landing && (edge || compact)) y = Math.min(y, bottomLimit(x, compact));
    x = Math.round(x); y = Math.round(y);
    if (x !== mark.x || y !== mark.y) {
      mark.node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      mark.x = x; mark.y = y;
    }
    if (edge !== mark.edge) {
      mark.edge = edge;
      mark.node.classList.toggle('gko-edge', edge);
    }
    if (below !== mark.below) {
      mark.below = below;
      mark.node.classList.toggle('gko-below', below);
    }
    if (compact !== mark.compact) {
      mark.compact = compact;
      mark.node.classList.toggle('gko-compact', compact);
    }
    if (!compact && (mark.node.hidden || now > mark.next)) {
      setText(mark.range, distance(seat.distance));
      mark.next = now + 160;
    }
    hide(mark.node, false);
  }

  function available(i, x, y, lo, hi) {
    if (y < lo || y > hi || (landing && y > bottomLimit(x, false))) return false;
    for (let j = 0; j < i; j++) {
      const other = tags[j];
      if (!other.node.hidden && !other.edge && !other.compact &&
          Math.abs(x - other.x) < (touch ? 100 : 118) && Math.abs(y - other.y) < 29) return false;
    }
    return true;
  }

  function update(seats, now, deck) {
    const top = touch ? 88 : 75, bottom = tag ? (touch ? 106 : 146) : touch ? 33 : 63;
    const lo = touch ? (deck ? Math.max(112, h * .44) : 88) : tag ? 130 : 84;
    const hi = 2 * h - Math.max(bottom, 60);
    const px = Math.max(85, w * (touch ? .56 : .76));
    let edge = null;
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i], mark = tags[i];
      if (!s?.sampled || s.distance < 2) { hide(mark.node, true); continue; }
      const margin = Math.max(14, Math.min(h * .48, h * s.radius * .64));
      const x = w + s.x * w, y = h - s.y * h;
      if (!s.front || x < 74 || x > 2 * w - 74 || y < top || y > h * 2 - bottom) {
        if (!edge || s.distance < edge.distance) {
          if (edge) hide(tags[edge.id].node, true);
          edge = s;
        } else hide(mark.node, true);
        continue;
      }
      // Keep the flight strip and assist chip clear. Fall back to a colour
      // dot instead of stacking labels over instruments in a tight group.
      const above = y - margin - 12, below = y + margin + 12;
      const floor = touch && x < 260 ? Math.max(120, lo) : lo;
      if (available(i, x, above, floor, hi)) place(mark, s, x, above, now, false);
      else if (available(i, x, below, floor, hi)) place(mark, s, x, below, now, false, true);
      else place(mark, s, x, Math.max(floor - 6, y - 10), now, false, false, true);
    }
    if (!edge) return;
    let x = edge.x * w, y = -edge.y * h;
    if (Math.abs(x) + Math.abs(y) < 1) { x = 0; y = 1; }
    const py = Math.max(40, h - (y < 0 ? Math.max(top, lo) : bottom));
    const k = 1 / Math.max(Math.abs(x) / px, Math.abs(y) / py);
    const m = tags[edge.id];
    m.arrow.style.transform = 'rotate(' + Math.round(Math.atan2(y, x) * 180 / Math.PI) + 'deg)';
    // Prefer the left side at the bottom edge, clear of the primary display.
    const dock = touch && !tag && y * k > h - 76 && Math.abs(x * k) < 125;
    place(m, edge, dock ? Math.max(155, w - 135) : w + x * k, h + y * k, now, true);
  }
  return { update, dispose() { observer?.disconnect(); window.removeEventListener('resize', resize); } };
}
