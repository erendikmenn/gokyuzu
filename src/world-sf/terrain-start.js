// Read only the compressed picture and the small height record of a tile
// whose parent is still loading. The normal traversal still owns every
// state change, image decode, surface query and GPU upload. Both waiting
// and completed pairs count against the startup cache limit.
export function startupTiles(limit, read) {
  const slots = new Map();
  let active = 0;
  function stage(node) {
    if (slots.size >= limit || slots.has(node)) return;
    const slot = { pending: true };
    slots.set(node, slot);
    active++;
    // A failed read goes through the same tileFailed path when requested.
    // Do not surface errors from an unvisited branch after a cancelled start.
    slot.job = read(node).then(value => ({ value }), error => ({ error })).finally(() => {
      if (slots.get(node) !== slot) return;
      slot.pending = false;
      active--;
    });
  }
  function take(node) {
    const slot = slots.get(node);
    if (!slot) return;
    slots.delete(node);
    if (slot.pending) active--;  // transferred to the ordinary terrain queue
    return slot.job.then(result => {
      if ('error' in result) throw result.error;
      return result.value;
    });
  }
  return {
    stage, take, pending: node => !!slots.get(node)?.pending,
    get active() { return active; },
    get full() { return slots.size >= limit; },
    clear() { slots.clear(); active = 0; },
  };
}
