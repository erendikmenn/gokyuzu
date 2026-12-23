// The aircraft's displays (src/avionics) without a browser: a canvas that keeps every text, line and picture of the last drawing, in
// the canvas's own pixels, and a clock that the test moves.
const mul = (m, a, b, c, d, e, f) => [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
class CanvasRenderingContext2D {
  constructor(canvas) { this.on = canvas; this.p = { fillStyle: '#000', strokeStyle: '#000', font: '10px x', textAlign: 'left', globalAlpha: 1, lineWidth: 1 }; this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.path = []; this.forget(); }
  forget() { this.texts = []; this.lines = []; this.images = []; }
  get canvas() { return this.on; }
  save() { this.stack.push([this.m, { ...this.p }]); }
  restore() { const t = this.stack.pop(); if (t) [this.m, this.p] = t; }
  setTransform(...a) { this.m = a.slice(0, 6); }
  resetTransform() { this.m = [1, 0, 0, 1, 0, 0]; }
  transform(...a) { this.m = mul(this.m, ...a); }
  translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
  scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0); }
  at(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  fillText(s, x, y) { const [X, Y] = this.at(x, y); this.texts.push({ s: String(s), x: X, y: Y }); }
  beginPath() { this.path = []; }
  moveTo(x, y) { this.path.push(this.at(x, y)); }
  lineTo(x, y) { this.path.push(this.at(x, y)); }
  stroke() { this.lines.push(this.path.slice()); }
  drawImage(image, ...box) { this.images.push({ image, box }); }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(x, y, w, h) { return this.createImageData(w, h); }
  measureText(s) { return { width: String(s).length * 0.6 * parseFloat(/([\d.]+)px/.exec(this.p.font)?.[1] || 20) }; }
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  getLineDash() { return []; }
}
for (const k of ['strokeText', 'fillRect', 'strokeRect', 'clearRect', 'closePath', 'rect', 'arc', 'arcTo', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'roundRect', 'fill', 'clip', 'setLineDash', 'putImageData']) CanvasRenderingContext2D.prototype[k] = () => {};
for (const k of ['fillStyle', 'strokeStyle', 'font', 'textAlign', 'textBaseline', 'globalAlpha', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'globalCompositeOperation', 'filter', 'imageSmoothingEnabled', 'shadowBlur', 'shadowColor']) {
  Object.defineProperty(CanvasRenderingContext2D.prototype, k, { configurable: true, get() { return this.p[k]; }, set(v) { this.p[k] = v; } });
}
globalThis.CanvasRenderingContext2D = CanvasRenderingContext2D;
class Canvas { constructor() { this.width = 300; this.height = 150; this.style = {}; } getContext() { return (this.c ||= new CanvasRenderingContext2D(this)); } addEventListener() {} }
globalThis.document = { hidden: false, createElement: () => new Canvas(), addEventListener() {} };
globalThis.window = globalThis;

let clock = 1000;
performance.now = () => clock;
const { createDisplay: create } = await import('../src/avionics/index.js');
export const createDisplay = (type) => create(type, { shared: false });
/**
 * Draw `display` for `seconds`, ten times a second (`step(dt)` flies in between). Returns the last picture, scaled to
 * `size` [width, height]: its texts [{ s, x, y }], the words() of them, its lines and pictures.
 */
export function draw(display, flight, world, seconds, step = null, size = null) {
  const g = display.canvas.getContext(), kx = size ? size[0] / display.canvas.width : 1, ky = size ? size[1] / display.canvas.height : 1;
  for (let k = 0; k < seconds * 10; k++) {
    step?.(0.1); clock += 100;
    const kept = [g.texts, g.lines, g.images], n = display.draws;
    g.forget(); display.update(0.1, flight, world, false, clock);
    if (display.draws === n) [g.texts, g.lines, g.images] = kept;
  }
  const texts = g.texts.map((e) => ({ s: e.s, x: e.x * kx, y: e.y * ky }));
  return { texts, words: texts.map((e) => e.s), lines: g.lines.map((l) => l.map(([x, y]) => [x * kx, y * ky])), images: g.images,
    near: (x, y, dx = 40, dy = 5) => texts.filter((e) => Math.abs(e.x - x) <= dx && Math.abs(e.y - y) <= dy).map((e) => e.s) };
}
