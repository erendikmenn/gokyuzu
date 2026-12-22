// CanvasRenderingContext2D.roundRect for browsers without it (Chrome < 99, Firefox < 112, Safari < 16): one missing
// method threw in every HUD redraw there. Import for the side effect before drawing.
export function installRoundRect(proto) {
  if (!proto || proto.roundRect) return;
  proto.roundRect = function (x, y, w, h, radii = 0) {
    let r = Array.isArray(radii) ? radii[0] : radii;
    r = Math.min(Math.abs(Number(r) || 0), Math.abs(w) / 2, Math.abs(h) / 2);
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}
installRoundRect(globalThis.CanvasRenderingContext2D?.prototype);
installRoundRect(globalThis.OffscreenCanvasRenderingContext2D?.prototype);
