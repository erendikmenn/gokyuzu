// A thunderstorm for the scenarios: the nearest one of a seed, and starts on a straight line into its rising air (or into its microburst).
import { createWeatherField } from '../../../src/flight/weather-field.js';

export function stormAhead(seed, keepClear = []) {
  const clouds = { kind: 'firtina', seed, keepClear }, f = createWeatherField(clouds), far = (c) => c.x * c.x + c.z * c.z;
  const c = f.field.cells(-120000, -120000, 120000, 120000).filter((k) => k.kind === 'storm').sort((a, b) => far(a) - far(b))[0]; f.airAt(c.x, 3000, c.z, 0, {});
  /** `before` metres ahead of the middle of the rising air (low: of the microburst), flying north-east to it. */
  const start = (before, low) => { const h = 0.8, x = low ? c.air.burstX : c.air.upX, z = low ? c.air.burstZ : c.air.upZ; return { x: x - Math.sin(h) * before, z: z + Math.cos(h) * before, heading: h }; };
  return { clouds, cloud: c, air: c.air, start, field: f };
}
