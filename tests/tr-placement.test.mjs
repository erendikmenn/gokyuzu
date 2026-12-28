import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Colliders, fieldColliders } from '../src/world-sf/colliders.js';
import { initialPin, pinDistance, pinCovers, fieldBoxes, fieldSurfaces, fieldNeedsFiner, fieldSink } from '../src/world-sf/terrain-address.js';

const focus = { x: -151872, z: 306779 };
const home = [{ x0: -154302, z0: 302128, x1: -150372, z1: 308315 }];
const overlap = [-156672, 307712, 4608];
const neighbour = [-153600, 309248, 2048];
const aircraft = { x: -154494, z: 309551 };
assert.equal(pinDistance(neighbour, aircraft.x, aircraft.z), 894);
assert.equal(initialPin({}, focus, []), true);
assert.equal(initialPin({ box: neighbour }, focus, []), true);
assert.equal(initialPin({ box: neighbour, cityOnly: true }, focus, home), false);
assert.equal(initialPin({ box: overlap, cityOnly: true }, focus, home), false);
assert.equal(initialPin({ box: overlap, cityOnly: true }, aircraft, []), true);
const far = { x: -151820, z: 303678 };
assert.equal(initialPin({ box: overlap }, far, []), false);
assert.equal(initialPin({ box: overlap }, far, home), true);
assert.equal(initialPin({ box: overlap, cityOnly: true }, far, home), false);
const region = [-157536, 300022, -147136, 310422];
assert.equal(pinCovers({ box: overlap }, ...region, 'airport'), true);
assert.equal(pinCovers({ box: overlap, cityOnly: true }, ...region, 'airport'), false);
assert.equal(pinCovers({ box: overlap, cityOnly: true }, ...region), true);
assert.equal(pinCovers({ box: neighbour }, ...region), true);
assert.equal(pinCovers({ box: [0, 0, 2048] }, ...region), false);

// the ground is refined at an airfield: a tile 1 m wrong is good enough from 250 m on (a phone's from 500 m), and lies about that metre lower
assert.ok(fieldNeedsFiner(1, 1, 240) && !fieldNeedsFiner(1, 1, 260) && !fieldNeedsFiner(1, 0, 0));
assert.ok(fieldNeedsFiner(2.5, 1, 490) && !fieldNeedsFiner(2.5, 1, 510));
assert.equal(fieldSink({ err: 1, children: [] }, () => true), 1.15);
assert.equal(fieldSink({ err: 1, children: [] }, () => false), 0);
assert.equal(fieldSink({ err: 1, children: null }, () => true), 0);
assert.equal(fieldSink(null, () => true), 0);
const runways = JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url))), boxes = fieldBoxes(runways, 1000);
assert.equal(boxes.length, runways.airports.length);
runways.airports.forEach((a, k) => { for (const e of a.runways.flatMap(r => r.ends)) assert.ok(Math.min(e.x - boxes[k].x0, boxes[k].x1 - e.x, e.z - boxes[k].z0, boxes[k].z1 - e.z) > 999.9, a.icao); });
assert.deepEqual(fieldBoxes(null, 1), []);
const bases=(await import('../src/maps/tr.js')).MAP.airportBases;
assert.deepEqual(fieldSurfaces(runways,0),{fields:[],paved:boxes});
assert.deepEqual(fieldSurfaces(runways,4),{fields:boxes,paved:boxes});
const world=fieldSurfaces(runways,4,bases);
assert.deepEqual(world.paved,boxes);
assert.deepEqual(world.fields,boxes.filter((_,i)=>!['LTFM','LTBA','LTFJ'].includes(runways.airports[i].icao)));

// a parked aircraft keeps its own box on every visit, also when another one's model failed to load the first time
const owner = new Colliders(), plane = [900000.25, 1000.5, .3, 18, 2, 0, 12, 'uçak'], light = [900040, 1000, 0, 4, .6, 0, 3, 'uçak'];
const first = fieldColliders(owner, 'LTXX').addBox(...plane), later = fieldColliders(owner, 'LTXX');
assert.ok(later.again);
const own = later.addBox(...light);
assert.notEqual(own, first);
assert.equal(later.addBox(...plane), first);
assert.equal(fieldColliders(owner, 'LTXX').addBox(...light), own);
assert.equal(owner.items.length, 2);
console.log('PASS airport elevation requests retain runway data and skip neighbouring city-only cells');
