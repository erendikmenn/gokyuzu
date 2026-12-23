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

/** Many small pieces of work that all want to start at once, a few ms of them a frame: `run(work)` → a promise of what `work()` returns. What a
 *  piece leaves to its promises counts too: the clock is read in a task of its own after it. */
export function paced(pause, ms = 3) {
  const todo = []; let going = false;
  const go = async () => {
    const { port1, port2 } = new MessageChannel(), settled = () => new Promise((r) => { port1.onmessage = () => r(); port2.postMessage(0); });
    going = true;
    try {
      while (todo.length) {
        await pause();
        const until = performance.now() + ms;
        do { const [work, ok, no] = todo.shift(); try { ok(work()); } catch (e) { no(e); } await settled(); } while (todo.length && performance.now() < until);
      }
    } catch (e) { for (const [, , no] of todo.splice(0)) no(e); } finally { going = false; port1.close(); }   // (a pause may end it)
  };
  return (work) => new Promise((ok, no) => { todo.push([work, ok, no]); if (!going) go(); });
}
