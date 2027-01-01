// Canvas drawing shared by the navigation map (src/ui/map.js) and the HUD minimap overlay: the route (legs,
// waypoints, approach points), the aircraft symbol and its track trail. Coordinates go through projection closures
// X(x,z) / Y(z,x) (the second argument turns the chart, local meters → CSS px), so both maps keep their own view. No allocations per call.
import { chartOccupied } from './chart-symbols.js';
import { $t, tr, THOUSANDS } from '../i18n/index.js';

export const ROUTE_COLOR = '#ff6ee7';          // magenta: the route (HUD / avionics convention)
export const ROUTE_DIM = 'rgba(255,110,231,0.34)';
export const LOW_COLOR = '#ffb020';            // amber: a leg below terrain / obstacle clearance
const HALO = 'rgba(4,8,16,0.72)';
const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';

// plane silhouette (24×24, nose up) — same shape as the menu map's spawn markers
const PLANE = typeof Path2D !== 'undefined'
  ? new Path2D('M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z')
  : null;
const HELI = typeof Path2D !== 'undefined'
  ? new Path2D('M12 3.2a2.3 2.3 0 0 0-2.3 2.3v6.6c0 1.6.9 2.9 2.3 3.3v5.1h-1.2v1.3h2.4v-1.3H12m0 0v-5.1c1.4-.4 2.3-1.7 2.3-3.3V5.5A2.3 2.3 0 0 0 12 3.2z M3 8.4h18v1.1H3z M11.4 19.2h1.2v2.6h-1.2z')
  : null;

/** Turkish thousands separator (4.500). */
export function fmtFt(m) {
  const n = Math.round((m / 0.3048) / 10) * 10;
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS);
}

// label placement among the route's own labels (right, left, below, above the point); rects reused across calls
const RECTS = new Float64Array(4 * 96);
let nRects = 0;
function freeSpot(x0, y0, x1, y1, occupied) {
  for (let k = 0; k < nRects; k++) {
    const o = k * 4;
    if (x0 < RECTS[o + 2] && x1 > RECTS[o] && y0 < RECTS[o + 3] && y1 > RECTS[o + 1]) return false;
  }
  if (occupied) for (let k = 0; k < occupied.length; k += 4) {
    if (x0 < occupied[k + 2] && x1 > occupied[k] && y0 < occupied[k + 3] && y1 > occupied[k + 1]) return false;
  }
  return true;
}
function reserve(x0, y0, x1, y1) { if (nRects < 96) { const o = nRects * 4; RECTS[o] = x0; RECTS[o + 1] = y0; RECTS[o + 2] = x1; RECTS[o + 3] = y1; nRects++; } }

// SF and Istanbul have imagery all the way to the root. When fitting a
// procedure use the coarsest parent still finer than a physical pixel.
// The original overview and country trees retain their own coverage.
export function chartUnderlay(root, mpp) {
  if (!root?.img || root.fileL || root.size !== 131072 || !(mpp > 0)) return 4;
  return Math.max(1, Math.min(4, Math.ceil(Math.log2(root.size / (512 * mpp)))));
}

// Separating axes for a line segment and the label's padded rectangle.
// Used by sampled turns and the low-priority chart place names.
export function crossesLabel(route, X, Y, x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2, rx = w / 2 + 3, ry = h / 2 + 3;
  for (let i = 0; i < route.waypoints.length; i++) {
    const a = route.legStart(i), b = route.waypoints[i];
    if (!a) continue;
    const ax = X(a.x, a.z) - cx, ay = Y(a.z, a.x) - cy, bx = X(b.x, b.z) - cx, by = Y(b.z, b.x) - cy;
    if (Math.min(ax, bx) > rx || Math.max(ax, bx) < -rx || Math.min(ay, by) > ry || Math.max(ay, by) < -ry) continue;
    if (Math.abs(ax * by - ay * bx) <= rx * Math.abs(by - ay) + ry * Math.abs(bx - ax)) return true;
  }
  return false;
}

