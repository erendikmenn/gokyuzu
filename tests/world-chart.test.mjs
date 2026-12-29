import { routeProjection } from '../src/maps/world/game-route.js';
// node tests/world-chart.test.mjs
import assert from 'node:assert/strict';
import { greatCircle } from '../src/maps/world/geo.js';
import { movingChart, routeChart } from '../src/maps/world/game-chart.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord, worldAnchor } from '../src/maps/world/game-map.js';
import { distanceM } from '../src/maps/world-airports/geo.js';
import { sample } from './world-airfield-fixtures.mjs';

// Transport the game's local frame at a threshold crossing the dateline.
const a = { lat: 10, lon: 179.999 }, b = { lat: 10, lon: -179.999 };
const field = { ...a, id: 'TEST', runways: [{ a, b, aIdent:'09', bIdent:'27', geometry:'precise',
  lengthM: distanceM(a,b), widthM: 40 }] };
const grid = freeGrid({ lat: 10, lon: 177 }), [x,n] = grid.fwd(a.lon, a.lat);
const chart = movingChart(grid), position = { x, z: -n }, card = chart(position);
function runway() {
  return airportRecord(field, grid).airport.runways[0];
}
const before = runway();
assert.ok(grid.follow(position));
assert.equal(chart(position), card);
assert.ok(distanceM(grid.inv(x,n), a) < .001);
for (const [i, end] of runway().ends.entries()) {
  assert.ok(Math.hypot(end.x - before.ends[i].x, end.z - before.ends[i].z) < .5);
  assert.ok(Math.abs(end.headingTrue - before.ends[i].headingTrue) < .05);
}
console.log('PASS  moving chart, runway and course stay aligned through a dateline rebase');

const paris = { lat: 48.86, lon: 2.35 }, far = { lat: -48.86, lon: -177.64 };
const globe = freeGrid(paris), pan = movingChart(globe);
const old = pan({ x: 0, z: 0 });
assert.ok(old.labels.some(l => l.t === 'Paris'));
const [u,v] = globe.fwd(far.lon, far.lat);
const away = pan({ x: u, z: -v });
assert.deepEqual(away.labels, []);
assert.ok(distanceM(away.geo, far) < .001);
assert.deepEqual(pan({ x: 0, z: 0 }).labels, old.labels);
console.log('PASS  distant chart changes do not retain labels from the old region');

// Use a two-colour Earth so the real route rasterizer must wrap at ±180°.
globalThis.irtifaEarth = 'memory:earth';
globalThis.Image = class { width = 360; height = 180; async decode() {} };
globalThis.document = { createElement: () => ({
  getContext() {
    return {
      drawImage() {},
      getImageData(x,y,w,h) {
        const data = new Uint8ClampedArray(w*h*4);
        for (let i = 0; i < w*h; i++) data.set(i%w < w/2 ? [0,0,220,255] : [220,90,50,255], 4*i);
        return { data };
      },
      createImageData: (w,h) => ({ data: new Uint8ClampedArray(w*h*4) }),
      putImageData: ({ data }) => { this.pixels = data; },
    };
  },
}) };
for (const [start, end, date] of [
  [{ lat: 10, lon: 179 }, { lat: 10, lon: -179 }, true],
  [{ lat: 89, lon: 30 }, { lat: 89, lon: -150 }, false],
  [{ lat: 41.280044, lon: 28.725083 }, { lat: 40.6413, lon: -73.7781 }, false],
]) {
  // Give each synthetic field a real, local landing strip, including near the pole.
  function airport(id, p) {
    const b = { ...p, lat: p.lat - .025 };
    return { id, ...p, runways: [{ a:p, b, aIdent:'18', bIdent:'36', geometry:'precise',
      lengthM:distanceM(p,b), widthM:45, surface:'ASP' }] };
  }
  const anchor = worldAnchor(airport('FROM',start), airport('TO',end));
  const load = routeChart(anchor), result = await load();
  assert.equal(await load(), result);
  const { img, meta: m } = result;
  assert.equal(Math.max(m.width,m.height), 1024);
  const route = greatCircle(start, end);
  let last, crossings = 0;
  for (let i = 0; i <= 128; i++) {
    const p = route.at(i / 128 * route.distanceM);
    const [e,n] = anchor.utm.fwd(p.lon, p.lat);
    assert.ok(distanceM(p, anchor.utm.inv(e,n)) < .001);
    if (i === 64) assert.ok(Math.hypot(e - (m.minX+m.maxX)/2, -n - (m.minZ+m.maxZ)/2) < 1e-5);
    if (last) assert.ok(Math.abs(Math.hypot(e-last.e, n-last.n) - route.distanceM / 128) < 1e-5);
    const col = Math.floor((e-m.minX) / (m.maxX-m.minX) * m.width);
    const row = Math.floor((-n-m.minZ) / (m.maxZ-m.minZ) * m.height);
    const k = 4 * (col + row*m.width);
    assert.equal(img.pixels[k+3], 255);
    const sea = img.pixels[k] === 10;
    if (last && last.sea !== sea) crossings++;
    last = { e, n, sea };
  }
  if (date) assert.equal(crossings, 1);
}
assert.equal(await routeChart(worldAnchor(sample('KJFK')))(), null);
console.log('PASS  game route background, midpoint and continuous arc over the Atlantic, dateline and pole');

const transatlantic=routeProjection({lon:28.74,lat:41.26},{lon:-73.78,lat:40.65});
const overview=movingChart(transatlantic,430000);
const [jx,jn]=transatlantic.fwd(-73.78,40.65);
const city=overview({x:jx,z:-jn});
assert.ok(city.labels.some(l=>l.t==='Manhattan'));
for(const label of city.labels){
  const at=transatlantic.inv(label.routeX,-label.routeZ);
  assert.ok(Math.hypot(at.lat-label.lat,at.lon-label.lon)<1e-9,label.t+' in rotated arrival frame');
}
assert.deepEqual(overview({x:0,z:0}).labels,[]);
console.log('PASS remote labels in the route frame, arrival and return to the origin');
