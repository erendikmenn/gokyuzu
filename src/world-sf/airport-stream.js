// Give a distant airport part of a frame at a time. The elapsed budget is
// shared across small surfaces, pavement, paint and fixtures for that field.
export function airportCheckpoint(frame, now = () => performance.now()) {
  const budget = 3;
  let start = now();
  return async () => {
    if (now() - start < budget) return;
    await frame();
    start = now();
  };
}

// Airports hundreds of kilometres away do not belong in the initial download.
// A country has more fields than a phone can hold: with unload, one left well behind (keep, further out than radius so
// that circling at the edge does not load it again and again) gives its memory back and waits for the next visit.
export function createAirportStream(fields, radius, { canBuild, load, retryDelay, unload, keep = radius * 1.5 }) {
  const waiting = new Set(fields.map(field => ({ field, failures: 0, next: 0 }))), here = new Set();
  let busy = false;
  return async function stream(x, z, now = performance.now()) {
    if (busy) return;
    if (unload) for (const r of here) {
      if (Math.hypot(x - r.field.x, z - r.field.z) <= keep) continue;
      here.delete(r);
      waiting.add(r);
      unload(r.field);
      return;   // one field a call
    }
    if (waiting.size === 0) return;
    const batch = [];
    for (const r of waiting) {
      r.distance = Math.hypot(x - r.field.x, z - r.field.z);
      if (r.distance <= radius && r.next <= now) batch.push(r);
    }
    if (!batch.length) return;
    busy = true;
    try {
      for (const r of batch.sort((a, b) => a.distance - b.distance)) {
        if (!canBuild(r.field)) continue;
        const retry = await load(r.field);
        here.add(r);   // (also the one with a part missing: left behind it gives back what it has)
        if (retry) { r.next = now + retryDelay(++r.failures); continue; }
        r.failures = 0;
        waiting.delete(r);
      }
    } finally {
      busy = false;
    }
  };
}
