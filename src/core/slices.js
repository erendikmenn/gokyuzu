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

/** The next frame, or a quarter of a second in a hidden tab, which has none. (Without a page: the next turn.) */
export const nextFrame = () => new Promise((r) => { if (globalThis.requestAnimationFrame) { requestAnimationFrame(() => r()); setTimeout(r, 250); } else setTimeout(r, 0); });
