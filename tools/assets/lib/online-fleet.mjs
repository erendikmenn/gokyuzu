// Reproducible remote-aircraft inventory. Shared by the baker and dist gate.
// Never accept an arbitrary paint index, path from a peer or a stale GLB.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readGlb, imageBytes } from './glb.mjs';
import { PUBLIC_LIVERIES } from './public-liveries.mjs';
import { AIRCRAFT } from '../../../src/aircraft/registry.js';

export function onlineFleet(root) {
  const input = path.join(root, 'assets/aircraft');
  const common = crypto.createHash('sha256');
  for (const f of ['online.mjs', 'lib/online-fleet.mjs', 'lib/ktx2.mjs', 'package-lock.json']) {
    common.update(fs.readFileSync(path.join(root, 'tools/assets', f)));
  }
  const jobs = [];
  for (const { id } of AIRCRAFT) {
    const dir = path.join(input, id);
    const source = path.join(dir, id + '_lod.glb');
    const base = common.copy().update(id).update(fs.readFileSync(source));
    function add(paint, decal, adjustment, hash) {
      const filename = id + (paint ? '-display' : '') + '.glb';
      const file = 'assets/online/' + filename;
      jobs.push({ id, source, file, dest: path.join(root, file), paint, decal, adjustment, hash: hash.digest('hex') });
    }
    add('', null, {}, base.copy());
    const paint = PUBLIC_LIVERIES[id]?.[0];
    if (!paint) continue;
    const decal = path.join(dir, id + '_livery_' + paint + '.glb');
    const entry = JSON.parse(fs.readFileSync(path.join(dir, 'liveries.json'), 'utf8'))[paint];
    if (!entry || entry.url !== path.basename(decal)) throw new Error(id + ' needs its published display paint');
    const adjustment = { materials: entry.materials, hideMaterials: entry.hideMaterials };
    add(paint, decal, adjustment, base.update(JSON.stringify(adjustment)).update(fs.readFileSync(decal)));
  }
  return jobs;
}

export function auditReplica(job) {
  const bytes = fs.readFileSync(job.dest);
  const { json, bin } = readGlb(bytes);
  if (json.extras?.onlineSource !== job.hash) throw new Error(job.file + ' is stale');
  const draws = json.meshes.flatMap((m) => m.primitives);
  let triangles = 0;
  for (const p of draws) triangles += json.accessors[p.indices].count / 3;
  if (!triangles || triangles > 27000 || draws.length > 5 || bytes.length > 1050000) {
    throw new Error(job.file + ' over budget ' + JSON.stringify({ triangles, draws: draws.length, bytes: bytes.length }));
  }
  if ((json.images || []).some((im) => im.mimeType !== 'image/ktx2' || im.uri) || (json.images || []).length > 1) {
    throw new Error(job.file + ' must contain no more than one embedded KTX2 skin');
  }
  if (json.images?.length) {
    const tex = imageBytes(json, bin, 0);
    if (!tex || tex.length < 64 || tex.readUInt32LE(0) !== 0x58544bab ||
      Math.max(tex.readUInt32LE(20), tex.readUInt32LE(24)) > 1024) throw new Error(job.file + ' has invalid or oversized skin');
  }
  return { triangles, draws: draws.length, bytes: bytes.length };
}
