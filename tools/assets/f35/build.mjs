#!/usr/bin/env node
// Run from the repository root after npm ci --prefix tools/assets.
import { fileURLToPath } from 'node:url';
import { Airframe } from '../lib/airframe.mjs';
import { bakeOcclusion } from '../lib/airframe-occlusion.mjs';
import { bodywork } from './body.mjs';
import { airshowFinish } from './livery.mjs';
import { surfaces } from './surfaces.mjs';
import { buildSoloDeck } from './deck.mjs';
import { trim, cabin, wheels } from './trim.mjs';

const compress = !process.argv.includes('--preview');
async function output(model, suffix, triangles, draws, bytes) {
  const target = new URL('../../../assets/aircraft/f35/f35' + suffix + '.glb',import.meta.url);
  const stats = await model.save(fileURLToPath(target),{compress});
  console.log('f35'+suffix,stats.triangles,'triangles',stats.draws,'primitives',stats.bytes,'bytes');
  if (stats.triangles>triangles || stats.draws>draws || stats.bytes>bytes) throw Error('Asset over budget: '+stats.file);
}

for (const low of [false,true]) {
  const a = new Airframe(low?'f35_lod':'exterior');
  if (!low) a.paint('skin',{texture:await airshowFinish(),rough:.55,metal:.28});
  bodywork(a,low);
  surfaces(a,low);
  trim(a,low);
  if (!low) {
    cabin(a);
    wheels(a);
    bakeOcclusion(a,{cell:.045,reach:.82,strength:.78,casts:name=>!name.startsWith('gear_')&&!name.startsWith('wheel_')});
    await output(a,'',105000,44,8000000);
  } else await output(a,'_lod',4800,1,180000);
}

const cockpit = await buildSoloDeck(new Airframe('interior'));
bakeOcclusion(cockpit,{cell:.006,reach:.132,strength:.74});
await output(cockpit,'_cockpit',43000,14,2800000);
