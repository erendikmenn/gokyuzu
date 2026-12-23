// How fast this device's main thread is, as one of five coarse classes (telemetry `pl` cpu, CONTRACTS-SF.md §11): every
// iPhone calls itself "Apple GPU" and most Androids hide their chip, so an old phone and a new one looked the same.
// A fixed mix of work (integers, floats, a small array) is repeated for a fixed time and the pieces are counted, so that a
// slow device does fewer of them instead of taking longer. Once per page, behind the loading screen, 3 to 5 ms in all.
const WARM_MS = 1, MEASURE_MS = 2;
/** Pieces per ms at the class limits: 10, 20, 40 and 70 % of an Apple M4 (about 1050 in Chrome, 1080 in WebKit). */
export const SPEED_EDGES = [100, 200, 400, 700];

const N = 256, cells = new Float32Array(N);
function piece(seed) {
  let h = seed | 0, sum = 0;
  for (let i = 0; i < N; i++) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + i | 0;
    const x = (h & 1023) * 0.001;
    cells[i] = cells[(i * 7 + 3) & (N - 1)] * 0.5 + Math.sqrt(x + 1);
    if (h & 1) sum += cells[i]; else sum -= x * 0.25;
  }
  return sum;
}
/** A few pieces some time before measureSpeed(), so that the browser has compiled them by then. */
export function warmSpeed(now = () => performance.now(), work = piece) {
  const start = now();
  let n = 0, sink = 0;
  do sink += work(n++); while (now() - start < WARM_MS && n < 1e5);
  return sink;
}
/** Pieces per ms (0 when the clock stands still). now: a clock in ms; also Safari's, whose steps are 1 ms. */
export function measureSpeed(now = () => performance.now(), work = piece) {
  const start = now();
  let sink = 0, n = 0, t = start;
  // from one change of the clock to a later one: a coarse clock then costs no accuracy
  while ((t = now()) === start && n < 1e5) sink += work(n++);
  const from = t;
  let pieces = 0, to = from;
  while (to - from < MEASURE_MS && pieces < 1e5) { sink += work(pieces++); to = now(); }
  if (to === from || !Number.isFinite(sink)) return 0;
  return pieces / (to - from);
}
/** 1 (slowest) … 5; undefined when it could not be measured. */
export function speedClass(perMs) {
  if (!(perMs > 0)) return undefined;
  let k = 0;
  while (k < SPEED_EDGES.length && perMs >= SPEED_EDGES[k]) k++;
  return k + 1;
}
