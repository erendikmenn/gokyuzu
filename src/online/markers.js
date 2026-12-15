// Screen-space pilot markers. Projected peer centres and apparent span come
// from the same interpolated transform used by the 3D renderer. No layout
// reads or measurements during the flight.
import { PILOTS, MAX_PLAYERS } from './protocol.js';
import { seatColour } from './invite.js';
import { el } from '../ui/util.js';

export const hide = (node, value) => { if (node.hidden !== value) node.hidden = value; };
export const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
export const distance = (n) => n < 1000 ? Math.round(n) + ' m' : (n / 1000).toFixed(n < 10000 ? 1 : 0).replace('.', ',') + ' km';

export const MARKER_CSS = `
.gko-mark{position:absolute;left:0;top:0;pointer-events:none;will-change:transform;
  font:650 12px/1.25 var(--gk-sans);font-variant-numeric:tabular-nums;color:var(--pilot)}
.gko-mark div{display:flex;position:relative;align-items:center;gap:6px;transform:translate(-50%,-100%);
  background:#081726d9;border:1px solid #f3fdff40;border-radius:7px;padding:4px 7px;
  white-space:nowrap;box-shadow:0 1px 6px #04102242}
.gko-mark:not(.gko-edge) div:after{content:"";position:absolute;top:100%;left:50%;transform:translateX(-50%);
  border:5px solid transparent;border-top-color:var(--pilot)}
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
    return { node, arrow, range: el('span', null, row), x: NaN, y: NaN, edge: false, next: 0 };
  });
  let w, h;
  const resize = () => { w = innerWidth * .5; h = innerHeight * .5; };
  window.addEventListener('resize', resize);
  resize();

  function place(mark, seat, x, y, now, edge) {
    x = Math.round(x); y = Math.round(y);
    if (x !== mark.x || y !== mark.y) {
      mark.node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      mark.x = x; mark.y = y;
    }
    if (edge !== mark.edge) {
      mark.edge = edge;
      mark.node.classList.toggle('gko-edge', edge);
    }
    if (mark.node.hidden || now > mark.next) {
      setText(mark.range, distance(seat.distance));
      mark.next = now + 160;
    }
    hide(mark.node, false);
  }

  function update(seats, now) {
    const top = touch ? 88 : 75, bottom = tag ? (touch ? 106 : 146) : touch ? 33 : 63;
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
      // Keep peer names readable as a formation passes through the same
      // line of sight. Only earlier seats occupy a row, so layout is stable.
      let line = y - margin;
      for (let j = 0; j < i; j++) {
        const other = tags[j];
        if (!other.node.hidden && !other.edge && Math.abs(x - other.x) < 118 && Math.abs(line - other.y) < 29) {
          line = other.y - 29;
          j = -1;
        }
      }
      if (line < 34) hide(mark.node, true);
      else place(mark, s, x, line, now, false);
    }
    if (!edge) return;
    let x = edge.x * w, y = -edge.y * h;
    if (Math.abs(x) + Math.abs(y) < 1) { x = 0; y = 1; }
    const py = Math.max(55, h - (y < 0 ? top : bottom));
    const k = 1 / Math.max(Math.abs(x) / px, Math.abs(y) / py);
    const m = tags[edge.id];
    m.arrow.style.transform = 'rotate(' + Math.round(Math.atan2(y, x) * 180 / Math.PI) + 'deg)';
    place(m, edge, w + x * k, h + y * k, now, true);
  }
  return { update, dispose() { window.removeEventListener('resize', resize); } };
}
