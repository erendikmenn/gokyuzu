// A quality picked in flight (src/app/live-quality.js): the shadows and the water wait for their programs, everything else does not, and
// nothing that happens meanwhile brings them early or loses the lighter scene of a slow card.
//   node tests/live-quality.test.mjs
import assert from 'node:assert/strict';
import { createLiveQuality } from '../src/app/live-quality.js';
import { QUALITY, lighterScene } from '../src/core/quality.js';

const { low, medium, high } = QUALITY;
assert.ok(low.shadows !== medium.shadows && low.water !== high.water && medium.shadowMapSize !== high.shadowMapSize, 'the presets this test is about');
const turnRound = () => new Promise((r) => setImmediate(r));

function game(quality, { links = true, night = false } = {}) {
  const told = [], held = [], log = { rigs: 0, sweeps: 0, anew: 0, linked: [], counted: [] }, sun = { castShadow: quality.shadows && !night }, material = { needsUpdate: false, defines: { SF_WATER: 9 } };
  const renderer = { shadowMap: { enabled: quality.shadows }, compile(o, c, s) { assert.equal(s, scene); log.counted.push([renderer.shadowMap.enabled, told.at(-1).q.shadows]); } }, scene = { traverse: (fn) => fn({ material }) };
  const state = { lighter: false, world: { environment: { sun, shadowsOn: !night }, setQuality: (q, casts) => told.push({ q, casts }), sweep: async () => { log.sweeps++; } } };
  const linkAhead = async (o) => {
    const before = [renderer.shadowMap.enabled, sun.castShadow, material.defines.SF_WATER];
    o.on([{ material }]); log.linked.push([renderer.shadowMap.enabled, sun.castShadow, material.defines.SF_WATER]); o.off();
    assert.deepEqual([renderer.shadowMap.enabled, sun.castShadow, material.defines.SF_WATER], before, 'nothing of the change is left behind while the programs are linked');
    await new Promise((r) => held.push(r));
    if (o.still()) await o.use();
    return { programs: 1 };
  };
  const live = createLiveQuality({ renderer, scene, camera: null, state, quality, links, rigs: () => { log.rigs++; assert.ok(renderer.shadowMap.enabled, 'the shadow-only parts are made while shadows are on'); }, shadowsChanged: () => { log.anew++; }, linkAhead });
  return { live, state, renderer, material, told, log, held, last: () => told.at(-1), free: async () => { while (held.length) { held.shift()(); await turnRound(); } },
    linking: async () => { for (let k = 0; k < 200 && !held.length; k++) await turnRound(); assert.ok(held.length, 'linking has begun'); } };
}
const looks = (w, q, own) => { for (const k of ['shadows', 'water', 'shadowMapSize', 'shadowCascades']) assert.equal(w.q[k], own[k], k); assert.equal(w.q.terrainError, q.terrainError); assert.equal(w.q.treeDensity, q.treeDensity); };

{ // one step down
  const g = game(medium), done = g.live.set(low);
  looks(g.last(), low, medium); assert.equal(g.last().casts, true);
  await g.linking();
  assert.ok(g.renderer.shadowMap.enabled && !g.material.needsUpdate && g.told.length === 1, 'the picture goes on with the present programs');
  assert.equal(g.log.linked[0][0], false); assert.equal(g.log.linked[0][1], false); assert.notEqual(g.log.linked[0][2], 9, 'linked for the shadows and the water of the new quality');
  await g.free(); await done;
  assert.equal(g.last().q, low); assert.ok(!g.renderer.shadowMap.enabled && g.material.needsUpdate && g.log.anew === 1 && !g.last().casts);
  assert.equal(g.log.sweeps, 2, 'a sweep that was under way knows nothing of the new programs: a second one');
  console.log('PASS a step down: the shadows and the water follow when their programs are there');
}
{ // the card is too slow meanwhile: main.js onStuck
  const g = game(medium), done = g.live.set(low), l = lighterScene(low);
  await g.linking();
  g.state.lighter = true; g.live.show(low);
  looks(g.last(), l, medium); assert.ok(l.terrainError !== low.terrainError);
  await g.free(); await done;
  looks(g.last(), l, low); assert.ok(g.state.lighter);
  const d = g.live.set(medium); looks(g.last(), medium, low); assert.ok(!g.state.lighter, 'another quality starts whole again'); await g.linking(); await g.free(); await d; assert.equal(g.last().q, medium);
  g.state.lighter = true; g.live.show(medium); looks(g.last(), lighterScene(medium), medium);
  console.log('PASS a lighter scene asked for meanwhile: no program early, and it stays afterwards');
}
{ // shadows on
  const g = game(low), done = g.live.set(medium);
  assert.ok(g.last().q.shadows === false && g.last().casts === true, 'what will cast is marked before its programs are linked, the sun is not');
  await g.linking(); assert.ok(g.log.rigs === 1 && !g.renderer.shadowMap.enabled);
  await g.free(); await done;
  assert.ok(g.renderer.shadowMap.enabled && g.last().q === medium && g.last().casts && g.log.rigs === 2);
  assert.deepEqual(g.log.counted, [[true, true]], 'the lights are counted once more when the sun casts, before the shadow map is drawn');
  const n = game(low, { night: true }); n.live.set(medium); await n.linking(); assert.equal(n.log.linked[0][1], false, 'at night the sun does not cast');
  console.log('PASS shadows switched on');
}
{ // another one before the first is there; and back again
  const g = game(high), a = g.live.set(low); await g.linking();
  const b = g.live.set(medium); looks(g.last(), medium, high);   // (the map of the shadows keeps its size: nothing was drawn with the quality in between)
  for (let k = 0; k < 20; k++) await turnRound();
  await g.free(); await a; for (let k = 0; k < 200 && !g.held.length; k++) await turnRound(); await g.free(); await b;
  assert.equal(g.last().q, medium); assert.ok(!g.told.some((w) => w.q === low), 'the quality in between is never drawn'); assert.ok(g.renderer.shadowMap.enabled);
  const h = game(medium), c = h.live.set(low); await h.linking(); await h.live.set(medium); assert.equal(h.last().q, medium); const n = h.told.length;
  await h.free(); await c; assert.ok(h.told.length === n && h.renderer.shadowMap.enabled, 'the first change does not come after all');
  console.log('PASS a second change while the first is on its way');
}
{ // a shadow map of another size, nothing to link: drawn anew also in a picture that stands still
  const g = game(medium), sharp = { ...medium, shadowMapSize: 4096 }; g.live.set(sharp); assert.ok(g.last().q === sharp && g.log.anew === 1 && g.log.linked.length === 0 && g.log.counted.length === 0);
  const h = game(medium), d = h.live.set(high); await h.linking(); assert.equal(h.log.anew, 0); await h.free(); await d; assert.equal(h.log.anew, 1);
  console.log('PASS the shadow map is drawn anew whenever its size changes');
}
{ // ?qlink=0, and a failed import or link
  const g = game(medium, { links: false }); g.live.set(low); assert.ok(g.last().q === low && !g.renderer.shadowMap.enabled && g.log.linked.length === 0 && !g.last().casts);
  const h = game(medium), warn = console.warn; console.warn = () => {}; h.state.world.sweep = async () => { throw new Error('lost'); };
  const d = h.live.set(low); await h.linking(); await h.free(); await d; console.warn = warn; assert.equal(h.last().q, low, 'the quality comes whatever happens to the programs');
  console.log('PASS at once with ?qlink=0; and whatever happens to the programs');
}
