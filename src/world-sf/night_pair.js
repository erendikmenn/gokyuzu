// The night light map pair (docs/visual/gece.md "ground"): night_lights.png + night_lights.json. One contract for the
// release build (tools/deploy/build_dist.mjs) and the runtime loader (night_ground.js), so a pair the build lets through
// is a pair the game uses. No three.js here: the build imports it under Node.

/** Image sizes the loader takes: square, a power of two from 256 to 4096 px. */
export const NIGHT_MIN = 256, NIGHT_MAX = 4096;
export const nightSizeOk = (w, h) => w === h && w >= NIGHT_MIN && w <= NIGHT_MAX && (w & (w - 1)) === 0;

/** Two world-to-local rows and a normalized atlas rectangle for a long rotated coast. */
export function coastRows({ origin: [x, z], angle, span: [w, h], uv }) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[c/w, s/w, -(x*c + z*s)/w, 0], [-s/h, c/h, (x*s - z*c)/h, 0], uv];
}

/**
 * The sidecar and the image agree and make sense: 4 finite ordered bounds, an image of a supported size equal to the
 * required meta.size. Returns an error string or ''. (A bad pair must leave the black fallback, never NaN / Inf UVs.)
 * The PNG itself: 8-bit, non-interlaced, grey / grey+alpha / RGB / RGBA (R and G are read; the release build
 * decodes it fully: tools/deploy/night_pair_check.mjs).
 */
export function nightPairError(meta, W, H) {
  if (!meta || typeof meta !== 'object') return 'sidecar is not a JSON object';
  const b = meta.box;
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return 'box is not 4 finite numbers';
  if (!(b[2] > b[0] && b[3] > b[1])) return 'box is not ordered (minX, minZ, maxX, maxZ)';
  if (meta.rings !== undefined) {
    const { path, tile, cells, origin, tiles } = meta.rings || {};
    if (typeof path !== 'string' || !/^[\w/]+\/$/.test(path) || !(tile >= 64 && (tile & (tile - 1)) === 0) || !Array.isArray(cells) || cells.length !== 2 || !cells.every((c) => c > 0) ||
        !Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite) || !(meta.rows > 0 && meta.rows < meta.size) ||
        !Array.isArray(tiles) || tiles.length !== 2 || !tiles.every((t) => Array.isArray(t) && t.length % 3 === 0 && t.every((v) => Number.isInteger(v) && v >= 0 && v < 65536))) {
      return 'invalid night light rings';
    }
  }
  if (meta.coast !== undefined) {
    const { origin, angle, span, uv } = meta.coast || {};
    const valid = (list, n) => Array.isArray(list) && list.length === n && list.every(Number.isFinite);
    if (!meta.rings || !valid(origin, 2) || !valid(span, 2) || !valid(uv, 4) || !Number.isFinite(angle) ||
        span.some(v => v < 1) || uv.some(v => v <= 0) || uv[0]+uv[2] >= .5 || uv[1]+uv[3] >= .5 ||
        origin[0] < b[0] || origin[0] > b[2] || origin[1] < b[1] || origin[1] > b[3]) {
      return 'invalid coastal night inset';
    }
  }
  if (!nightSizeOk(W, H)) return `image ${W}x${H} is not a square power of two ${NIGHT_MIN}..${NIGHT_MAX}`;
  if (meta.size !== W) return `image ${W} px does not match size ${meta.size}`;
  return '';
}
