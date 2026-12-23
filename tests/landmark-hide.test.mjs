// A landmark's `hide` distance (src/world-sf/landmarks.js Landmark.reach): beyond it the model is neither drawn nor
// downloaded, its collision stays; without `hide` nothing changes; the quality's LOD scale applies to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createLandmarks } from '../src/world-sf/landmarks.js';

const def = (id, x, hide) => ({ id, name: id, origin: { x, z: 0 }, heading: 0, base: 'absolute', ...(hide ? { hide } : {}),
  bounds: { min: [-10, 0, -10], max: [10, 20, 10] }, lods: [{ url: `${id}_0`, dist: 500 }, { url: `${id}_1`, dist: 1e9 }],
  collision: [{ t: 'box', c: [0, 10, 0], h: [10, 10, 10] }] });

async function layer(quality) {
  const asked = [], scene = new THREE.Scene();
  const L = await createLandmarks({ scene, quality, focus: { x: 0, z: 0 }, loader: {
    loadJSON: async () => ({ landmarks: [def('near', 3000, 4000), def('far', 9000, 4000), def('always', 9000)] }),
    loadGLTF: async (u) => { asked.push(u); return { scene: new THREE.Group() }; } } });
  await L.ready;
  const cam = new THREE.PerspectiveCamera();
  const at = async (x) => { cam.position.set(x, 300, 0); cam.updateMatrixWorld(); L.update(0.016, cam); await new Promise((r) => setTimeout(r)); L.update(0.016, cam);
    return L.object.children.filter((o) => o.visible && /near|far|always/.test(o.name)).map((o) => o.name.replace('landmark_', '')); };
  return { L, asked, at };
}

test('a small landmark is drawn and downloaded only within its distance', async () => {
  const { L, asked, at } = await layer({ landmarkLodScale: 1, shadows: false });
  assert.deepEqual(asked.filter((u) => /far/.test(u)), []);
  assert.ok(asked.includes('near_1') && asked.includes('always_1'));
  assert.deepEqual(await at(0), ['near', 'always']);
  assert.ok(L.hitTest(9000, 10, 0, 1), 'the hidden one still collides');
  assert.deepEqual(await at(6000), ['near', 'far', 'always']);
  assert.ok(asked.includes('far_1'));
  assert.deepEqual(await at(14000), ['always']);
});

test('low quality shortens it', async () => {
  const { at } = await layer({ landmarkLodScale: 0.6, shadows: false });
  assert.deepEqual(await at(0), ['always']);
  assert.deepEqual(await at(1000), ['near', 'always']);
});

const index = new URL('../assets/sf/landmarks/index.json', import.meta.url);
test('San Francisco: the famous silhouettes are never hidden, the small models are', { skip: !fs.existsSync(index) }, () => {
  const L = new Map(JSON.parse(fs.readFileSync(index)).landmarks.map((d) => [d.id, d]));
  for (const id of ['golden_gate', 'bay_bridge_west', 'bay_bridge_east', 'transamerica', 'salesforce', 'sutro_tower', 'alcatraz', 'coit_tower']) assert.equal(L.get(id).hide, undefined, id);
  for (const [id, d] of L) if (/^(fw|wf)_/.test(id)) assert.ok(d.hide >= 5000 && d.hide <= 9000, id);
});
