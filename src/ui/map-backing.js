// Work in physical pixels so an already-filtered chart is never resampled when
// the pilot pans or follows the aircraft. Arbitrary fractional pans, zoom and
// rotation get a new projection. No coordinates in the simulation are changed.
export function mapBacking(width, height) {
  // At the requested level a tile covers at least 320 device pixels. Do not
  // expand a viewport past the 64-tile cap used by map-tiles, even near a seam.
  const pad = 64;
  const nx = Math.ceil((width + 2 * pad) / 320) + 1;
  const ny = Math.ceil((height + 2 * pad) / 320) + 1;
  return nx * ny <= 64 ? pad : 0;
}

export function followCentre(value, scale) {
  return Math.round(value * scale) / scale;
}

export function chartOffset(value, anchor, scale, pad) {
  const delta = (value - anchor) * scale;
  const pixels = Math.round(delta);
  return Math.abs(delta - pixels) < 1e-6 && Math.abs(pixels) <= pad ? pad + pixels : -1;
}

// Only a fully opaque moving sheet can hide its lower layers. Account for
// both the authored fade and the sampling kernel at the image border.
// Bounds are in this sheet's axes, never raw longitude or route metres.
export function coversChart(meta, bounds, faded = false) {
  if (!meta?.opaque) return false;
  const { minX, maxX, minZ, maxZ, width, height } = meta;
  const border = faded ? .118 : 0;
  const dx = (maxX - minX) * (border + 4 / width);
  const dz = (maxZ - minZ) * (border + 4 / height);
  return bounds[0] >= minX + dx && bounds[1] >= minZ + dz &&
         bounds[2] <= maxX - dx && bounds[3] <= maxZ - dz;
}
