// Long work as a generator, for the frames of a flight: every `yield` is a place where it may stop. No three.js, no DOM.

/** All of it at once. → what the generator returns */
export function drain(steps) {
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** A few ms of it, then `pause()` (the next frame), and on. → what the generator returns */
export async function inSlices(steps, pause, ms = 5) {
  for (let until = performance.now() + ms; ;) {
    const r = steps.next();
    if (r.done) return r.value;
    if (performance.now() >= until) { await pause(); until = performance.now() + ms; }
  }
}
