// Render current room members in the map's own coordinate frame. No route,
// airport, waypoint or collision data is modified. Reuse label scratch space
// even when the large map redraws at 30 Hz over a running flight.
import { MAX_PLAYERS, PILOTS } from './protocol.js';
import { seatColour } from './invite.js';

const DARK = '#071926ec';

export function mapPilots({ state, touch }, seats) {
  const { navMap, hud } = state;
  const xs = new Float64Array(MAX_PLAYERS), ys = new Float64Array(MAX_PLAYERS);
  const prevX = new Float64Array(MAX_PLAYERS), prevZ = new Float64Array(MAX_PLAYERS);
  let previous = 0, nextCheck = 0;

  function draw(ctx, X, Y, width, height) {
    const big = !!width;
    if (!big) width = height = X(state.view.position.x) * 2; // minimap is square and centred on the pilot
    const halfW = big ? 33 : 7, halfH = big ? 10 : 7;
    let count = 0;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.font = big ? 'bold 12px system-ui,sans-serif' : 'bold 9px system-ui,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < seats.length; i++) {
      const peer = seats[i];
      if (!peer?.sampled) continue;
      const p = peer.group.position;
      const x = X(p.x), y = Y(p.z);
      if (x < 0 || y < 0 || x > width || y > height) continue;
      const colour = seatColour(i), q = peer.group.quaternion;
      const heading = Math.atan2(-2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
      const ax = x + (x > width - 2 * halfW - 26 ? -1 : 1) * (halfW + (big ? 21 : 12));
      const dy = y < height / 2 ? 1 : -1;
      let ay = y - dy * (big ? 12 : 9);
      if (ay < halfH || ay > height - halfH) ay = y + dy * halfH;
      // Shift only the label, not the true aircraft position. When an entire
      // group shares a pixel, stop adding labels at the edge of the canvas.
      for (let j = 0; j < count; j++) {
        if (Math.abs(xs[j] - ax) < 2 * halfW && Math.abs(ys[j] - ay) < 2 * halfH + 1) {
          ay = ys[j] + dy * (2 * halfH + 2);
          j = -1;
        }
      }
      if (ay >= halfH && ay <= height - halfH) {
        xs[count] = ax; ys[count++] = ay;
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ax, ay); ctx.stroke();
        ctx.fillStyle = DARK;
        ctx.fillRect(ax - halfW, ay - halfH, 2 * halfW, 2 * halfH);
        ctx.fillStyle = colour;
        ctx.fillText(big ? PILOTS[i] : PILOTS[i][0], ax, ay, 2 * halfW - 3);
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(heading);
      if (!big) ctx.scale(.62, .62);
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
      ctx.strokeStyle = DARK; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = colour; ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function update(now) {
    // The minimap sleeps on a parked aircraft. Only wake its own canvas,
    // at most four times per second, when another pilot has actually moved.
    if (touch || now < nextCheck) return;
    nextCheck = now + 250;
    let mask = 0, moved = false;
    for (let i = 0; i < seats.length; i++) {
      const peer = seats[i];
      if (!peer?.sampled) continue;
      mask |= 1 << i;
      const p = peer.group.position;
      if (!(previous & (1 << i)) || Math.abs(p.x - prevX[i]) + Math.abs(p.z - prevZ[i]) > 6) {
        prevX[i] = p.x;
        prevZ[i] = p.z;
        moved = true;
      }
    }
    if (moved || mask !== previous) hud.invalidateMinimap();
    previous = mask;
  }

  navMap.setTrafficOverlay(draw);
  return { update, dispose() { navMap.setTrafficOverlay(null); hud.invalidateMinimap(); } };
}
