// Pure regional policy for a local terrain frame (+Z south). No map registry, renderer or climate downloads.
// Input is optional metadata, not a sample taken each frame. A missing line never implies snow.
const bounded = (v, lo, hi, fallback) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
export function atlasRegion({ latitude, humidity, snowLine } = {}) {
  // Aspect bias weakens at low latitudes, then reverses in the southern hemisphere.
  const pole = bounded(latitude, -30, 30, 0) / 30;
  const wet = bounded(humidity, 0, 1, 0.5);
  return { pole, wet, line: bounded(snowLine, 0, 9000, 0) };
}
