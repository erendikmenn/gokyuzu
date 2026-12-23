// Offline layer for the five civil airports. Rebuild on a private copy,
// after any other airport layers. Neither the airport manifest nor the
// flight, collision and runway files participate in this build.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addAirportDetail, Part } from '../../airport-detail.mjs';
import { AIRPORTS, planHangars } from './plan.mjs';
import { facade } from './facade.mjs';
import { roof } from './roof.mjs';

const sha256 = data => createHash('sha256').update(data).digest('hex');

export function hangarLayer({ gltf, meta, add }) {
  const roots = new Map(gltf.scenes[gltf.scene ?? 0].nodes.map(i => [gltf.nodes[i].name, gltf.nodes[i]]));
  for (const b of planHangars(meta)) {
    const anchor = roots.get(b.anchor);
    const [x, y, z] = anchor?.translation || [];
    if (anchor?.extras?.kind !== (b.cargo ? 'cargo' : 'hangar') || anchor.rotation || anchor.scale ||
        !Number.isFinite(x + y + z) || Math.hypot(x - b.origin[0], y, z - b.origin[1]) > .01)
      throw new Error('Building does not match its footprint: ' + b.anchor);
    const part = new Part(b.anchor);
    facade(part, b);
    roof(part, b);
    add(b.anchor, part);
  }
}

function inputs(root, icao, expected) {
  if (!AIRPORTS.includes(icao)) throw new Error('Unsupported civil airport: ' + icao);
  const region = icao === 'ltac' || icao === 'ltbj' ? 'tr' : 'ist';
  const base = 'assets/' + region + '/airports/' + icao;
  const file = base + '_buildings.glb';
  const src = readFileSync(resolve(root, file)), json = readFileSync(resolve(root, base + '.json'));
  if (JSON.parse(json).icao.toLowerCase() !== icao) throw new Error('Wrong airport file: ' + icao);
  const sourceSha = sha256(src), footprintSha = sha256(json);
  if (expected) {
    const prev = expected[icao];
    if (!prev || prev.footprintSha !== footprintSha || ![prev.sourceSha, prev.outputSha].includes(sourceSha))
      throw new Error('Unexpected source SHA-256: ' + file);
  }
  return { icao, file, sourceSha, footprintSha };
}

export async function build({ root, airports = AIRPORTS, dryRun = false, expected }) {
  if (!root) throw new Error('Provide --root <private asset checkout>');
  // Check every supplied hash before writing even the first building file.
  const sources = airports.map(icao => inputs(root, icao, expected));
  const result = {};
  for (const src of sources) {
    const { icao } = src;
    const stats = await addAirportDetail({ root, icao, layer: 'hangars', dryRun }, hangarLayer);
    const outputSha = dryRun && stats.changed ? null : sha256(readFileSync(resolve(root, src.file)));
    result[icao] = { ...src, ...stats, outputSha };
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { root: { type: 'string' }, only: { type: 'string' },
    expected: { type: 'string' }, 'dry-run': { type: 'boolean' } } });
  const result = await build({ root: values.root, dryRun: values['dry-run'],
    airports: values.only?.toLowerCase().split(','),
    expected: values.expected && JSON.parse(readFileSync(values.expected)) });
  console.log(JSON.stringify(result, null, 2));
}
