// node tools/assets/gok01/test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import validator from 'gltf-validator';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { decodeKTX2 } from '../lib/ktx2.mjs';
import { readGlb } from '../lib/glb.mjs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

function inspectGeometry(mesh, far) {
  const primitives = mesh.listPrimitives();
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const point = new Vector3(), n = new Vector3();
  let triangles = 0, windshield = 0, chevrons = 0;
  const fans = [0, 0];
  for (const p of primitives) {
    const pos = p.getAttribute('POSITION').getArray();
    const normal = p.getAttribute('NORMAL').getArray();
    const ix = p.getIndices().getArray();
    const material = p.getMaterial();
    assert.equal(material.getAlphaMode(), 'OPAQUE');
    assert.ok(!material.getDoubleSided());
    for (const attr of p.listAttributes()) assert.ok(attr.getArray().every(Number.isFinite));
    for (let i = 0; i < pos.length; i += 3) {
      const { x, y, z } = point.fromArray(pos, i);
      min.min(point);
      max.max(point);
      assert.ok(Math.abs(n.fromArray(normal, i).length()-1) < .002, 'non-unit surface normal');
      if (z < -17 && y > .6 && material.getName() === 'glass') windshield++;
      if (z > 13 && y < 0 && material.getName() === 'gold') chevrons++;
      if (z < -6.25 && z > -7.89 && Math.hypot(Math.abs(x)-8.67, y+3.504) < 1.48)
        fans[x < 0 ? 0 : 1]++;
    }
    // A folded wing tip or a collapsed cap after compression can disappear
    // from just one camera angle. Check both area and winding per triangle.
    const a = new Vector3(), ab = new Vector3(), ac = new Vector3(), face = new Vector3();
    for (let j = 0; j < ix.length; j += 3) {
      const i0 = ix[j]*3, i1 = ix[j+1]*3, i2 = ix[j+2]*3;
      a.fromArray(pos, i0);
      ab.fromArray(pos, i1).sub(a);
      ac.fromArray(pos, i2).sub(a);
      face.crossVectors(ab, ac);
      assert.ok(face.lengthSq() > 1e-14, 'zero-area triangle in ' + material.getName());
      const dot = [i0, i1, i2].reduce((sum, i) => sum + face.dot(n.fromArray(normal, i)), 0);
      assert.ok(dot > 0, 'inside-out triangle in ' + material.getName());
    }
    triangles += ix.length / 3;
  }
  if (!far) {
    assert.ok(windshield > 100 && chevrons > 60, 'glass forward and gold markings aft');
    assert.ok(fans.every(n => n > 800), 'bladed intakes on both sides');
  }
  assert.ok(Math.abs(min.x+max.x) < .01 && Math.abs(min.z+max.z) < .2);
  assert.ok(min.y < -5.4 && max.y > 10 && max.y < 11, 'vertical fin above the fuselage');
  assert.ok(max.x-min.x > 49 && max.x-min.x < 50, 'wingspan');
  assert.ok(max.z-min.z > 47.9 && max.z-min.z < 48.3, 'length');
  assert.ok(triangles <= (far ? 2500 : 37999));
  assert.ok(primitives.length <= (far ? 3 : 9));
  return { min, max, triangles, draws: primitives.length };
}

async function inspect(far) {
  const name = far ? 'gok01_lod' : 'gok01';
  const bytes = readFileSync(new URL('../../../assets/tr/support/'+name+'.glb', import.meta.url));
  assert.ok(bytes.length < (far ? 120000 : 1100000));
  const { json } = readGlb(bytes);
  assert.ok(json.buffers.every(b => !b.uri));
  assert.equal(json.images.length, 4);
  assert.ok(json.images.every(m => !m.uri && m.bufferView != null));
  assert.ok(json.extensionsRequired.includes('KHR_draco_mesh_compression'));
  assert.equal(json.extensionsRequired.includes('KHR_texture_basisu'), !far);
  const doc = await io.readBinary(bytes);
  const root = doc.getRoot();
  assert.equal(root.listMeshes().length, 1);
  assert.equal(root.listNodes().length, 1);
  assert.equal(root.listAnimations().length, 0);
  assert.deepEqual(root.listNodes()[0].getTranslation(), [0, 0, 0]);
  const stats = inspectGeometry(root.listMeshes()[0], far);
  let mipBytes = 0;
  for (const key of ['bodywork', 'aero']) {
    const material = root.listMaterials().find(m => m.getName() === key);
    assert.notEqual(material.getBaseColorTexture(), material.getEmissiveTexture());
    assert.ok(material.getEmissiveFactor().every(n => n > 0));
  }
  // The bundled validator recognises standard PNG images and raw geometry.
  // Decode both extensions first to validate the actual game data.
  for (const tex of root.listTextures()) {
    assert.equal(tex.getMimeType(), far ? 'image/png' : 'image/ktx2');
    if (far) {
      const [w, h] = tex.getSize();
      assert.ok(w <= 512 && h <= 256);
      continue;
    }
    const { data, width, height, levels, isUASTC } = await decodeKTX2(tex.getImage());
    assert.ok(isUASTC && levels === Math.floor(Math.log2(Math.max(width, height)))+1);
    for (let level = 0; level < levels; level++) {
      mipBytes += 16*Math.ceil(Math.max(1,width>>level)/4)*Math.ceil(Math.max(1,height>>level)/4);
    }
    const rgba = { width, height, channels: 4 };
    tex.setImage(await sharp(data, { raw: rgba }).png().toBuffer()).setMimeType('image/png');
  }
  assert.ok(mipBytes < 4800000, 'total 4×4 block texture budget including mipmaps');
  for (const e of root.listExtensionsUsed()) e.dispose();
  const result = await validator.validateBytes(await io.writeBinary(doc));
  assert.equal(result.issues.numErrors + result.issues.numWarnings, 0, JSON.stringify(result.issues.messages));
  console.log('PASS', name, stats.triangles, 'triangles,', stats.draws, 'draws,', bytes.length, 'bytes');
  return stats;
}

const near = await inspect(false);
const far = await inspect(true);
assert.ok(far.min.distanceTo(near.min) < .2 && far.max.distanceTo(near.max) < .2, 'aligned distance silhouette');
