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
 *  piece leaves to its promises counts too: they get their turns before the clock is read (a mesh of three's GLTFLoader needs three of
 *  them until Draco's workers have it). Not by a message to itself: in a full frame that comes with the next one, and a frame did one piece. */
export function paced(pause, ms = 3) {
  const todo = []; let going = false;
  const go = async () => {
    going = true;
    try {
      while (todo.length) {
        await pause();
        const until = performance.now() + ms;
        do {
          const [work, ok, no] = todo.shift(); try { ok(work()); } catch (e) { no(e); }
          for (let k = 0; k < 12; k++) await null;
        } while (todo.length && performance.now() < until);
      }
    } catch (e) { for (const [, , no] of todo.splice(0)) no(e); } finally { going = false; }   // (a pause may end it)
  };
  return (work) => new Promise((ok, no) => { todo.push([work, ok, no]); if (!going) go(); });
}
