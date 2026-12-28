// Exercise the real chart tile queue with deterministic, delayed image responses.
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { createDetailTiles } from '../src/ui/map-tiles.js';
import { terrainKey as key } from '../src/world-sf/terrain-address.js';

const pending = [], drawn = [], closed = [];
const canvas = () => {
  const c = { width: 0, height: 0 };
  c.getContext = () => ({ fillRect() {}, drawImage(b) { c.id = b.id; } });
  return c;
};
globalThis.document = { createElement: canvas };
globalThis.fetch = async url => String(url).endsWith('.json')
  ? Response.json({}) : new Promise(resolve => pending.push({ url: String(url), resolve }));
globalThis.createImageBitmap = async blob => {
  const id = await blob.text();
  return { id, width: 512, height: 512, close() { closed.push(id); } };
};
const ctx = { drawImage(c) { drawn.push(c.id); } };
const root = { L: 0, i: 0, j: 0, size: 131072, x0: 0, z0: 0 };
const makeWorld = () => {
  const nodes = new Map([[0, root]]);
  for (let i = 0; i < 8; i++) {
    nodes.set(key(4, i, 0), { L: 4, i, j: 0, x0: i * 8192, z0: 0, size: 8192, img: true });
  }
  return { terrain: { nodes } };
};
let rev = 0;
const tiles = createDetailTiles({ changed: () => rev++ });
const project = v => v * .01;
const paint = async cover => {
  drawn.length = 0;
  const args = [ctx, 100, 100, 48100, 8000, project, project, .01, 100];
  tiles.draw(...args, 4, cover);
  tiles.draw(...args);
  await flush();
};
const deliver = async (list, tag) => {
  for (const { resolve } of list) resolve(new Response(tag));
  await flush();
};

const mask = { minX: -500, maxX: 50000, minZ: -500, maxZ: 9000 };
const late = { terrain: { nodes: new Map() } };
tiles.setWorld(late);
assert.equal(tiles.available, false);
late.terrain.nodes.set(0, root);
tiles.setWorld(late);
assert.equal(tiles.available, true);
tiles.setWorld(makeWorld());
await paint(mask);
assert.equal(pending.length, 0, 'opaque chart covers the entire visible portion');
await paint({ ...mask, maxX: 38000 });
assert.equal(pending.length, 2, 'render the chart fringe and the landscape outside');
const stale = pending.splice(0);
tiles.setWorld(makeWorld());
await paint();
assert.equal(pending.length, 4, 'fresh queue independent of old pending requests');
const before = rev;
await deliver(stale, 'old');
assert.equal(rev, before, 'stale results cannot invalidate the new image');
assert.deepEqual(closed, ['old', 'old']);
const first = pending.splice(0);
first.shift().resolve(new Response(null, { status: 404 }));
await deliver(first, 'first');
assert.equal(rev, before + 4, 'failed tile frees a slot and schedules a redraw');
await paint();
assert.equal(pending.length, 2);
await deliver(pending.splice(0), 'second');
for (let frame = 0; frame < 100; frame++) {
  await paint();
  assert.equal(drawn.length, 5, 'all five successful tiles visible');
  assert.ok(!drawn.includes('old'));
}
assert.equal(pending.length, 0, 'no reload loop');
assert.equal(closed.length, 7, 'all decoded bitmaps were closed');
tiles.setWorld(null);
assert.equal(tiles.available, false);
// At mid zoom the L4 colour must still show through the transparency of
// the finer foreground tile, even when its first pass is under an opaque JPEG.
tiles.setWorld(makeWorld());
tiles.draw(ctx, 100, 100, 8100, 8000, project, project, .1, 10, 4, mask);
await flush();
assert.equal(pending.length, 1);
await deliver(pending.splice(0), 'mid-zoom');
console.log('PASS opaque chart clipping, late world, stale decodes, failure recovery and stationary queue');

// World chart: use native imagery while the approach edges are in flight.
const bay=makeWorld();
bay.axes=[1,0,0,1,0,0];
bay.terrain.nodes.set(0,{...root,img:true,fileL:0});
const hud=createDetailTiles({compact:true});
hud.setWorld(bay);
await flush();
assert.equal(pending.length,0);
tiles.setWorld(bay);
await flush();
assert.equal(pending.length,1);
assert.match(pending[0].url,/img\/0\/0_0\.webp/);
await deliver(pending.splice(0),'overview');
await paint();
assert.deepEqual(drawn,['overview']);
await deliver(pending.splice(0),'native');
await paint();
assert.equal(drawn[0],'overview');
assert.ok(drawn.includes('native'));
await deliver(pending.splice(0),'native');
tiles.setWorld(null);
console.log('PASS native overview precedes late approach tiles without HUD requests');

// An Istanbul inset has city-sized coordinates in the larger country's grid.
const inset={level:4,i:2,j:2};
const tr={...root,size:2097152,fileL:-1,img:true,x0:-325632,z0:-335872};
const ist={...root,x0:-63488,z0:-73728,L:4,fileL:3,i:2,j:2,img:true,
  inset:{L:0,i:0,j:0,base:'assets/ist/terrain/'}};
const country={axes:bay.axes,assets:'assets/tr/',terrain:{nodes:new Map([[0,tr],[key(4,2,2),ist]])}};
tiles.setWorld(country);
await flush();
assert.equal(pending.length,0);
tiles.setWorld({...country,inset});
await flush();
assert.equal(pending.length,1);
assert.match(pending[0].url,/ist\/terrain\/img\/0\/0_0\.webp/);
await deliver(pending.splice(0),'istanbul');
const boxes=[];
tiles.draw({drawImage:(c,...box)=>boxes.push([c.id,...box])},0,0,8000,8000,project,project,.01,100,4,mask);
assert.deepEqual(boxes[0],['istanbul',project(ist.x0),project(ist.z0),1310.72,1310.72]);
console.log('PASS warm Istanbul sheet in country coordinates');

// The country's 2,097 km root would otherwise move the 15 m/px overlay
// threshold all the way out to 240 m/px over the original Istanbul sheet.
for(let L=4;L<=12;++L){
  const size=tr.size/(1<<L),i=Math.floor(-tr.x0/size),j=Math.floor(-tr.z0/size);
  country.terrain.nodes.set(key(L,i,j),{L,i,j,size,img:true,x0:tr.x0+size*i,z0:tr.z0+size*j});
}
await flush();
const count=pending.length;
tiles.draw(ctx,0,0,1000,1000,project,project,.03,33);
await flush();
assert.equal(pending.length,count,'no country photo overlay at the original city zoom');
tiles.draw(ctx,0,0,1000,1000,project,project,.1,10);
await flush();
assert.ok(pending.length>count,'load the original photo detail when zoomed in');
console.log('PASS Istanbul uses city-scale aerial detail thresholds inside the country terrain');
