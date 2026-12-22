// Adds the game's terrain height under every point of a file of polylines ([{ p: [[x, z], ...] }, ...] → g: [...]).
//   node tools/geo/ground_at.mjs <file.json> [--map sf]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { terrainSurface } from './airport_refine.mjs';

const [file] = process.argv.slice(2), i = process.argv.indexOf('--map');
const ground = terrainSurface(fileURLToPath(new URL(`../../assets/${i > 0 ? process.argv[i + 1] : 'sf'}/terrain`, import.meta.url)));
const L = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const w of L) w.g = w.p.map(([x, z]) => +ground(x, z).toFixed(2));
fs.writeFileSync(file, JSON.stringify(L));
console.log(L.length, 'lines');
