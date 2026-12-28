// Real regional surfaces when installed. All texture loading stays offline.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildGround, readArrays } from '../src/world-sf/airports_ground.js';
import { restoreEast } from '../src/world-sf/ltfj-east.js';
import { holdPosition } from '../src/ground/hold-position.js';
import spec from '../src/aircraft/a350/spec.js';

globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
globalThis.fetch = async () => new Response(new Uint8Array(1));
const same = (a, b) => {
  assert.equal(a.constructor, b.constructor);
  assert.ok(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)));
};
for (const [region, id] of [['ist','ltfj'], ['ist','ltfm'], ['sf','ksfo'], ['sf','koak']]) {
  const file = new URL('../assets/' + region + '/airports/' + id + '.bin', import.meta.url);
  if (!existsSync(file)) { console.log('SKIP missing pack', id); continue; }
  const bytes = readFileSync(file);
  const source = JSON.parse(readFileSync(new URL(id + '.json', file)));
  const a = readArrays(source, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const meta = restoreEast(source, a);
  const ctx = { terrain: { getHeight: (x,z) => 80 + .012 * (x - meta.origin[0]) - .007 * (z - meta.origin[1]) },
    runways: JSON.parse(readFileSync(new URL('../data/' + region + '/runways.json', import.meta.url))) };
  const { group: day } = await buildGround(meta, a, ctx);
  const { group: night } = await buildGround(meta, a, { ...ctx, nightK: 1 });
  assert.equal(day.children.length, night.children.length);
  assert.ok(night.userData.rampLit);
  const maps = new Set();
  let triangles = 0;
  for (const mesh of night.children) {
    const d = day.getObjectByName(mesh.name);
    assert.ok(d && mesh.receiveShadow === d.receiveShadow);
    assert.equal(mesh.renderOrder, d.renderOrder);
    same(mesh.geometry.index.array, d.geometry.index.array);
    triangles += mesh.geometry.index.count / 3;
    const attrs = mesh.geometry.attributes;
    assert.deepEqual(Object.keys(attrs), Object.keys(d.geometry.attributes));
    for (const [k, attr] of Object.entries(attrs)) same(attr.array, d.geometry.attributes[k].array);
    const sh = { ...THREE.ShaderLib.standard, uniforms: {} };
    mesh.material.onBeforeCompile(sh);
    assert.ok(sh.uniforms.uFieldOptics && sh.uniforms.uFieldGear);
    if (sh.uniforms.tRampLight) maps.add(sh.uniforms.tRampLight.value);
  }
  assert.equal(maps.size, 1);
  const [map] = maps;
  assert.ok(map.image.data.byteLength <= 384 * 384);
  if (id === 'ltfj') {
    // Fixed cross-sections through the five entrance signs. Local metres
    // from the LTFJ pack, including the two surveyed ends in ground-ltfj-east.
    // © OpenStreetMap contributors (ODbL).
    for (const [ref, x, z, u, v] of [
      ['J',27179.23,14014.90,27186.92,14028.88],
      ['E',29823.91,12644.87,29831.25,12659.85],
      ['A2',27970.42,14812.64,27993.07,14856.71],
      ['A10',30987.39,13249.02,31009.95,13292.55],
      ['A11',31074.11,13204.14,31096.63,13247.77],
    ]) {
      const length = Math.hypot(u-x,v-z);
      // Sample the two markings separately. The J and E bars are much
      // closer together than those on the south runway.
      for (const [kind, start, end, offset] of [['ILS',-40,0,0], ['runway',6,length,2.1]]) {
        const at = d => ({ x: x + d*(u-x)/length, z: z + d*(v-z)/length, s:d-start });
        const lane = { hold:end-start, points:[at(start),at(end+20)] };
        const before = holdPosition(lane, { meta, ground: day }, spec);
        const after = holdPosition(lane, { meta, ground: night }, spec);
        assert.deepEqual(after, before);
        assert.ok(Number.isFinite(after.mark) && Math.abs(after.mark - lane.hold + offset) < .05);
        const tip = after.hold + spec.length/2 + spec.contacts[0].position.z;
        assert.ok(after.mark - tip >= 10 - 1e-6, 'paint must not move the protected hold');
        console.log('PASS', ref, kind, 'first bar', (start + after.mark).toFixed(3), 'm, tip clearance', (after.mark - tip).toFixed(2), 'm');
      }
    }
  }
  let released = 0;
  map.addEventListener('dispose', () => released++);
  for (const g of [day,night]) g.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  assert.equal(released, 1);
  console.log('PASS', id, triangles, 'unchanged draped triangles, one apron map', map.image.data.byteLength, 'bytes');
}
