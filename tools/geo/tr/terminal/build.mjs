// Run after generating airport buildings, before packaging and prewarming.
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { addAirportDetail } from '../../airport-detail.mjs';
import { bridges } from './bridges.mjs';
import { ataturk } from './ataturk.mjs';
import { esenboga } from './esenboga.mjs';
import { istanbul } from './istanbul.mjs';
import { menderes } from './menderes.mjs';
import { sabiha } from './sabiha.mjs';

const { values } = parseArgs({ options: {
  root: { type: 'string' }, only: { type: 'string' }, 'dry-run': { type: 'boolean' },
} });
if (!values.root) throw new Error('Supply --root <private game checkout>');
const root = resolve(values.root), dryRun = !!values['dry-run'];
const sites = { ltfm: istanbul, ltfj: sabiha, ltba: ataturk, ltac: esenboga, ltbj: menderes };
const names = values.only ? values.only.toLowerCase().split(',') : Object.keys(sites);
for (const icao of names) if (!Object.hasOwn(sites, icao)) throw new Error('Unsupported terminal '+icao);
for (const icao of names) {
  const stats = await addAirportDetail({ root, icao, layer: 'terminals', dryRun }, ctx => {
    sites[icao](ctx);
    bridges(ctx);
  });
  const mode = !stats.changed ? 'current' : dryRun ? 'preview' : 'updated';
  console.log(icao.toUpperCase(), mode, stats.triangles, 'triangles', stats.parts, 'parts,',
    stats.placements, 'placements,', stats.after-stats.before, 'bytes');
}
