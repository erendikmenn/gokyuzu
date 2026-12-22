// The front cockpit's round dials: which there are, and where each is in the one texture 'f4.instruments' draws
// (src/avionics/f4.js). Shared by that painter and the model, which decides where on the panel a dial goes.
// Set: docs/aircraft/f4-veri.md section 12 (ADI, HSI, standby attitude, altimeter, vertical speed, AOA, two engine columns of
// fuel flow, rpm, EGT and nozzle); airspeed and accelerometer after T.O. 1F-4E-1.

export const atlas = 512;
/** kind: [left, top, size] in the texture, pixels from its top left corner. The big dials get the big cells. */
export const cells = {
  adi: [0, 0, 192], hsi: [192, 0, 192], standby: [384, 0, 128],
  asi: [0, 192, 128], alt: [128, 192, 128], vvi: [256, 192, 128], aoa: [384, 192, 128],
  flow_L: [0, 320, 96], rpm_L: [96, 320, 96], egt_L: [192, 320, 96], nozzle_L: [288, 320, 96], g: [384, 320, 96],
  flow_R: [0, 416, 96], rpm_R: [96, 416, 96], egt_R: [192, 416, 96], nozzle_R: [288, 416, 96],
};
/** Clear pixels between a face and the edge of its cell, for the texture filter. */
export const gutter = 2;

/**
 * Arrays for one BufferGeometry with a square per dial, in the plane of the panel (x right, y up, z towards the pilot):
 * the mesh the model registers as `screen_instruments`. places: { kind: [x, y, r] }, r = radius of the visible face; any
 * unit. The corners of the squares are transparent (alphaTest), so they may lie over bezels.
 */
export function dialQuads(places) {
  const position = [], normal = [], uv = [], index = [];
  for (const [kind, [x, y, r]] of Object.entries(places)) {
    const [u, v, size] = cells[kind], h = r * size / (size - 2 * gutter), n = position.length / 3;
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      position.push(x + sx * h, y + sy * h, 0); normal.push(0, 0, 1);
      uv.push((u + (sx + 1) / 2 * size) / atlas, 1 - (v + (1 - sy) / 2 * size) / atlas);
    }
    index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
  }
  return { position, normal, uv, index };
}

/** Head-up display: the degrees at the pilot's eye its picture covers. top: how far its upper edge is above the nose.
 *  The scale is the largest at which the flight path marker is still free at the approach angle of attack (hud.js: 0.78 of the height).
 *  Laid out on the glass by blender/aircraft/f4/cockpit.py (cockpit_layout.py HUD_VIEW). */
export const hudView = { top: 1.2, height: 16.9, width: 19.27 };
