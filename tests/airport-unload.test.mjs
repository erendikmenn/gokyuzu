import assert from 'node:assert/strict';
import { createAirportStream } from '../src/world-sf/airport-stream.js';

// Four fields on a line, 60 km apart: with a radius of 45 km and 67.5 km to keep, a flight along them holds at most two.
const fields = ['A', 'B', 'C', 'D'].map((icao, k) => ({ icao, x: k*60000, z: 0 }));
const here = new Set(), log = [];
let most = 0;
const stream = createAirportStream(fields, 45000, {
  canBuild: () => true,
  async load(f) { assert.ok(!here.has(f.icao), 'never twice'); here.add(f.icao); log.push('+'+f.icao); most = Math.max(most, here.size); },
  unload(f) { assert.ok(here.delete(f.icao)); log.push('-'+f.icao); },
  retryDelay: () => 1000,
});
let now = 0;
const fly = async (from, to, step = 1000) => { for (let x = from; step > 0 ? x <= to : x >= to; x += step) await stream(x, 0, now += 1000); };
await fly(0, 180000);
assert.deepEqual(log, ['+A', '+B', '-A', '+C', '-B', '+D'], 'C is still within the 67.5 km at the end');
assert.equal(most, 2);
await fly(180000, 0, -1000);
assert.deepEqual([...here].sort(), ['A', 'B'], 'the way back builds them again');
log.length = 0;
for (let k = 0; k < 40; k++) await stream(k % 2 ? 44000 : 46000, 0, now += 1000);
assert.deepEqual(log, [], 'circling at the edge of the radius loads nothing again');

// Without unload (İstanbul, San Francisco) everything stays.
const kept = [];
const old = createAirportStream(fields, 45000, { canBuild: () => true, async load(f) { kept.push(f.icao); }, retryDelay: () => 1000 });
for (let x = 0; x <= 180000; x += 5000) await old(x, 0, x);
for (let x = 180000; x >= 0; x -= 5000) await old(x, 0, 400000-x);
assert.deepEqual(kept, ['A', 'B', 'C', 'D']);
console.log('PASS distant airfields give their memory back and return');
