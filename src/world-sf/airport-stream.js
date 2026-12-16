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
// A visited airport keeps its shared assets and colliders for the return journey.
export function createAirportStream(fields, radius, { canBuild, load, retryDelay }) {
  const waiting = new Set(fields.map(field => ({ field, failures: 0, next: 0 })));
  let busy = false;
  return async function stream(x, z, now = performance.now()) {
    if (busy || waiting.size === 0) return;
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
        if (retry) r.next = now + retryDelay(++r.failures);
        else waiting.delete(r);
      }
    } finally {
      busy = false;
    }
  };
}