// The chart names a whole manoeuvre, though LNAV can use many samples
// to trace it. Sum the flown polyline, not its chord or last 400 metres.
export function chartLeg(route, index, low = []) {
  const W = route.waypoints;
  let first = index;
  while (first > 0 && W[first - 1].hiddenFix) first--;
  const active = route.hasActive && route.active >= first && route.active <= index;
  let distance = 0, warning = -1;
  for (let i = active ? route.active : first; i <= index; i++) {
    const a = route.legStart(i), b = W[i];
    if (a) distance += Math.hypot(b.x - a.x, b.z - a.z);
    if (low[i] && warning < 0) warning = i;
  }
  return { active, distance, warning, curved: first !== index };
}

// Near an extended approach the final and the outbound turn can share
// screen space. Keep directional chevrons on the unflown path, well clear
// of the aircraft, labels and fixes. At most one per sampled segment.
function drawVectorArrows(ctx, route, X, Y, opts, act) {
  const W = route.waypoints, px = X(opts.player.x, opts.player.z), py = Y(opts.player.z, opts.player.x);
  reserve(px - 18, py - 18, px + 18, py + 18);
  let gap = 68;
  for (let i = act; i < W.length; i++) {
    const b = W[i];
    if (!b.via && !b.departure) { gap = 68; continue; }
    const a = route.legStart(i);
    if (!a) continue;
    const ax = X(a.x, a.z), ay = Y(a.z, a.x), dx = X(b.x, b.z) - ax, dy = Y(b.z, b.x) - ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) continue;
    const u = dx / len, v = dy / len;
    if (i === act) gap += Math.max(0, Math.min(len, (px - ax) * u + (py - ay) * v));
    if (len < gap) { gap -= len; continue; }
    const x = ax + u * gap, y = ay + v * gap;
    gap = 22;
    if (x < 12 || y < 12 || x > opts.width - 12 || y > opts.height - 12 ||
        Math.hypot(x - px, y - py) < 36 || !freeSpot(x - 10, y - 10, x + 10, y + 10)) continue;
    ctx.beginPath();
    ctx.moveTo(x - 5 * u - 5 * v, y - 5 * v + 5 * u);
    ctx.lineTo(x + 4 * u, y + 4 * v);
    ctx.lineTo(x - 5 * u + 5 * v, y - 5 * v - 5 * u);
    ctx.strokeStyle = HALO; ctx.lineWidth = 5.4; ctx.stroke();
    ctx.strokeStyle = opts.low?.[i] ? LOW_COLOR : '#ffb8f4'; ctx.lineWidth = 2.8; ctx.stroke();
    reserve(x - 10, y - 10, x + 10, y + 10);
    gap = 164;
  }
}

/**
 * Route overlay. opts: { big (labels, symbols), selectedId, hoverId, low (Uint8Array|array per waypoint index: leg
 * into it is too low), speedText(w) → "250 kt" for the labels }.
 * Compact overview only: pass occupied (flat x0,y0,x1,y1 rectangles in CSS pixels) to omit crowded
 * text and overlapping intermediate fixes. player is the aircraft's optional world position.
 */
