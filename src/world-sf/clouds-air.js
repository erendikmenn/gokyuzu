// How much of the clouds' air a flight gets (`share` of setWeather({ clouds }), src/flight/weather.js: a change takes three seconds). All of it where the
// clouds are drawn, none when the preset hides them, and a seventh beside a tanker: a boom holds in a light chop, not in the core of a storm (tests/weather-refuel.test.mjs), and nobody
// should die in one because the refuelling led him through it. Real crews would fly around the storm; this tanker keeps to its track.
const NEAR = 1200, GONE = 1600;        // m from the tanker: the air calms down, and comes back
const BESIDE = 0.15;

const FLIES = new Set(['track', 'leaving', 'return']);   // (tanker-flight.js; one that lands or is parked at its base calms nothing, nor dries the runway beside it)

/** @param {boolean} shown are the clouds drawn; @param {{ near: number, flight: { phase: string } }[]} tankers src/refuel/runtime.js `fleet`; @param {number} was the share now */
export function airShare(shown, tankers, was) {
  if (!shown) return 0;
  const reach = was === BESIDE ? GONE : NEAR;
  for (const u of tankers) if (u.near < reach && FLIES.has(u.flight.phase)) return BESIDE;
  return 1;
}
