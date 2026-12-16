import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { club } from '../tools/geo/tr/club.mjs';
import { detailGlb } from '../tools/geo/airport-detail.mjs';
import { readGlb } from '../tools/assets/lib/glb.mjs';
import { planHangars } from '../tools/geo/tr/hangars/plan.mjs';

const dir = new URL('../assets/tr/airports/', import.meta.url);
const file = new URL('ltbl_buildings.glb', dir);
const tools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
const ready = ['draco3dgltf', 'gltf-validator'].every(pkg => {
  try { tools.resolve(pkg); return true; } catch { return false; }
});

test('only the fictional club opts into this extra art pass', () => {
  for (const meta of [{ icao:'LTBL' }, { icao:'LTAC', fictional:true }]) {
    assert.throws(() => club({ meta }), /fictional/);
  }
  assert.throws(() => planHangars({ icao:'LTBL', buildings:[] }), /Unsupported/);
});

test('club details reuse the nine shared textures and leave the flight data unchanged',
  { skip: !ready || !existsSync(file) }, async () => {
    const meta = JSON.parse(readFileSync(new URL('ltbl.json', dir)));
    const original = structuredClone(meta);
    const src = readFileSync(file);
    const first = await detailGlb(src, meta, 'club', club);
    const repeat = await detailGlb(first.data, meta, 'club', club);
    assert.equal(repeat.changed, false);
    assert.ok(repeat.data.equals(first.data));
    assert.deepEqual(meta, original);
    const { json } = readGlb(first.data);
    assert.deepEqual(json.images, readGlb(src).json.images);
    assert.equal(json.images.length, 9);
    assert.equal(first.stats.placements, 9);
    assert.ok(first.stats.triangles < 7200 && first.data.byteLength < 210000);
    const report = await tools('gltf-validator').validateBytes(new Uint8Array(first.data), {
      externalResourceFunction: async uri => {
        assert.match(uri, /^shared\/[\w.-]+\.ktx2$/);
        return readFileSync(new URL(uri, dir));
      },
    });
    assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues.messages.filter(m=>!m.severity).slice(0,3)));
  });
