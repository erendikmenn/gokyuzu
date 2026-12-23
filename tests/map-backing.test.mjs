import assert from 'node:assert/strict';
import { chartOffset, followCentre, mapBacking } from '../src/ui/map-backing.js';

assert.equal(mapBacking(1289, 879), 64);
assert.equal(mapBacking(3840, 2160), 0);  // no loss of detail at a tile budget boundary
for (const scale of [.00061, .014, .13, .73, 1.8, 2.2]) {
  for (const pos of [-158000, 0, 1200.5, 334982.108]) {
    const start = followCentre(pos, scale);
    for (let frame = 0; frame < 200; frame++) {
      const x = pos + 145 * frame / 60;
      const centre = followCentre(x, scale);
      assert.ok(Math.abs(x - centre) * scale <= .500001);
      const offset = chartOffset(centre, start, scale, 64);
      if (Math.abs(Math.round((centre - start) * scale)) > 64) assert.equal(offset, -1);
      else {
        assert.ok(Number.isInteger(offset) && offset >= 0 && offset <= 128);
        // A live waypoint and the cached terrain project to the same pixel.
        const projected = 64 + (pos - start) * scale - offset;
        assert.ok(Math.abs(projected - (pos - centre) * scale) < 1e-6);
      }
    }
    assert.equal(chartOffset(pos + .45 / scale, pos, scale, 64), -1, 'fractional pan redraws');
    assert.equal(chartOffset(pos + 1 / scale, pos, scale, 0), -1, 'no border');
    assert.equal(chartOffset(pos - 64 / scale, pos, scale, 64), 0, 'leftmost usable pixel');
    assert.equal(chartOffset(pos + 64 / scale, pos, scale, 64), 128, 'rightmost usable pixel');
  }
}
console.log('PASS pixel-aligned chart tracking, edges, pan, scale and large displays');
