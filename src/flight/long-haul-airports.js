// Bound a pair of lookups together. A silent server on the first record
// must leave time for the previous flight position to open.
export function resumeWindow(hasBackup) {
  const end = performance.now() + 8000;
  return { first: hasBackup ? end - 2000 : end, end };
}

// Abandon a slow selection before returning. Even if the catalogue later
// completes, the aborted choice may no longer install a World grid.
export async function lookupUntil(until, lookup) {
  const remaining = until - performance.now();
  if (remaining <= 0) return null;
  const controller = new AbortController();
  let timer;
  const late = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(null); }, remaining);
  });
  try {
    return await Promise.race([lookup(controller.signal), late]);
  } catch {
    return null;  // an unreadable directory leaves both records intact
  } finally { clearTimeout(timer); }
}

// Select the actual airport pair before resolving a spawn, loading a
// cockpit or warming the terrain. The store only offers same-flight backups.
export async function selectCruiseFields(map, store) {
  const { latest, backup } = store, { first, end } = resumeWindow(backup);
  async function select(save, until) {
    if (!save?.worldFields || !store.current()) return false;
    const [from, to] = save.worldFields;
    const choice = await lookupUntil(until, signal => map.selectAirport(from, to, signal));
    return store.current() && choice?.spawns.some(s => s.id === save.spawn);
  }
  if (await select(latest, first)) return latest;
  if (await select(backup, end)) {
    store.rolledBack();
    return backup;
  }
  return null;
}
