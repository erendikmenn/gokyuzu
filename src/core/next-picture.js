// The pace of what goes to the card beside a flight (gpu-bc.js: strips of a picture and bands of its blocks; world-sf/warm-queue.js: programs and
// textures of what is about to show; world-sf/landmarks.js: the pictures of the common draws). A piece waited 16 ms on the clock for the one
// before it. Where a frame took longer, several pieces came in it and made it longer still: 7 strips of 2 MB in one frame of 198 ms on an
// integrated card. Now a new frame has to have begun as well.
const LATE = 250;   // ms: a covered window may draw nothing, and what waits there must not wait for ever
const byClock = typeof location !== 'undefined' && new URLSearchParams(location.search).get('pieces') === 'clock';   // ?pieces=clock: as before

/** Resolves `ms` from now, but not before the next frame begins (at the latest after LATE where none does). In a hidden tab: by the clock. */
export function nextPicture(ms = 16) {
  const clock = new Promise((r) => setTimeout(r, ms));
  if (byClock || typeof requestAnimationFrame !== 'function' || globalThis.document?.hidden) return clock;
  let late = 0;
  const frame = new Promise((r) => { late = setTimeout(r, Math.max(ms, LATE)); requestAnimationFrame(() => { clearTimeout(late); r(); }); });
  return Promise.all([clock, frame]);
}
