// Ground height and water of a rectangle of a map as one raster for the Python tools: Float32 rows (+z), NaN = water.
//   node tools/geo/shore_raster.mjs <x0> <z0> <x1> <z1> <step> <out.bin> [--map sf]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { terrainSurface, waterMask } from './airport_refine.mjs';

const [x0, z0, x1, z1, step] = process.argv.slice(2, 7).map(Number), out = process.argv[7], i = process.argv.indexOf('--map');
const dir = path.join(fileURLToPath(new URL('../../', import.meta.url)), 'assets', i > 0 ? process.argv[i + 1] : 'sf', 'terrain');
const ground = terrainSurface(dir), wet = waterMask(dir), nx = Math.floor((x1 - x0) / step) + 1, nz = Math.floor((z1 - z0) / step) + 1, a = new Float32Array(nx * nz);
for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) { const x = x0 + c * step, z = z0 + r * step; a[r * nx + c] = wet(x, z) ? NaN : ground(x, z); }
fs.writeFileSync(out, Buffer.from(a.buffer));
console.log(nx, nz);
