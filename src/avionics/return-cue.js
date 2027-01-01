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
