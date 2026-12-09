// Millimetres in the panel drawing (right, height above ground, clear radius).
// Source: blender/aircraft/nf5/cockpit_layout.py, DIALS. Shared by the quad and its canvas.
export const dials = [
  ['asi', -191, 2000, 37], ['adi', -92, 2001, 44], ['alt', 26, 2001, 40],
  ['aoa', -192, 1906, 33], ['hsi', -92, 1898, 42], ['vvi', 26, 1899, 39],
  ['g', -152, 2090, 25],
];

// Leave a small transparent gutter for texture filtering.
export const panel = { left: -231, top: 2118, width: 300, height: 265 };
