// The peer behind a 737 on climb-out used to cover the touch landing button.
import assert from 'node:assert/strict';
import { markers } from '../src/online/markers.js';

function element() {
  const flags = new Set();
  return {
    children: [], flags,
    classList: { toggle(name, on) { if (on) flags.add(name); else flags.delete(name); } },
    appendChild(n) { this.children.push(n); },
    style: { setProperty() {} }, setAttribute() {},
  };
}
const listeners = new Set();
globalThis.document = { createElement: element };
globalThis.innerWidth = 844;
globalThis.innerHeight = 390;
globalThis.window = {
  addEventListener(event, fn) { assert.equal(event, 'resize'); listeners.add(fn); },
  removeEventListener(event, fn) { assert.equal(event, 'resize'); listeners.delete(fn); },
};

let layout, reads = 0;
const observed = new Set();
globalThis.ResizeObserver = class {
  constructor(fn) { assert.equal(observed.size, 0); layout = fn; }
  observe(row) { observed.add(row); }
  disconnect() { observed.clear(); }
};
const row = top => ({
  top,
  getBoundingClientRect() {
    reads++;
    return { top: this.top, width: this.top ? 158 : 0, height: this.top ? 44 : 0, left: 158, right: 316 };
  },
});
const button = row(336), card = row(0);
const root = element();
root.parentElement = { querySelectorAll() { return [card, button]; } };
const m = markers(root, true, false), mark = root.children[0];
assert.deepEqual(observed, new Set([root, card, button]));
const seat = { id: 0, sampled: true, distance: 150, front: false, x: 0, y: -2, radius: .1 };
function draw(s) {
  m.update([s], 100, true);
  assert.equal(mark.hidden, false);
  const xy = /translate3d\((\d+)px,(\d+)px/.exec(mark.style.transform);
  return xy.slice(1).map(Number);
}
layout();
const before = reads;
for (let i = 0; i < 120; i++) {
  const [x, y] = draw(seat);
  assert.ok(x > 158 && x < 316);
  assert.ok(y > 88 && y + 15 <= button.top);
}
assert.equal(reads, before, 'no layout reads in the frame loop');
assert.ok(mark.flags.has('gko-edge'));
button.top = 0;
card.top = 250;
layout();
assert.ok(draw(seat)[1] + 15 <= card.top);
const projected = { ...seat, front: true, x: 240 / 422 - 1, y: 1 - 320 / 195 };
assert.ok(draw(projected)[1] + 4 <= card.top);
assert.ok(mark.flags.has('gko-compact'));
assert.equal(draw({ ...projected, x: .25 })[1], 294, 'the rest of the cockpit stays usable');
assert.ok(!mark.flags.has('gko-compact'));
card.top = 0;
globalThis.innerHeight = 414;
for (const resize of listeners) resize();
layout();
assert.equal(draw(seat)[1], 381, 'reclaim the edge after the card closes');
m.dispose();
assert.equal(observed.size, 0);
assert.equal(listeners.size, 0);

for (const [touch, tag] of [[false, false], [true, true]]) {
  const other = markers(element(), touch, tag);
  assert.equal(observed.size, 0);
  other.dispose();
}
assert.equal(listeners.size, 0);
console.log('Touch markers leave the landing controls clear without per-frame layout reads.');
