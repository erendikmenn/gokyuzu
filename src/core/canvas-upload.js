// 2D canvases that become textures: who should draw them, the graphics card or the processor?
// Chrome draws a canvas on the card. Behind Direct3D 11 (every Windows PC) it then cannot hand the picture over to WebGL: each upload
// reads the canvas back and sends it up again, and waits for the card in between. One 1024 x 1024 cockpit display took 13 ms on a
// Radeon (integrated) and 11 to 20 ms on an RTX 3060; drawn by the processor (willReadFrequently) 2 to 3 ms. On a Mac it is the other
// way round (Metal, M4: 0.6 ms against 5), so the choice is made for D3D11 only.
// Canvases that are drawn into each other must all be of one kind, or the reading back only moves there.
import { detectDevice, hardwareD3D11 } from './gpu-device.js';

/** The 2D context of a canvas whose picture goes to WebGL (or into such a canvas). */
export function uploadContext(canvas, options = {}, device = detectDevice()) {
  return canvas.getContext('2d', hardwareD3D11(device) ? { ...options, willReadFrequently: true } : options);
}
