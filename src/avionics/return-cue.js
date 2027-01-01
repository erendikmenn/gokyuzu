// Display-only guidance shared by the glass, the exterior tape and the HUD
// overlay. Keep it off the published flight snapshot and out of LNAV.
const cues = new WeakMap();

export function setReturnCue(flight, cue) {
  if (cue) cues.set(flight, cue);
  else cues.delete(flight);
}

export function returnCue(flight) {
  const cue = cues.get(flight);
  return cue?.active && !flight.crashed ? cue : null;
}

// A hollow steerpoint at its actual bearing, a chevron at either tape stop.
// The glass and the exterior compass use different pixels per degree.
export function drawReturnBug(g, turn, cx, y, ppd, limit, radius) {
  const offset = turn * ppd;
  const x = cx + Math.max(-limit, Math.min(limit, offset));
  g.beginPath();
  if (Math.abs(offset) > limit) {
    const side = Math.sign(offset) * radius;
    g.moveTo(x-side,y-radius);
    g.lineTo(x+side,y);
    g.lineTo(x-side,y+radius);
  } else {
    g.moveTo(x,y-radius);
    g.lineTo(x+radius,y);
    g.lineTo(x,y+radius);
    g.lineTo(x-radius,y);
    g.closePath();
  }
  g.stroke();
  return x;
}
