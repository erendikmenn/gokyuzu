import assert from 'node:assert/strict';
import { buildLights, LIGHT_CD } from '../src/world-sf/airports_lights.js';

const types = [11, 12, 13, 13, 10, 19, 2];
const a = {
  'lights.pos': Float32Array.from(types.flatMap((k, i) => [5 * i, 0, .6])),
  'lights.type': Uint8Array.from(types),
  'lights.hdg': Float32Array.from([-1, -1, 20, 20, 20, -1, 20]),
  'lights.param': Float32Array.from([0, 0, 0, .5, 3.2, 0, 0]),
  'lights.mode': new Uint8Array(types.length),
};
const lights = (nightK, isWebGPURenderer = false) => buildLights(
  { origin: [0, 0], icao: 'TEST', radius: 200 }, a,
  { nightK, renderer: { isWebGPURenderer }, terrain: { getHeight: () => 200 } });
const night = lights(1), day = lights(0), stock = lights(1, true);
const { iPos, iDir, iPar, iCd } = night.geometry.attributes;
assert.equal(night.geometry.instanceCount, types.length);
assert.deepEqual(iPos.array, day.geometry.attributes.iPos.array);
assert.deepEqual(iDir.array, day.geometry.attributes.iDir.array);
assert.deepEqual(Array.from(iCd.array), types.map(k => LIGHT_CD[k]));
assert.deepEqual(types.map((_, i) => iPar.getX(i)), [-1, -1, 3, 3, 2, 0, 0]);
assert.deepEqual(day.geometry.attributes.iPar.array, stock.geometry.attributes.iPar.array);
assert.equal(day.geometry.attributes.iPar.getX(0), 0);
assert.equal(day.geometry.attributes.iPar.getX(1), 0);
assert.ok(Math.abs(iPar.getZ(4) - 3.2) < 1e-5);
for (let f = 0; f < 75; f++) {
  const on = i => (f / 60 * .8 + iPar.getY(i)) % 1 >= .5;
  assert.notEqual(on(2), on(3));
}
assert.match(night.material.vertexShader, /col \*= mix\(.027, 1., activeHalf\)/);
assert.match(night.material.vertexShader, /smoothstep\(90., 380., dist0\)/);
console.log('PASS near-field taxi light sampling, guard pair phases, PAPI, WebGPU and day attributes');
