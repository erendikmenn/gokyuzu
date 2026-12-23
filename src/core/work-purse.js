// One purse for the work of what streams in: ground tiles, city tiles and trees are finished on the main thread, each in a budget of its own (3, 3 and 2 ms).
// When all three had something to do in one frame that frame was 8 ms longer, and more, since a budget ends with the piece of work that overruns it: the
// slowest tenth of the frames over San Francisco on a laptop took 21 ms instead of 11. After a long frame each budget grew with it, up to three times, and
// made the next one long as well.
// Now one kind of work has a frame, the one that has waited longest. It gets two thirds of its budget; if its queue does not empty (a fast jet, a
// slow processor) that grows over two seconds to four thirds. The frame time it is scaled by is the usual one, not the last (30 fps: twice as much a frame).

/** The usual time between two frames (s), about half a second of them; one long frame hardly moves it. */
export const usualPace = (pace, dt) => pace + (Math.min(dt, 0.05) - pace) * Math.min(1, dt * 2);

export function createPurse({ shared = true } = {}) {
  const kinds = new Map();
  const rate = () => Math.min(3, Math.max(1, (shared && flying ? pace : dt) * 60));
  let clock = 0, frame = 0, dt = 1 / 60, pace = 1 / 60, flying = false, given = null;
  return {
    /** Frames of 1/60 s in a usual one (1 to 3). */
    get rate() { return rate(); },
    /** A new frame. flying: after the first playable frame (before it every kind has its whole budget: the loading screen waits for them). */
    frame(seconds, on = true) { dt = seconds; clock += seconds; frame++; flying = on; given = null; pace = usualPace(pace, seconds); },
    /** What may `name` spend now (ms)? own: its budget in a frame of 1/60 s; pending: has it anything to do? Asked once a frame by each. */
    ask(name, own, pending) {
      if (!shared || !flying) return own * rate();
      let k = kinds.get(name);
      if (!k) kinds.set(name, k = { since: -1, served: 0 });
      if (!pending) { k.since = -1; return 0; }
      if (k.since < 0) k.since = clock;
      if (given !== null) return 0;
      for (const o of kinds.values()) if (o !== k && o.since >= 0 && o.served < k.served) return 0;   // (another has waited longer)
      given = name; k.served = frame;
      const behind = Math.min(1, Math.max(0, (clock - k.since - 1) / 2));
      return own * (2 / 3) * (1 + behind) * rate();
    },
  };
}
