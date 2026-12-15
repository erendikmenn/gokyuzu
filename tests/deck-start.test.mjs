import { strict as assert } from 'node:assert';
import { preparePanels } from '../src/app/flight-deck.js';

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
await preparePanels(panels, create, pilot, scene, advance, upload, () => true, slow);
assert.deepEqual(steps, [[1,'pfd','paint'], [2,'pfd','upload'], [3,'nd','paint'], [4,'nd','upload']]);
steps.length = 0;
frame = 0;
await preparePanels(panels, create, pilot, scene, advance, upload, () => frame < 2, slow);
assert.deepEqual(steps, [[1,'pfd','paint']], 'no deferred upload after aircraft/view change');
steps.length = 0;
frame = 0;
await preparePanels(panels, create, pilot, scene, advance, upload, () => true, () => time++);
assert.deepEqual(steps, [[1,'pfd','paint'],[1,'pfd','upload'],[2,'nd','paint'],[2,'nd','upload']]);
steps.length = 0;
frame = 0;
await preparePanels(panels, create, pilot, scene, advance, upload, () => false, () => time++);
assert.deepEqual(steps, [], 'no canvas allocation after cancellation');
console.log('PASS cold panels share one core per type and stagger uploads while visible');
