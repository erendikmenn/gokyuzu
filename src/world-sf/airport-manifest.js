import { isNetworkError } from '../core/assets.js';

// ICAO selection, terminals and every parked type all read the same index.
// A World mount owns its loader. A new context can reload even if an old
// mount still has a request in flight. Required/optional errors stay local
// to each consumer; a missing file must never become a successful {} entry.
const libraries = new WeakMap();
export function airportManifest(loader, base) {
  let files = libraries.get(loader);
  if (!files) libraries.set(loader, files = new Map());
  if (!files.has(base)) {
    const pending = Promise.resolve().then(() => loader.loadJSON(base + 'manifest.json'));
    files.set(base, pending);
    pending.catch(() => { if (files.get(base) === pending) files.delete(base); });
  }
  return files.get(base);
}

export function optionalAirportManifest(loader, base) {
  return airportManifest(loader, base).catch((e) => {
    if (isNetworkError(e) || e?.name === 'AbortError') throw e;
    return {};
  });
}
