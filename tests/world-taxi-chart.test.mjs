import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { attachTaxiChart, projectTaxiChart } from '../src/maps/world/taxi-chart.js';
import { worldApron } from '../src/ground/world-apron.js';
import spec from '../src/aircraft/a350/spec.js';

const chart = { v: 1, id: 'TEST', lines: [[-20, 3000, 300, 2500], [300, 2500, 1000, 1900]] };
const base = { icao: 'TEST', id: '01', x: 0, z: 0, heading: 0, headingDeg: 0 };
const utm = { fwd: (lon, lat) => [lon * 100000, lat * 100000] };
const check = data => projectTaxiChart(data, base, utm);
for (const edits of [{ v: 2 }, { id: 'NEAR' }, { lines: [] }, { lines: [[0, 0, 7]] },
  { lines: [[0,0,1,NaN]] }, { lines: [[0,0,10000000,0]] }, { lines: Array(4097).fill([0,0,1,1]) }]) {
  assert.throws(() => check({ ...chart, ...edits }));
}

// A neighbouring apron can have an unpaved island. Both rings keep
// their z14 closure and use exactly the same projection as the taxiway.
const outer=[0,0,10000,0,10000,10000,0,10000], hole=[200,200,300,200,300,300,200,300];
const survey=check({...chart,aprons:[[outer,hole]]});
assert.equal(survey.length,chart.lines.length);
assert.deepEqual(survey.aprons[0].map(r=>r[2]),[{x:100,z:-100},{x:3,z:-3}]);
for (const aprons of [null,{},[[]],[[[0,0,7,0]]],[[outer,hole.slice(1)]],[[outer,[0,0,1,1,NaN,1]]],
  [[outer,[0,0,1,1,10000000,1]]],[Array(33).fill(outer)],Array(513).fill([outer]),[[Array(48000).fill(0)]]]) {
  assert.throws(()=>check({...chart,aprons}));
}

const apron = gate => worldApron({ x: 0, z: 0, gate, radius: 1000, taxiPaths: () => live },
  { icao: 'TEST', runways: [] }, null, spec);
let calls = 0, live = [];
const gate = { ...base };
attachTaxiChart(gate, utm);
assert.deepEqual(structuredClone(gate), base);
globalThis.irtifaTaxi = async () => { calls++; return gzipSync(JSON.stringify(chart)); };
const a = apron(gate);
assert.equal(calls, 0, 'opening unrelated fields must not start a network request');
assert.equal(a.taxiPaths(), live, 'keep the visible network pending a chart');
const first = gate.prepareTaxi();
assert.equal(first, gate.prepareTaxi());
await first;
const paths = a.taxiPaths();
assert.deepEqual(paths, check(chart));
assert.deepEqual(paths[0][1], paths[1][0]);
live = [[{ x: 3, z: -7 }]];
assert.equal(a.taxiPaths(), paths, 'tile eviction cannot replace the taxi network');
assert.equal(calls, 1);
for (const bad of [null, new Uint8Array(4), gzipSync('[]'), gzipSync(' '.repeat(2 ** 20 + 1))]) {
  const next = { ...base };
  attachTaxiChart(next, utm);
  globalThis.irtifaTaxi = async () => bad;
  await next.prepareTaxi();
  assert.equal(apron(next).taxiPaths(), live);
}
delete globalThis.irtifaTaxi;
console.log('PASS airport taxi data is lazy, bounded, projected once, and independent of visual tile eviction');
