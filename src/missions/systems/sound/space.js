// How a sound travels in the game's air (no DOM, no Web Audio): where a moving source was when it made what is heard now,
// how far off that is, how its pitch has shifted and what is left of it.
export const C_SOUND = 343;

/**
 * What `ear` hears now of a source in straight flight. src, ear: { x, y, z, vx, vy, vz } (m, m/s).
 * out: { heard, far (m, from where it was made), rate (Doppler), x, y, z (unit vector ear → that place), late (s) }.
 * A source faster than sound is silent until its cone has passed the ear.
 */
export function hear(src, ear, out) {
  const rx = src.x - ear.x, ry = src.y - ear.y, rz = src.z - ear.z;
  const vx = src.vx || 0, vy = src.vy || 0, vz = src.vz || 0;
  // |r − v·t| = C·t, t: how long the sound has been on its way
  const a = C_SOUND * C_SOUND - vx * vx - vy * vy - vz * vz, b = rx * vx + ry * vy + rz * vz, c = rx * rx + ry * ry + rz * rz;
  let t;
  if (Math.abs(a) < 1) t = b > 0 ? c / (2 * b) : -1;
  else {
    const q = b * b + a * c;
    t = q < 0 ? -1 : a > 0 ? (-b + Math.sqrt(q)) / a : b < 0 ? -1 : (-b + Math.sqrt(q)) / a;   // (supersonic: the later one, made nearer)
  }
  if (!(t >= 0)) { out.heard = false; out.far = Math.sqrt(c); out.rate = 1; out.late = 0; out.x = out.y = 0; out.z = -1; return out; }
  const ex = rx - vx * t, ey = ry - vy * t, ez = rz - vz * t, far = Math.max(C_SOUND * t, 0.01);
  out.heard = true; out.far = far; out.late = t;
  out.x = ex / far; out.y = ey / far; out.z = ez / far;
  // along the line of sight: closing speeds of the ear and (then) of the source
  const near = (ear.vx || 0) * out.x + (ear.vy || 0) * out.y + (ear.vz || 0) * out.z, come = -(vx * out.x + vy * out.y + vz * out.z);
  out.rate = Math.min(2.6, Math.max(0.35, (C_SOUND + near) / Math.max(C_SOUND - come, 60)));
  return out;
}

/** Level against the distance: 1 inside `ref` metres, then (ref / d)^fall. */
export const fade = (far, ref = 40, fall = 0.8) => (far <= ref ? 1 : Math.pow(ref / far, fall));

/** What the air leaves of the high notes: the cut-off (Hz) after `far` metres (as src/audio/index.js has it for the player's own aircraft). */
export const dull = (far) => Math.max(180, 24000 * Math.pow(80 / Math.max(far, 80), 0.75));

/** A jet by the angle it is heard from: cosine of the angle between its flight and the way to the ear (1: it comes at you). */
export const jetBeam = (cos) => (cos > 0 ? 0.55 - 0.27 * cos : 0.55 + 0.45 * Math.min(1, -cos / 0.8));
export const fanBeam = (cos) => 0.45 + 0.275 * (1 + cos);
