// Run after generating airport buildings, before packaging and prewarming.
// No manifest enumeration. Extra airfields and airport layers are left alone.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addAirportDetail } from '../../airport-detail.mjs';
import { bridges } from './bridges.mjs';
import { ataturk } from './ataturk.mjs';
import { esenboga } from './esenboga.mjs';
import { istanbul } from './istanbul.mjs';
import { menderes } from './menderes.mjs';
import { sabiha } from './sabiha.mjs';

const sites = { ltfm: istanbul, ltfj: sabiha, ltba: ataturk, ltac: esenboga, ltbj: menderes };
export const airports = Object.freeze(Object.keys(sites));
export function terminalLayer(ctx) {
  const id = ctx.meta.icao.toLowerCase();
  if (!Object.hasOwn(sites, id)) throw new Error('Unsupported terminal '+id);
  sites[id](ctx);
  bridges(ctx);
}

// Sign the local modelling instructions and placements. The base GLB hash,
// node order and unrelated layers may differ between the two asset packs.
export async function build({ root, names = airports, expected, dryRun = false }) {
  const result = {};
  const processOne = (icao, preview) =>
    addAirportDetail({ root, icao, layer: 'terminals', dryRun: preview }, ctx => {
      if (ctx.meta.icao.toLowerCase() !== icao) throw new Error('Mismatched airport metadata for '+icao);
      terminalLayer(ctx);
    });
  for (const icao of names) {
    if (!Object.hasOwn(sites, icao)) throw new Error('Unsupported terminal '+icao);
    const stats = await processOne(icao, true);
    if (expected && stats.signature !== expected[icao])
      throw new Error('Terminal footprint or geometry changed at '+icao.toUpperCase());
    result[icao] = stats;
  }
  // Verify the complete selection before committing any output.
  if (!dryRun) for (const [icao, stats] of Object.entries(result)) {
    if (stats.changed) result[icao] = await processOne(icao, false);
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, only: { type: 'string' }, 'dry-run': { type: 'boolean' },
    check: { type: 'boolean' }, record: { type: 'string' }, expect: { type: 'string' },
  } });
  if (!values.root) throw new Error('Supply --root <private game checkout>');
  const dryRun = values.check || values['dry-run'];
  const result = await build({ root: resolve(values.root), names: values.only?.toLowerCase().split(','),
    dryRun, expected: values.expect && JSON.parse(readFileSync(values.expect)) });
  for (const [id, stats] of Object.entries(result)) {
    const mode = !stats.changed ? 'current' : dryRun ? 'preview' : 'updated';
    console.log(id.toUpperCase(), mode, stats.triangles, 'triangles', stats.parts, 'parts,',
      stats.placements, 'placements,', stats.after-stats.before, 'bytes');
    if (values.check && stats.changed) process.exitCode = 1;
  }
  if (values.record) {
    const signatures = Object.fromEntries(Object.entries(result).map(([id, data]) => [id, data.signature]));
    writeFileSync(values.record, JSON.stringify(signatures, null, 2)+'\n');
  }
}