export function drawRoute(ctx, route, X, Y, opts = {}) {
  if (!route || !route.waypoints.length) return;
  const W = route.waypoints, big = !!opts.big;
  const act = route.hasActive ? route.active : W.length;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // extended centreline of the approach runway (dashed), from the threshold out past the IF
  const A = route.approach;
  if (A && big) {
    const rw = A.rw, len = 11 * 1852;
    ctx.beginPath();
    ctx.moveTo(X(rw.x, rw.z), Y(rw.z, rw.x)); ctx.lineTo(X(rw.x - rw.dx * len, rw.z - rw.dz * len), Y(rw.z - rw.dz * len, rw.x - rw.dx * len));
    ctx.setLineDash([10, 8]); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(236,244,255,0.55)'; ctx.stroke(); ctx.setLineDash([]);
  }
  // legs: done (dim, dashed), active (thick), ahead
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < W.length; i++) {
      const from = route.legStart(i);
      if (!from) continue;
      const ax = from.x, az = from.z;
      const done = i < act, active = i === act;
      ctx.beginPath(); ctx.moveTo(X(ax, az), Y(az, ax)); ctx.lineTo(X(W[i].x, W[i].z), Y(W[i].z, W[i].x));
      const low = opts.low && opts.low[i];
      if (pass === 0) {
        if (done) continue;
        ctx.lineWidth = (active ? 5.5 : 4.5) * (big ? 1 : 0.7); ctx.strokeStyle = HALO; ctx.stroke();
      } else {
        if (done) { ctx.setLineDash(big ? [6, 6] : [3, 4]); ctx.lineWidth = big ? 2 : 1.4; ctx.strokeStyle = ROUTE_DIM; ctx.stroke(); ctx.setLineDash([]); continue; }
        ctx.lineWidth = (active ? 3.2 : 2.3) * (big ? 1 : 0.75);
        ctx.strokeStyle = low ? LOW_COLOR : ROUTE_COLOR;
        ctx.stroke();
      }
    }
  }
  // waypoints (their symbols block label space)
  nRects = 0;
  if (big) for (let i = 0; i < W.length; i++) { if (W[i].hiddenFix) continue; const x = X(W[i].x, W[i].z), y = Y(W[i].z, W[i].x); reserve(x - 11, y - 11, x + 11, y + 11); }
  if (big && opts.player && !opts.occupied) drawVectorArrows(ctx, route, X, Y, opts, act);
  for (let i = 0; i < W.length; i++) {
    if (W[i].hiddenFix) continue;
    const w = W[i], x = X(w.x, w.z), y = Y(w.z, w.x);
    const done = i < act, active = i === act;
    if (!big) {
      ctx.beginPath(); ctx.arc(x, y, active ? 3.6 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = done ? ROUTE_DIM : active ? ROUTE_COLOR : '#1a0f1c'; ctx.fill();
      ctx.lineWidth = 1.4; ctx.strokeStyle = done ? ROUTE_DIM : ROUTE_COLOR; ctx.stroke();
      continue;
    }
    const sel = opts.selectedId === w.id, hov = opts.hoverId === w.id;
    if (opts.occupied && !sel && !hov) {
      // The route itself remains continuous. Let the player and the last
      // symbol in a cluster of approach fixes occupy their own pixels.
      const p = opts.player, next = W[i + 1];
      if (p && Math.hypot(x - X(p.x, p.z), y - Y(p.z, p.x)) < 25) continue;
      if (next && Math.hypot(x - X(next.x, next.z), y - Y(next.z, next.x)) < 22) continue;
    }
    if (w.kind === 'wpt' && !w.fixedAlt) {
      const r = sel || hov ? 11 : 9.5;
      ctx.beginPath(); ctx.arc(x, y, r + 2.2, 0, Math.PI * 2); ctx.fillStyle = HALO; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = active ? ROUTE_COLOR : done ? 'rgba(60,40,62,0.9)' : 'rgba(26,14,30,0.94)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = done ? ROUTE_DIM : ROUTE_COLOR; ctx.stroke();
      ctx.font = `800 ${w.name.length > 1 ? 10.5 : 11.5}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? '#1a0716' : done ? 'rgba(255,220,250,0.55)' : '#ffe6fb'; ctx.fillText(w.name, x, y + 0.5);
    } else if (w.kind === 'thr') {
      ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 7, y + 5); ctx.lineTo(x - 7, y + 5); ctx.closePath();
      ctx.lineWidth = 3.5; ctx.strokeStyle = HALO; ctx.stroke();
      ctx.fillStyle = done ? ROUTE_DIM : ROUTE_COLOR; ctx.fill();
    } else {
      // approach fix: diamond (hover point: circle with a cross)
      const r = sel || hov ? 9.5 : 8;
      ctx.beginPath();
      if (w.kind === 'hov') ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      else { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
      ctx.lineWidth = 4.5; ctx.strokeStyle = HALO; ctx.stroke();
      ctx.fillStyle = active ? ROUTE_COLOR : 'rgba(26,14,30,0.94)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = done ? ROUTE_DIM : ROUTE_COLOR; ctx.stroke();
      if (w.kind === 'hov') { ctx.beginPath(); ctx.moveTo(x - 3.5, y); ctx.lineTo(x + 3.5, y); ctx.moveTo(x, y - 3.5); ctx.lineTo(x, y + 3.5); ctx.lineWidth = 1.6; ctx.strokeStyle = active ? '#1a0716' : ROUTE_COLOR; ctx.stroke(); }
    }
    if (sel) { ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke(); }
    // label: name (approach fixes) + altitude
    const alt = w.kind === 'thr' ? null : route.altFor(w);
    const name = w.fixedAlt && w.kind === 'wpt' ? tr(w.name) : w.kind === 'wpt' ? '' : w.kind === 'thr' ? '' : tr(w.name);
    const spdStr = opts.speedText ? opts.speedText(w) : '';
    let altStr = alt != null ? `${fmtFt(alt)} ft${spdStr ? ` · ${spdStr}` : ''}` : spdStr;
    if (!name && !altStr) continue;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `800 11px ${SANS}`;
    const wN = name ? ctx.measureText(name).width : 0;
    ctx.font = `650 10.5px ${MONO}`;
    const wA = altStr ? ctx.measureText(altStr).width : 0;
    let bw = Math.max(wN, wA), bh = name && altStr ? 26 : 13;
    // right, left, below, above
    const gap = opts.occupied ? 20 : 14;
    let bx = x + 15, by = y - bh / 2, found = false;
    const strict = opts.protectControls && !opts.occupied;
    const fix = strict && name && altStr && (w.kind === 'if' || w.kind === 'faf');
    const avoidLine = strict || (!opts.occupied && (w.via || w.departure || route.approach?.profile));
    const VW = opts.width || Infinity, VH = opts.height || Infinity;   // keep labels inside the map
    // At a bend, also try the diagonals on the world route chart. A
    // crossed fallback can make an altitude or a speed impossible to read.
    // IF and FAF diamonds look alike. If the full label has no clear
    // position, try the four closest slots with just the identifier.
    for (let slot = 0; slot < (fix ? 12 : strict ? 8 : 4); slot++) {
      if (slot === 8) { bw = wN; bh = 13; altStr = ''; }
      const c = slot % 8;
      const cx = c === 2 || c === 3 ? x - bw / 2 : c % 2 ? x - 15 - bw : x + 15;
      const cy = c < 2 ? y - bh / 2 : c === 2 || c === 4 || c === 5 ? y + gap : y - gap - bh;
      if (cx < 4 || cx + bw > VW - 4 || cy < 4 || cy + bh > VH - 4) continue;
      if (!freeSpot(cx, cy, cx + bw, cy + bh, opts.occupied)) continue;
      if (!strict && !found) { bx = cx; by = cy; found = true; }
      if (avoidLine && crossesLabel(route, X, Y, cx, cy, bw, bh)) continue;
      bx = cx; by = cy; found = true; break;
    }
    // The scale and bottom toolbar occupy the area below VH. A distant
    // approach may wander into this strip while panning. If the slots
    // fail, keep the symbol and skip the text instead of forcing it onto
    // the scale. The route panel still lists the altitude and speed.
    if ((opts.occupied || opts.protectControls) && !found) continue;
    reserve(bx, by, bx + bw, by + bh);
    let ty = by + 6.5;
    ctx.lineWidth = 3.2; ctx.strokeStyle = HALO;
    if (name) {
      ctx.font = `800 11px ${SANS}`;
      ctx.strokeText(name, bx, ty); ctx.fillStyle = done ? ROUTE_DIM : '#ffc6f5'; ctx.fillText(name, bx, ty);
      ty += 13;
    }
    if (altStr) {
      ctx.font = `650 10.5px ${MONO}`;
      ctx.strokeText(altStr, bx, ty); ctx.fillStyle = done ? 'rgba(236,244,255,0.4)' : (opts.low && opts.low[i]) ? LOW_COLOR : 'rgba(236,244,255,0.86)'; ctx.fillText(altStr, bx, ty);
    }
  }
  // Optional last pass for place names on the big map. Leave the route's
  // layout untouched, even when the chart and route share an output array.
  if (opts.textBounds) for (let i = 0; i < nRects * 4; i++) opts.textBounds.push(RECTS[i]);
  ctx.restore();
}

/** Aircraft symbol at (x, y) CSS px, heading in degrees; heli = helicopter silhouette. */
export function drawAircraft(ctx, x, y, hdgDeg, size = 26, heli = false) {
  const p = heli ? HELI : PLANE;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((hdgDeg * Math.PI) / 180);
  const k = size / 24;
  ctx.scale(k, k);
  ctx.translate(-12, -12);
  if (p) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.4 / k; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.stroke(p);
    ctx.fillStyle = '#ffffff'; ctx.fill(p);
  } else {
    ctx.beginPath(); ctx.moveTo(12, 2); ctx.lineTo(19, 20); ctx.lineTo(12, 16); ctx.lineTo(5, 20); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill();
  }
  ctx.restore();
}

const TRAIL_COLORS = ['rgba(92,242,200,0.2)', 'rgba(92,242,200,0.34)', 'rgba(92,242,200,0.5)', 'rgba(92,242,200,0.72)'];
/**
 * Track trail: ring buffer of positions (Float32Array [x0, z0, x1, z1, …]), `count` valid points ending at index
 * `head` (exclusive). Drawn oldest → newest with fading alpha, in 4 alpha bands (4 strokes).
 */
export function drawTrail(ctx, buf, head, count, cap, X, Y, width = 2.4) {
  if (count < 2) return;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const bands = TRAIL_COLORS.length;
  for (let b = 0; b < bands; b++) {
    const i0 = Math.floor((count * b) / bands), i1 = Math.min(count - 1, Math.floor((count * (b + 1)) / bands));
    if (i1 <= i0) continue;
    ctx.beginPath();
    for (let k = i0; k <= i1; k++) {
      const idx = (head - count + k + cap) % cap;
      const px = X(buf[idx * 2], buf[idx * 2 + 1]), py = Y(buf[idx * 2 + 1], buf[idx * 2]);
      if (k === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.lineWidth = width; ctx.strokeStyle = TRAIL_COLORS[b];
    ctx.stroke();
  }
  ctx.restore();
}

// The rearm bearing is separate from the magenta flight plan. On a panned
// chart the base can be off screen even when the aircraft is off screen too.
const RETURN_DASH = [7, 5], MINI_DASH = [4, 3];
export function drawReturnBase(ctx, base, player, X, Y, width, height, mini = false, occupied) {
  if (!(width > 48 && height > 48)) return;
  const px = X(player.x, player.z), py = Y(player.z, player.x);
  const bx = X(base.x, base.z), by = Y(base.z, base.x);
  const ink = '#ffdc78', dark = '#171c21', r = mini ? 7 : 13;
  const cx = width / 2, cy = height / 2;
  const off = bx < r || by < r || bx > width - r || by > height - r;
  let x = bx, y = by, angle = 0;
  const padding = mini ? 19 : 22;
  const fromPlane = px > padding && px < width-padding && py > padding && py < height-padding;
  if (off) {
    // Clip along the actual bearing. Fall back to the chart centre when
    // the pilot has panned the aircraft outside the visible area.
    const ox = fromPlane ? px : cx, oy = fromPlane ? py : cy;
    const dx = bx - ox, dy = by - oy;
    angle = Math.atan2(dy,dx);
    const edgeX = dx > 0 ? width-padding : padding;
    const edgeY = dy > 0 ? height-padding : padding;
    let t = Math.min(dx ? (edgeX-ox)/dx : Infinity, dy ? (edgeY-oy)/dy : Infinity);
    // Step back along the same line to clear the expand and zoom controls.
    const step = (r+3) / Math.hypot(dx,dy);
    for (let i = 0; i < 6; i++) {
      x = ox + dx*t;
      y = oy + dy*t;
      const covered = mini ? x > width-43 && y < 43 :
        occupied && chartOccupied(occupied,x-r,y-r,x+r,y+r);
      if (!covered || t < step*3) break;
      t -= step;
    }
  }
  ctx.save();
  ctx.lineJoin = 'round';
  if (Math.hypot(x-px,y-py) > r*2) {
    ctx.beginPath();
    ctx.moveTo(px,py);
    ctx.lineTo(fromPlane ? x : bx, fromPlane ? y : by);
    ctx.setLineDash(mini ? MINI_DASH : RETURN_DASH);
    ctx.strokeStyle = HALO; ctx.lineWidth = mini ? 3 : 4; ctx.stroke();
    ctx.strokeStyle = ink; ctx.lineWidth = mini ? 1.4 : 2; ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.beginPath();
  if (off) {
    ctx.rotate(angle);
    ctx.moveTo(r,0); ctx.lineTo(-r,r*.72); ctx.lineTo(-r*.55,0); ctx.lineTo(-r,-r*.72); ctx.closePath();
    ctx.fillStyle = ink; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = dark; ctx.stroke();
  } else {
    ctx.arc(0,0,r,0,2*Math.PI);
    ctx.lineWidth = mini ? 4 : 5; ctx.strokeStyle = dark; ctx.stroke();
    ctx.lineWidth = mini ? 2 : 2.5; ctx.strokeStyle = ink; ctx.stroke();
  }
  ctx.restore();

  // Keep the tag on the chart and on the side away from the aircraft.
  const text = mini ? base.icao : base.icao + ' · ' + $t('İKMAL','weapons') + (base.arrival ? ' RWY ' + base.arrival : '');
  ctx.font = (mini ? '800 10px ' : '800 13px ') + MONO;
  const w = Math.ceil(ctx.measureText(text).width) + (mini ? 8 : 16), h = mini ? 15 : 22;
  const gap = r + 5;
  const left = Math.round(Math.max(4,Math.min(width-w-4,x-w/2)));
  const above = Math.round(y - gap - h), below = Math.round(y + gap);
  let tx = left, ty = above >= 4 && (y < py || below+h > height-4) ? above : below;
  for (let i = 0; i < 4; i++) {
    const u = i < 2 ? left : Math.round(i === 2 ? x-gap-w : x+gap);
    const v = i < 2 ? (i === 0 ? ty : ty === above ? below : above) : Math.round(y-h/2);
    if (u < 4 || u+w > width-4 || v < 4 || v+h > height-4) continue;
    if (mini && ((v < 43 && u+w > width-43) || (v+h > height-32 && u+w > width-64))) continue;
    if (occupied && chartOccupied(occupied,u,v,u+w,v+h)) continue;
    if (px >= u-r && px <= u+w+r && py >= v-r && py <= v+h+r) continue;
    tx = u; ty = v; break;
  }
  occupied?.push(tx-3,ty-3,tx+w+3,ty+h+3,x-r-2,y-r-2,x+r+2,y+r+2);
  ctx.fillStyle = dark; ctx.fillRect(tx,ty,w,h);
  ctx.lineWidth = 1; ctx.strokeStyle = ink; ctx.strokeRect(tx+.5,ty+.5,w-1,h-1);
  ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text,tx+w/2,ty+h/2+.5);
  ctx.restore();
}
