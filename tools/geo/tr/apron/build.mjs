// Build a standalone LTBA visual-apron delta in a private directory.
// The game still loads its usual LTBA files and samples the same heights.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { endianness } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inflateSync } from 'node:zlib';
import { decodeTile, heightFileOf, NS, parseHeightFile } from '../../../../src/world-sf/terrain-heights.js';
import { Q, sampleNode } from '../../../../src/world-sf/terrain-sampler.js';
import { refineApron } from './refine.mjs';

const base = 'assets/ist/airports/ltba';
const digest = data => createHash('sha256').update(data).digest('hex');
const align = n => n + (4 - n % 4) % 4;

// LTBA is in the shared İstanbul inset. Both maps use this same survey and
// World X/Z frame. Only the highest-resolution groups under the apron load.
function survey(root) {
  const dir = resolve(root, 'assets/ist/terrain');
  const index = JSON.parse(readFileSync(resolve(dir, 'index.json')));
  const { rootMinX, rootMinZ, rootSize, grid, heightFiles } = index;
  const level = index.nodes.reduce((high, [l]) => Math.max(l, high), 0);
  const size = rootSize / (2 ** level), step = size / grid;
  if (grid !== Q || step !== 8 || rootMinX % step || rootMinZ % step)
    throw new Error('Unexpected İstanbul height grid');
  const nodes = new Map(), files = new Map();
  function sample(x, z) {
    const i = Math.floor((x - rootMinX) / size), j = Math.floor((z - rootMinZ) / size);
    const id = i + ',' + j;
    if (!nodes.has(id)) {
      const { path, key } = heightFileOf(heightFiles, level, i, j);
      if (!files.has(path)) {
        const bytes = Uint8Array.from(inflateSync(readFileSync(resolve(dir, path))));
        files.set(path, { bytes, offsets: parseHeightFile(bytes.buffer) });
      }
      const { bytes, offsets } = files.get(path);
      if (!offsets.has(key)) throw new Error('Missing apron height tile ' + id);
      const raw = decodeTile(bytes, offsets.get(key)), view = new DataView(raw);
      nodes.set(id, { size, x0: rootMinX + i * size, z0: rootMinZ + j * size,
        heights: new Uint16Array(raw, 8, NS * NS), hBase: view.getFloat32(0, true), hScale: view.getFloat32(4, true) });
    }
    return sampleNode(nodes.get(id), x, z);
  }
  return { sample, step };
}

export function apronDelta(root) {
  const text = readFileSync(resolve(root, base + '.json'), 'utf8');
  const input = readFileSync(resolve(root, base + '.bin'));
  const { icao, bin, origin, arrays } = JSON.parse(text);
  const [start, np, pt] = arrays['surf.apron.p'], [at, ni, it] = arrays['surf.apron.i'];
  const end = align(at + ni * 2);
  const old = JSON.stringify(arrays);
  if (icao !== 'LTBA' || bin !== 'ltba.bin' || endianness() !== 'LE' || pt !== 'f32' || it !== 'u16' ||
      start % 4 || at !== start + np * 4 || end !== arrays['marks.p'][0] || end > input.length || !text.includes(old))
    throw new Error('Unexpected LTBA array layout');
  const result = refineApron({
    positions: new Float32Array(input.buffer, input.byteOffset + start, np),
    indices: new Uint16Array(input.buffer, input.byteOffset + at, ni),
    origin, ...survey(root),
  });
  const { positions, indices, contacts, transitions } = result;
  const pad = align(indices.byteLength) - indices.byteLength;
  const next = start + positions.byteLength + indices.byteLength + pad;
  // Keep every other byte range intact, including all runway, paint and light
  // data. Only the starting offsets after the changed arrays move.
  for (const [name, descriptor] of Object.entries(arrays)) {
    if (descriptor[0] >= end) descriptor[0] += next - end;
    else if (descriptor[0] >= start && !['surf.apron.p', 'surf.apron.i'].includes(name))
      throw new Error('Unexpected array inside apron data');
  }
  arrays['surf.apron.p'][1] = positions.length;
  arrays['surf.apron.i'] = [start + positions.byteLength, indices.length, it];
  const output = Buffer.concat([input.subarray(0, start), Buffer.from(positions.buffer), Buffer.from(indices.buffer),
    Buffer.alloc(pad), input.subarray(end)]);
  const json = text.replace(old, JSON.stringify(arrays));
  return {
    files: { [base + '.bin']: output, [base + '.json']: Buffer.from(json) },
    stats: {
      contacts, transitions, vertices: [np / 2, positions.length / 2], triangles: [ni / 3, indices.length / 3],
      extraBytes: output.length - input.length, input: { json: digest(text), bin: digest(input) },
      output: { json: digest(json), bin: digest(output) },
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, out: { type: 'string' }, expected: { type: 'string' },
  } });
  if (!values.root) throw new Error('Supply --root <checkout>. Omit --out to preview.');
  const { stats, files } = apronDelta(values.root);
  if (values.expected) {
    const manifest = JSON.parse(readFileSync(values.expected));
    for (const part of ['json', 'bin']) {
      if (manifest.input?.[part] !== stats.input[part] || manifest.output?.[part] !== stats.output[part])
        throw new Error('Unexpected LTBA input or output SHA-256');
    }
  }
  if (values.out) {
    if (resolve(values.root) === resolve(values.out)) throw new Error('Use a separate output directory');
    const pending = [];
    for (const [file, data] of Object.entries(files)) {
      const path = resolve(values.out, file);
      if (!existsSync(path)) pending.push([path, data]);
      else if (!readFileSync(path).equals(data)) throw new Error('Different output already exists at ' + path);
    }
    for (const [path, data] of pending) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, data, { flag: 'wx' });
    }
  }
  console.log(JSON.stringify(stats, null, 2));
}
