// Canopy rails of the F-22 in the shipped files: the material is one-sided, so on both sides the near face of the rail has
// to look at the pilot (the right rail was inside out: blender/aircraft/f22/cksides.py, tools/assets/f22/rail.mjs). The left
// rail's texels stand on the right one too, but not the shade of its plate CANOPY RAIL NO STEP: there is no plate on the right.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { imageBytes, readGlb } from '../tools/assets/lib/glb.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(ROOT, 'assets/aircraft/f22');

/** First triangle beyond |x| = 0.40 m on the line through (y, z) to one side: { x, facing: +1 looks at the pilot }. */
function toTheSide({ index, attributes: { POSITION: { array: P } } }, side, y, z) {
  const at = (v, k) => P[3 * v + k];
  let best = null;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3), edge = (p, q) => (at(q, 1) - at(p, 1)) * (z - at(p, 2)) - (at(q, 2) - at(p, 2)) * (y - at(p, 1));
    const w = [edge(b, c), edge(c, a), edge(a, b)], sum = w[0] + w[1] + w[2];
    if (Math.abs(sum) < 1e-9 || !(w.every((k) => k >= 0) || w.every((k) => k <= 0))) continue;
    const x = side * (w[0] * at(a, 0) + w[1] * at(b, 0) + w[2] * at(c, 0)) / sum;
    if (x > 0.40 && (!best || x < best.x)) best = { x, facing: -side * Math.sign(sum) };   // sum = twice the area seen along +x
  }
  return best;
}

/** Finest level of a KTX2 as RGBA, read by three's own transcoder. */
async function decodeKtx2(bytes) {
  const dir = path.join(ROOT, 'node_modules/three/examples/jsm/libs/basis/'), file = `${dir}basis_transcoder.js`;
  const BASIS = new Function('module', 'exports', 'require', '__filename', '__dirname', `${fs.readFileSync(file, 'utf8')}\nreturn BASIS;`)({ exports: {} }, {}, createRequire(file), file, dir);
  const basis = await BASIS({ wasmBinary: fs.readFileSync(`${dir}basis_transcoder.wasm`) }), RGBA32 = 13;
  basis.initializeBasis();
  const ktx2 = new basis.KTX2File(new Uint8Array(bytes));
  try {
    assert.ok(ktx2.isValid() && ktx2.startTranscoding());
    const data = new Uint8Array(ktx2.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32));
    assert.ok(ktx2.transcodeImage(data, 0, 0, 0, RGBA32, 0, -1, -1));
    return { data, size: ktx2.getWidth() };
  } finally { ktx2.close(); ktx2.delete(); }
}

for (const name of ['f22_cockpit.glb', 'f22_cockpit.phone.glb']) {
  const file = path.join(DIR, name);
  test(`${name}: both canopy rails look at the pilot`, { skip: !fs.existsSync(file) && 'asset not here' }, async () => {
    const { decodePrimitive } = await import('../tools/assets/lib/draco-edit.mjs');   // (packages of tools/assets: npm ci --prefix tools/assets)
    const { json, bin } = readGlb(fs.readFileSync(file)), mesh = json.meshes[json.nodes.find((n) => n.name === 'ck_main').mesh];
    const main = await decodePrimitive(json, bin, mesh.primitives[0]);
    for (const [y, z] of [[0.575, -6.32], [0.605, -6.09], [0.64, -5.80], [0.665, -5.62]]) {
      const [left, right] = [-1, 1].map((side) => toTheSide(main, side, y, z));
      assert.ok(left && right && Math.abs(left.x - right.x) < 0.03, `a rail on both sides at y ${y}, z ${z}: ${left?.x}, ${right?.x}`);
      assert.deepEqual([left.facing, right.facing], [1, 1], `the rail looks away from the pilot at y ${y}, z ${z}`);
    }
  });

  test(`${name}: no shade of the left rail's plate on the right rail`, { skip: !fs.existsSync(file) && 'asset not here' }, async () => {
    const { json, bin } = readGlb(fs.readFileSync(file));
    const images = json.images.map((i) => i.name).filter((n) => n.startsWith('f22_cockpit'));
    assert.deepEqual(images, name.includes('.phone') ? ['f22_cockpit'] : ['f22_cockpit', 'f22_cockpit_orm']);   // (the phone's copy has no roughness map)
    for (const image of images) {
      const { data, size } = await decodeKtx2(imageBytes(json, bin, json.images.findIndex((i) => i.name === image)));
      const green = (v0, v1) => {                                          // mean of texels 1736-1743 of the atlas (4096) between two rows
        let sum = 0, n = 0;
        for (let v = v0 + 0.5; v < v1; v++) for (let u = 1736.5; u < 1744; u++, n++) sum += data[(Math.floor(v * size / 4096) * size + Math.floor(u * size / 4096)) * 4 + 1];
        return sum / n;
      };
      const [bare, plate] = [green(3776, 3824), green(3848, 3888)];
      assert.ok(Math.abs(plate - bare) < 8, `${image}: ${plate.toFixed(1)} where the plate would be, ${bare.toFixed(1)} beside it`);
    }
  });
}
