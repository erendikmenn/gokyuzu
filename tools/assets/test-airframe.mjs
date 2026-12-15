// Usage: node tools/assets/test-airframe.mjs (requires npm ci --prefix tools/assets).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { Airframe, svgPng } from './lib/airframe.mjs';
import { aviator, tyre } from './lib/airshow-trim.mjs';
import { bakeOcclusion } from './lib/airframe-occlusion.mjs';

{
  const model = new Airframe();
  const plate = model.node('plate', [1, 2, 3]);
  model.grid(plate, 'solid', '#fff', 6, 6, (x, y) => [x, y, 0]);
  model.box(model.root, 'solid', '#fff', [.5, .5, .08], [.35, .35, .015]);
  const g = plate.groups.get('solid');
  const positions = g.p.slice();
  bakeOcclusion(model, { cell: .012, reach: .25 });
  assert.deepEqual(g.p, positions);
  assert.ok(g.c[0] > .99 && g.c[24 * 3] < .55, 'occlusion under the raised cover, clear in the open');
  assert.ok(g.c.every(c => Number.isFinite(c) && c > 0 && c <= 1));
}

{
  const model = new Airframe();
  const a = model.node('first'), b = model.node('second', [1, 2, 3]);
  aviator(model, a);
  aviator(model, b, [1, 3.425, -3.69]);
  assert.deepEqual(b.pivot, [1, 2, 3]);
  for (const mat of ['solid', 'visor']) {
    const p = a.groups.get(mat).p;
    assert.ok(b.groups.get(mat).p.every((v, i) => Math.abs(v - p[i]) < 1e-6), 'eye offset and pivot agree');
  }
  const wheel = model.node('wheel', [1, 0, -3]);
  tyre(model, wheel, wheel.pivot, .3, .111);
  assert.equal(wheel.groups.size, 1);
  assert.ok(wheel.groups.get('solid').p.every(Number.isFinite));
}

const tmp = await mkdtemp(path.join(os.tmpdir(), 'gk-airframe-'));
try {
  const a = new Airframe();
  const joint = a.node('joint', [3, 1, -4]);
  a.node('marker', [3, 2, -3], joint);
  assert.throws(() => a.node('marker'), /Duplicate/);
  a.box(joint, 'solid', '#789abc', [3, 1, -4], [1, 1, 1]);
  a.rod(joint, 'solid', '#222', [3, 1, -4], [3, 1.5, -4], .1);
  const display = a.node('screen_demo');
  const art = await svgPng('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle r="4"/></svg>');
  a.paint('panel', { texture: art });
  a.grid(display, 'panel', '#fff', 2, 1, (u, v) => [u, 1 - v, 0], { reverse: true });
  const io = new NodeIO().registerExtensions([KHRDracoMeshCompression])
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  for (const compress of [false, true]) {
    const stats = await a.save(path.join(tmp, 'preview.glb'), { compress });
    assert.equal(stats.draws, 2, 'same material and pivot batched');
    const doc = await io.read(stats.file);
    const find = name => doc.getRoot().listNodes().find(n => n.getName() === name);
    assert.deepEqual(find('marker').getWorldTranslation(), [3, 2, -3]);
    const prim = find('screen_demo').getMesh().listPrimitives()[0];
    assert.equal(prim.getIndices().getCount(), 12);
    assert.equal(prim.getAttribute('TEXCOORD_0').getCount(), 6);
    assert.ok(prim.getAttribute('NORMAL').getArray()[2] > .999);
    assert.equal(prim.getMaterial().getBaseColorTexture().getMimeType(), 'image/png');
  }
  console.log('PASS aircraft build, pivot, rigid batching, UV winding and Draco round trip');
} finally {
  await rm(tmp, { recursive: true, force: true });
}
