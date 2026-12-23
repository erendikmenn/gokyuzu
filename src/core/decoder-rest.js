// Phones and tablets: the workers that decode textures (KTX2: four) and models (Draco: two) are many for the load only. In flight
// one of each stays (a city tile or two every few seconds), and that one ends too once nothing has come for a while; the next file
// starts it again. Each worker is a JavaScript engine with a WASM heap of its own, counted against what iOS lets the page keep:
// 50–65 MB of about 640 on a tablet over Istanbul for the four that go (WebKit, footprint).
// three's loaders have no such thing: their dispose() also gives the workers' script away.

/** @returns {{ stop(): void, flying(on?: boolean): void, stats: { ended: number } }} loader: createAssetLoader's { ktx2, draco } */
export function restDecoders({ ktx2, draco }, { afterMs = 15000, everyMs = 5000, now = () => performance.now(), every = setInterval, clear = clearInterval } = {}) {
  const pool = ktx2.workerPool, stats = { ended: 0 }, many = { ktx2: pool.pool, draco: draco.workerLimit };
  let last = now(), few = false;
  const used = (o, name) => { const f = o[name]; o[name] = function () { last = now(); return f.apply(this, arguments); }; };
  used(pool, 'postMessage');
  used(draco, '_getWorker');
  // (a worker whose result is on its way still has the task's cost)
  const free = (w) => !Object.keys(w._taskCosts).length;
  const id = every(() => {
    const keep = now() - last < afterMs ? (few ? 1 : Infinity) : 0;
    // the texture pool fills from the front: the workers behind the first `keep` go when all of them are free
    const extra = pool.workers.slice(keep);
    if (extra.length && !(pool.workerStatus >> Math.min(keep, 31))) {
      for (const w of extra) if (w) { w.terminate(); stats.ended++; }
      pool.workers.length = keep;
      pool.workersResolve.length = Math.min(pool.workersResolve.length, keep);
    }
    for (let i = draco.workerPool.length - 1; i >= 0 && draco.workerPool.length > keep; i--) if (free(draco.workerPool[i])) { draco.workerPool.splice(i, 1)[0].terminate(); stats.ended++; }
  }, everyMs);
  return {
    stats, stop: () => clear(id),
    /** The flight has begun: one worker of each from here on (off: a load, as many as before). */
    flying(on = true) { few = on; pool.setWorkerLimit(on ? 1 : many.ktx2); draco.setWorkerLimit(on ? 1 : many.draco); },
  };
}
