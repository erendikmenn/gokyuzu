import { loadCode } from '../core/load-code.js';
// The terrain pass and the World airport selector each get a fresh window.
// A silent first record must leave time for the previous position to open.
export function resumeWindow(hasBackup) {
  const end = performance.now() + 8000;
  return { first: hasBackup ? end - 2000 : end, end };
}

// Release the other half of a failed pair too. The race also covers a
// reader which cannot cancel (e.g. an already running module import).
export async function lookupUntil(until, lookup, { signal, onError } = {}) {
  const remaining = until - performance.now();
  if (remaining <= 0 || signal?.aborted) return null;
  const controller = new AbortController();
  let cancel;
  const late = new Promise(resolve => {
    cancel = () => { controller.abort(); resolve(null); };
  });
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    onError?.(new DOMException('Airport lookup timed out', 'TimeoutError'));
    cancel();
  }, Math.ceil(remaining));
  try {
    return await Promise.race([lookup(controller.signal), late]);
  } catch (error) {
    cancel();
    onError?.(error);
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

// Callers with an already open World use the same selector as cold starts.
// Importing the shared window for other maps must not load the World code.
export async function selectCruiseFields(map, store) {
  const { selectSavedFields } = await loadCode(() => import('../maps/world/game-map.js'));
  return selectSavedFields(map, store);
}
