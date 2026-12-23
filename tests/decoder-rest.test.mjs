// The decoders' workers end after a quiet while and come back for the next file (src/core/decoder-rest.js), with three's
// own loaders and a Worker that only counts.
import assert from 'node:assert/strict';
import { WorkerPool } from 'three/addons/utils/WorkerPool.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { restDecoders } from '../src/core/decoder-rest.js';

let alive = 0, made = 0;
class Fake { constructor() { alive++; made++; this.on = []; } addEventListener(_, f) { this.on.push(f); } postMessage(m) { this.last = m; } answer(d) { for (const f of this.on) f({ data: d }); this.onmessage?.({ data: d }); } terminate() { alive--; } }
globalThis.Worker = Fake;
let t = 0, tick = null, stopped = 0;
const pool = new WorkerPool(4), draco = new DRACOLoader();
pool.setWorkerCreator(() => new Fake());
draco._initDecoder = async () => {}; draco.workerSourceURL = 'blob:x'; draco.setWorkerLimit(2);
const rest = restDecoders({ ktx2: { workerPool: pool }, draco }, { now: () => t, every: (f) => { tick = f; return 7; }, clear: (id) => { stopped = id; } });

// a load: three pictures, one model
const got = [1, 2, 3].map((n) => pool.postMessage({ n })), w = await draco._getWorker(1, 100);
assert.equal(alive, 4);
t = 60000; tick(); assert.equal(alive, 4, 'busy workers stay, however long they take');
for (const x of pool.workers) x.answer('ok');
await Promise.all(got);
tick(); assert.equal(alive, 1, 'the texture workers go; the model is not done');
draco._releaseTask(w, 1); tick(); assert.equal(alive, 0); assert.equal(rest.stats.ended, 4);
tick(); assert.equal(rest.stats.ended, 4);

// the next file
const again = pool.postMessage({ n: 4 }); assert.equal(alive, 1); assert.equal(made, 5);
pool.workers[0].answer('back'); assert.equal((await again).data, 'back');
t += 14000; tick(); assert.equal(alive, 1, 'not before the quiet time is over'); t += 1500; tick(); assert.equal(alive, 0);
const w2 = await draco._getWorker(2, 5); assert.equal(alive, 1); draco._releaseTask(w2, 2);
t += 20000; tick(); assert.equal(alive, 0);

// in flight: one worker of each; the others end as soon as they are done, the queue is still worked off, and a load gets them back
const pics = [5, 6, 7, 8].map((n) => pool.postMessage({ n })), a = await draco._getWorker(3, 10), b = await draco._getWorker(4, 10);
assert.equal(alive, 6); assert.notEqual(a, b);
rest.flying(); tick(); assert.equal(alive, 6, 'busy');
const queued = pool.postMessage({ n: 9 }); for (const x of pool.workers) x.answer('ok'); await Promise.all(pics);
pool.workers.find((x) => x.last.n === 9).answer('nine'); assert.equal((await queued).data, 'nine');
draco._releaseTask(b, 4); tick(); assert.equal(alive, 2, 'one texture worker, and the model worker that is still at it');
assert.equal(draco.workerPool[0], a); draco._releaseTask(a, 3);
const one = pool.postMessage({ n: 10 }), two = pool.postMessage({ n: 11 }); assert.equal(alive, 2); assert.equal(pool.queue.length, 1);
pool.workers[0].answer('10'); assert.equal((await one).data, '10'); pool.workers[0].answer('11'); assert.equal((await two).data, '11');
t += 5000; tick(); assert.equal(alive, 2, 'still wanted'); t += 16000; tick(); assert.equal(alive, 0, 'a quiet flight: none');
rest.flying(false); const load = [1, 2, 3].map((n) => pool.postMessage({ n })); assert.equal(alive, 3); for (const x of pool.workers) x.answer('ok'); await Promise.all(load);

rest.stop(); assert.equal(stopped, 7);
console.log('PASS decoder rest: busy workers stay, quiet ones end and come back');
