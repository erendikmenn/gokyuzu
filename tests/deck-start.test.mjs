import { strict as assert } from 'node:assert';
import { preparePanels, prepareAtlases } from '../src/app/flight-deck.js';

const panels = { left: 'pfd', right: 'pfd', map: 'nd', standby: 'isis' };
const ready = { draws: 1 };
let frame = 0;
const steps = [];
const create = type => type === 'isis' ? ready : {
  texture: type, draws: 0,
  update(dt, flight, world, urgent) {
    assert.equal(flight, pilot);
    assert.equal(world, scene);
    assert.deepEqual([dt, urgent], [0, true]);
    steps.push([frame, type, 'paint']);
  }
};
const pilot = {}, scene = {};
const upload = texture => steps.push([frame, texture, 'upload']);
const advance = async () => { ++frame; };
let time = 0;
const slow = () => time += 4;
await preparePanels(panels, create, pilot, scene, advance, upload, () => true, { now: slow });
assert.deepEqual(steps, [[1,'pfd','paint'], [2,'pfd','upload'], [3,'nd','paint'], [4,'nd','upload']]);
steps.length = 0;
frame = 0;
await preparePanels(panels, create, pilot, scene, advance, upload, () => frame < 2, { now: slow });
assert.deepEqual(steps, [[1,'pfd','paint']], 'no deferred upload after aircraft/view change');
steps.length = 0;
frame = 0;
await preparePanels(panels, create, pilot, scene, advance, upload, () => true, { now: () => time++ });
assert.deepEqual(steps, [[1,'pfd','paint'],[1,'pfd','upload'],[2,'nd','paint'],[2,'nd','upload']]);
steps.length = 0;
frame = 0;
await preparePanels(panels, create, pilot, scene, advance, upload, () => false, { now: () => time++ });
assert.deepEqual(steps, [], 'no canvas allocation after cancellation');
// Cold paint takes a full slot, but a cheap upload can leave enough of
// the following refresh to begin work on a different panel.
const cold = type => ({
  texture:type, draws:0,
  update() { steps.push([frame,type,'paint']); time+=6; }
});
frame = 0;
await preparePanels(panels, cold, pilot, scene, advance, upload, () => true, { now: () => time });
assert.deepEqual(steps, [
  [1,'pfd','paint'],[2,'pfd','upload'],[2,'nd','paint'],
  [3,'nd','upload'],[3,'isis','paint'],[4,'isis','upload'],
]);
steps.length = 0;
frame = 0;
await preparePanels(panels,cold,pilot,scene,advance,upload,()=>frame<3, { now: ()=>time });
assert.deepEqual(steps,[[1,'pfd','paint'],[2,'pfd','upload'],[2,'nd','paint']]);
steps.length = 0;
frame = 0;
// A pair of small pages can share an integrated-GPU slot without
// waiting through two 60+ ms refreshes. The two large pages cannot.
const runPaired = async (cost, active = () => true) => {
  steps.length = frame = time = 0;
  const panel = type => ({
    texture: type, draws: 0,
    update() { steps.push([frame, type, 'paint']); time += cost[type] || 0; }
  });
  await preparePanels(panels, panel, pilot, scene, advance, upload, active, { paired: true, now: () => time });
};
await runPaired({});
assert.deepEqual(steps, [
  [0,'pfd','paint'],[0,'pfd','upload'],[0,'nd','paint'],[0,'nd','upload'],
  [1,'isis','paint'],[1,'isis','upload'],
], 'start immediately, including on a coarse timer, with at most two uploads per slot');
await runPaired({pfd: 8, nd: 13});
assert.deepEqual(steps, [
  [0,'pfd','paint'],[0,'pfd','upload'],[1,'nd','paint'],
  [2,'nd','upload'],[2,'isis','paint'],[2,'isis','upload'],
], 'yield after a large page and defer a slow upload');
await runPaired({pfd: 3, nd: 10}, () => frame === 0);
assert.deepEqual(steps, [[0,'pfd','paint'],[0,'pfd','upload'],[0,'nd','paint']],
  'charge both paints to the same budget and cancel before the deferred upload');
await runPaired({}, () => false);
assert.deepEqual(steps, [], 'no work on an inactive camera');
steps.length = 0;
frame = 0;
const textures=['a','b','c','d','e'];
await prepareAtlases(textures, advance, upload, ()=>true, ()=>time);
assert.deepEqual(steps.map(x=>x[0]),[0,0,0,1,1],'limit quick submissions per refresh');
steps.length = 0;
frame = 0;
await prepareAtlases(textures, advance, texture=>{upload(texture);time+=4;}, ()=>frame<3, ()=>time);
assert.deepEqual(steps.map(x=>x[0]),[0,1,2],'separate expensive transfers and stop on cancel');
console.log('PASS cold panels share one core per type and stagger uploads while visible');
