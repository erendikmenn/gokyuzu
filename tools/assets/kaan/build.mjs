#!/usr/bin/env node
// npm ci --prefix tools/assets && node tools/assets/kaan/build.mjs
// --preview writes plain GLBs suitable for Cycles. Final builds compress geometry
// with Draco. Follow with node tools/assets/textures.mjs --only aircraft/kaan/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Airframe } from '../lib/airframe.mjs';
import { bakeOcclusion } from '../lib/airframe-occlusion.mjs';
import { skin, skinSurface } from './skin.mjs';
import { form } from './form.mjs';
import { finish } from './finish.mjs';
import { landingGear } from './gear.mjs';
import { lightCabin } from './cabin.mjs';
import { deck } from './deck.mjs';
import { resize, settle } from './fit.mjs';
import { standIn } from '../lib/airframe-standin.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/aircraft/kaan');
const compress = !process.argv.includes('--preview');
async function write(a, file, budget) {
  const stats = await a.save(path.join(dir, file), { compress });
  console.log(file, stats.triangles, 'triangles,', stats.draws, 'primitives,', stats.bytes, 'bytes');
  // (the byte limits are for the compressed files)
  if (stats.triangles > budget.triangles || stats.draws > budget.draws || compress && stats.bytes > budget.bytes) {
    throw new Error(file + ' exceeds its rendering budget');
  }
}

const outside = new Airframe('exterior');
const [rough, metal] = [.646, .148];
outside.paint('skin', { texture: await skin(), ...await skinSurface(rough, metal), rough, metal });
form(outside);
finish(outside);
landingGear(outside);
lightCabin(outside);
settle(outside, ['eye_pilot', 'interior_lite', 'pilot']);
bakeOcclusion(outside, {
  cell: .045, reach: .82, strength: .89,
  // Keep the wells and the closed doors clean when the gear folds away.
  casts: name => !/^(gear|wheel|petals)_/.test(name),
});
resize(outside);
await write(outside, 'kaan.glb', { triangles: 120000, draws: 45, bytes: 9000000 });

// Shown until the full model has arrived.
await write(await standIn(outside, 'kaan_lod', { shell: .004, detail: .02 }), 'kaan_lod.glb', { triangles: 25000, draws: 14, bytes: 1200000 });

const cockpit = new Airframe('interior');
await deck(cockpit);
settle(cockpit);
bakeOcclusion(cockpit, { cell: .006, reach: .132 });
resize(cockpit);
await write(cockpit, 'kaan_cockpit.glb', { triangles: 180000, draws: 16, bytes: 11000000 });
