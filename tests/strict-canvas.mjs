// A stand-in for the browser's 2D canvas, for tests of what is drawn: every call goes through, and what a browser answers with an error (or
// draws nowhere) is one here: places that are not numbers, radii below zero, gradients out of range, images without a size, words like "NaN".
export const seen = { calls: 0, words: new Set(), bad: null };
const fail = (why) => { throw new Error(why); };
const finite = (name, a) => { for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) fail(`${name}(${[...a].map(String).join(', ')})`); };
const gradient = (name) => (...a) => { finite(name, a); if (name === 'createRadialGradient' && (a[2] < 0 || a[5] < 0)) fail(`${name}: radius below 0`); return { addColorStop(o, c) { if (!(o >= 0 && o <= 1)) fail(`addColorStop(${o})`); colour(c); } }; };
const colour = (c) => { if (typeof c === 'string' && /NaN|undefined|null|Infinity/.test(c)) fail(`colour ${c}`); };
export class Ctx {
  constructor(canvas) { this.canvas = canvas; this.depth = 0; this._p = { fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', globalCompositeOperation: 'source-over', filter: 'none' }; }
}
for (const name of ['fillStyle', 'strokeStyle', 'globalAlpha', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'globalCompositeOperation', 'filter', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'imageSmoothingEnabled', 'imageSmoothingQuality', 'letterSpacing', 'direction']) {
  Object.defineProperty(Ctx.prototype, name, { get() { return this._p[name]; }, set(v) { if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) fail(`${name} = ${v}`); colour(v); if (name === 'font' && !/\d(\.\d+)?px/.test(v)) fail(`font ${v}`); this._p[name] = v; }, configurable: true });
}
const METHODS = {
  save() { this.depth++; }, restore() { if (--this.depth < 0) fail('restore without save'); }, reset() { this.depth = 0; },
  fillText(t, ...a) { word(t); finite(`fillText "${t}"`, a); }, strokeText(t, ...a) { word(t); finite(`strokeText "${t}"`, a); }, measureText(t) { word(t); return { width: String(t).length * 0.55 * parseFloat(/([\d.]+)px/.exec(this.font)[1]), actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2 }; },
  arc(...a) { finite('arc', a); if (a[2] < 0) fail(`arc: radius ${a[2]}`); }, ellipse(...a) { finite('ellipse', a); if (a[2] < 0 || a[3] < 0) fail('ellipse: radius below 0'); }, arcTo(...a) { finite('arcTo', a); if (a[4] < 0) fail('arcTo: radius below 0'); },
  roundRect(...a) { finite('roundRect', a.flat()); if ([a[4] ?? 0].flat().some((r) => r < 0)) fail('roundRect: radius below 0'); },
  setLineDash(d) { finite('setLineDash', d); if (d.some((v) => v < 0)) fail('setLineDash: below 0'); }, getLineDash() { return []; },
  drawImage(img, ...a) { if (!img || !(img.width > 0 && img.height > 0)) fail('drawImage: an image without a size'); finite('drawImage', a); },
  getImageData(x, y, w, h) { finite('getImageData', [x, y, w, h]); if (!Math.trunc(w) || !Math.trunc(h)) fail('getImageData: no size'); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }, createImageData(w, h) { if (!Math.trunc(w) || !Math.trunc(h)) fail('createImageData: no size'); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }, putImageData(d, ...a) { finite('putImageData', a); },
  createLinearGradient: gradient('createLinearGradient'), createRadialGradient: gradient('createRadialGradient'), createConicGradient: gradient('createConicGradient'), createPattern() { return {}; }, isContextLost() { return false; },
};
for (const name of ['beginPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'rect', 'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'clearRect', 'translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform']) METHODS[name] = function (...a) { finite(name, a); };
for (const [name, f] of Object.entries(METHODS)) Object.defineProperty(Ctx.prototype, name, { value(...a) { seen.calls++; return f.apply(this, a); }, configurable: true, writable: true });
function word(t) { if (t === undefined || t === null || /undefined|NaN|\bnull\b|Infinity|\[object/.test(String(t))) fail(`the word "${t}"`); if (seen.words.size < 20000) seen.words.add(String(t)); }
globalThis.CanvasRenderingContext2D = Ctx;
export class Canvas { constructor(w = 300, h = 150) { this.width = w; this.height = h; } getContext(k) { return k === '2d' ? (this._c ??= new Ctx(this)) : null; } }
