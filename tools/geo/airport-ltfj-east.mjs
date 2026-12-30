// The A10/A11 supplement enters the native refiner as a small airport.
// Fit only its new triangles. Never touch the shared Istanbul assets.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { refineAirport, terrainSurface } from './airport_refine.mjs';

const dir = new URL('../../assets/ist/', import.meta.url);
const surface = terrainSurface(fileURLToPath(new URL('terrain', dir)));
const { origin: [ox, oz] } = JSON.parse(readFileSync(new URL('airports/ltfj.json', dir)));
const patch = JSON.parse(readFileSync(0, 'utf8'));
const keys = { shoulder: 'surf.shoulder', taxiway: 'surf.taxiway', marks: 'marks' };
const arrays = {};
for (const [name, key] of Object.entries(keys)) {
  arrays[key + '.p'] = Float32Array.from(patch[name].p, x => x / 100);
  arrays[key + '.i'] = Uint32Array.from(patch[name].i);
}
arrays['marks.c'] = Uint8Array.from(patch.marks.c);
arrays['marks.e16'] = new Uint16Array(patch.marks.c.length * 4);
const fitted = refineAirport(arrays, (x, z) => surface(x + ox, z + oz));
for (const [name, key] of Object.entries(keys)) {
  // Retain centimetres in the original vertices. New midpoints need
  // fractions of a centimetre to keep narrow shoulder slivers face up.
  patch[name].p = Array.from(fitted[key + '.p'], (x, i) => patch[name].p[i] ?? Math.round(x * 10000) / 100);
  patch[name].i = Array.from(fitted[key + '.i']);
}
patch.marks.c = Array.from(fitted['marks.c']);
process.stdout.write(JSON.stringify(patch));
