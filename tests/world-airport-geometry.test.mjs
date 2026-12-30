import assert from 'node:assert/strict';
import { PbfWriter } from 'pbf';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';

const writer = new PbfWriter();
writer.writeMessage(3, (_, layer) => {
  layer.writeVarintField(15, 2);
  layer.writeStringField(1, 'aeroway');
  layer.writeVarintField(5, 1024);
  layer.writeStringField(3, 'class');
  for (const [i, [kind, type, line]] of [
    ['apron', 3, [[-20, 0], [450, 0], [450, 1026], [-20, 1026]]],
    ['taxiway', 2, [[-32, 54], [412, 56], [1050, 56]]],
    ['taxiway', 2, [[-6, 63], [-2, 78]]],
    ['taxiway', 2, [[1024, 22], [1024, 90]]],
    ['runway', 2, [[102, 0], [102, 450]]],
  ].entries()) {
    layer.writeMessage(4, (_, value) => value.writeStringField(1, kind));
    layer.writeMessage(2, (_, feature) => {
      feature.writePackedVarint(2, [0, i]);
      feature.writeVarintField(3, type);
      const commands = [];
      const zig = v => (v << 1) ^ (v >> 31);
      let x = 0, y = 0;
      for (const [j, [u, v]] of line.entries()) {
        if (j === 0) commands.push(9);
        if (j === 1) commands.push(((line.length - 1) << 3) | 2);
        commands.push(zig(u - x), zig(v - y));
        x = u; y = v;
      }
      if (type === 3) commands.push(15);
      feature.writePackedVarint(4, commands);
    });
  }
});
const job = { x: 4834, y: 6164, size: 768 };
assert.equal(airportGeometry(new ArrayBuffer(0), job), null);
const plan = structuredClone(airportGeometry(writer.finish(), job));
assert.deepEqual(plan.tile, [4834, 6164]);
assert.equal(plan.taxi.length, 1);
assert.equal(plan.apron.length, 1);
assert.equal(plan.taxi[0][0], 0);
assert.equal(plan.taxi[0].at(-2), 4096);
for (const p of [...plan.taxi, ...plan.apron.flat()]) assert.ok(p.every(v => v >= 0 && v <= 4096));
console.log('PASS airport worker preserves clipped MVT taxiways and apron polygons without duplicate boundary lines');
