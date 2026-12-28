import { BAGS, BAG_INTERVAL as interval, transferSeconds } from './gate-load.js';

// Coordinates on the two dollies, in metres. The forks fit between the
// runners on each shelf and also between consecutive rollers in the lane.
export const PITCH = .444, LANE = -.375, RACK = .354, DECK = .834;
export const shelves = [.731, 1.097, 1.36, 1.623, 1.886];
const runSpeed = 2.4;
const spacing = 3.85; // nominal hitch centres in serviceRoads
export const column = i => (2.5 - i) * PITCH;

// Fill from the far ends towards the junction, bottom up. Alternate the
// short and long branches between tiers so the last fork can stow before
// another case passes it. Reload in precisely the reverse order.
export const slots = Array.from({ length: BAGS }, (_, id) => {
  const tier = Math.floor(id / 12), index = id % 12;
  const rear = index >= 3 && index < 9;
  const bay = rear ? 8 - index : index < 3 ? index : 14 - index;
  const d = column(bay), shelf = shelves[tier];
  const run = Math.abs(d - (rear ? spacing : 0)) - PITCH / 2;
  const arrive = run / runSpeed;
  const high = Math.max(shelf, DECK) + .012;
  const rise = .06 + (high - DECK) * .58;
  const slide = rise + .56, seat = slide + .13, free = seat + .06;
  const withdraw = free + .4, stow = withdraw + .08 + (shelf - shelves[0]) * .41;
  return { id, rear, d, shelf, high, arrive, rise, slide, seat, free, withdraw, stow };
});

// One reversible clock. Zero is a case concealed behind the hold guard.
// Distances either side of the sill exceed the longest wheel/handle reach.
// A case belongs to its source until the *whole* case clears the lip.
export const clearance = .34;
function track(depth, shift, turn, incline) {
  const speed = 1.43;
  const sill = turn + depth / speed;
  const inside = sill - clearance / speed, outside = sill + clearance / speed;
  const foot = outside + (incline - clearance) / speed;
  return { depth, shift, turn, inside, outside, foot, junction: foot + .68 };
}
const tracks = {
  a350: track(.379, .912, .52, 5.36),
  a320neo: track(.60, .65, .36, 4.38),
  b737: track(.60, .38, .255, 4.25),
};

export function baggageRun(aircraft, count, first = 0) {
  const line = tracks[aircraft] ?? tracks.a320neo;
  const last = slots[count - 1];
  const duration = transferSeconds(count - first);
  const start = interval * first;
  const end = duration ? interval * last.id + line.junction + last.arrive + last.stow : start;
  const rate = duration ? (end - start) / duration : 0;
  return {
    line, first, duration, rate, clock: start, rewind: 0, cut: first,
    seek(loading, progress) {
      this.clock = start + (loading ? 1 - progress : progress) * (end - start);
      const crossed = (this.clock - (loading ? line.inside : line.outside)) / interval;
      const off = loading ? Math.ceil(crossed) : Math.floor(crossed) + 1;
      return count - Math.min(count, Math.max(first, off));
    },
    // On cancellation, complete only the journeys on the apron side of
    // the cut. Return everything else to its original side of the hatch.
    // The two flows move apart. Neither can cross the cut again.
    clear(aboard) {
      this.cut = count - aboard;
      let remaining = 0;
      for (let i = first; i < count; i++) {
        const age = this.clock - interval * i;
        const slot = slots[i];
        const left = i < this.cut ? line.junction + slot.arrive + slot.stow - age : age;
        remaining = Math.max(remaining, left);
      }
      return remaining;
    },
    age(id) {
      if (id < first) return Infinity; // parked on a previous visit
      const delta = id < this.cut ? this.rewind : -this.rewind;
      return this.clock - interval * id + delta;
    },
  };
}
