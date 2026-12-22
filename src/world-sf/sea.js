// The colour of the seas by day (docs/visual/world.md). One colour table for every water made each shore turquoise; from the air
// the Bosphorus and Marmara are one deep blue to the quay, San Francisco Bay is grey-green with silt, and the turquoise
// belongs to the Aegean and the Mediterranean.

const MARMARA = { deep: [0.005, 0.034, 0.064], ocean: [0.004, 0.026, 0.052], shallow: [0.014, 0.062, 0.078] };
const AEGEAN = { deep: [0.003, 0.034, 0.072], ocean: [0.003, 0.027, 0.062], shallow: [0.012, 0.130, 0.122] };
const VAN = { deep: [0.004, 0.050, 0.088], ocean: [0.004, 0.044, 0.080], shallow: [0.030, 0.150, 0.150] };   // (soda water: clear blue, milky turquoise over the shoals)
const BAY = { deep: [0.012, 0.040, 0.052], ocean: [0.004, 0.026, 0.048], shallow: [0.032, 0.066, 0.070] };   // (grey-green silt; less blue than this reads as an olive stain beside the deep)

/**
 * How much of the sun's own mirror image is left on far water (m): the haze takes the light of the disc faster than that of the
 * sky, and near the horizon the waves hide one another. Without it a low sun has a twin on the horizon from 6 km up.
 */
export const GLINT_FAR = 45000;
export const glintGLSL = (dist) => `1.0 / (1.0 + pow(${dist} / ${GLINT_FAR.toFixed(1)}, 4.0))`;
/** Shared by every water program of the day look: roughness of far water, gain of the mirrored sky (grade: dayGrade() or null). */
export const seaLook = (grade) => ({ rough: 0.38, sky: grade ? grade.low.map((v, k) => 0.7 * v + 0.3 * grade.high[k]) : [1, 1, 1] });

/** Water colours (linear albedo) of a map for a camera at world z, x (m, south and east positive; Türkiye: 0, 0 = Galata). */
export function seaColours(mapId, z = 0, x = 0) {
  if (mapId === 'sf') return BAY;
  if (mapId !== 'tr') return MARMARA;
  const ramp = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
  // Marmara and the whole Black Sea coast (the grid bends north in the east) -> Aegean, Mediterranean and the reservoirs of the
  // south-east; Lake Van and Lake Erçek have a colour of their own
  const south = ramp((z - 90000) / 110000), van = 1 - ramp((Math.hypot(x - 1222000, z - 146000) - 70000) / 90000);
  const mix = (key) => MARMARA[key].map((v, i) => { const s = v + (AEGEAN[key][i] - v) * south; return s + (VAN[key][i] - s) * van; });
  return { deep: mix('deep'), ocean: mix('ocean'), shallow: mix('shallow') };
}
