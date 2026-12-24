#!/usr/bin/env node
// Run from the repository root after npm ci --prefix tools/assets.
import { fileURLToPath } from 'node:url';
import { Airframe } from '../lib/airframe.mjs';
import { bakeOcclusion } from '../lib/airframe-occlusion.mjs';
import { bodywork } from './body.mjs';
import { airshowFinish, airshowSurface } from './livery.mjs';
import { surfaces } from './surfaces.mjs';
import { standIn } from '../lib/airframe-standin.mjs';
import { buildSoloDeck } from './deck.mjs';
import { trim, cabin, wheels } from './trim.mjs';

const compress = !process.argv.includes('--preview');
async function output(model, suffix, triangles, draws, bytes) {
  const target = new URL('../../../assets/aircraft/f35/f35' + suffix + '.glb',import.meta.url);
  const stats = await model.save(fileURLToPath(target),{compress});
  console.log('f35'+suffix,stats.triangles,'triangles',stats.draws,'primitives',stats.bytes,'bytes');
  if (stats.triangles>triangles || stats.draws>draws || stats.bytes>bytes) throw Error('Asset over budget: '+stats.file);
}

const exterior = new Airframe('exterior');
const [rough,metal] = [.55,.28];
exterior.paint('skin',{texture:await airshowFinish(),...await airshowSurface(rough,metal),rough,metal});
bodywork(exterior);
surfaces(exterior);
trim(exterior);
cabin(exterior);
wheels(exterior);
bakeOcclusion(exterior,{cell:.045,reach:.82,strength:.78,casts:name=>!name.startsWith('gear_')&&!name.startsWith('wheel_')});
await output(exterior,'',105000,44,8000000);
// Shown until the full model has arrived.
await output(await standIn(exterior,'f35_lod',{shell:.004,detail:.03,own:{titanium:.010}}),'_lod',25000,16,1200000);

const cockpit = await buildSoloDeck(new Airframe('interior'));
bakeOcclusion(cockpit,{cell:.006,reach:.132,strength:.74});
await output(cockpit,'_cockpit',54000,22,2800000);
