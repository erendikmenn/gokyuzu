// Night over San Francisco: the start code lets every map fly at night, a release needs the light map, and the map fits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nightDistError } from '../tools/deploy/night_pair_check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), read = (f) => fs.readFileSync(root + f, 'utf8');

test('state.night does not depend on the map', () => {
  const line = read('src/app/main.js').split('\n').find((l) => l.includes('state.night = resumed'));
  assert.ok(line && line.includes("typeof choice.night === 'boolean' ? choice.night : params.get('night') === '1'"));
  assert.ok(!/mapId/.test(line), line);
});

test('a release checks the light map pair of all three maps', () => {
  assert.match(read('tools/deploy/build_dist.mjs'), /for \(const m of \['sf', 'ist', 'tr'\]\) \{\s*const msg = nightDistError/);
});

test('the San Francisco pair is complete and lies on the map', { skip: !fs.existsSync(root + 'assets/sf/terrain/night_lights.png') && 'no assets here' }, () => {
  assert.equal(nightDistError(root, 'sf'), '');
  const { box, size } = JSON.parse(read('assets/sf/terrain/night_lights.json'));
  assert.equal(size, 2048);
  for (const [x, z] of [[-2300, -19000], [0, 0], [-9270, -22000], [9000, -20000]]) assert.ok(x > box[0] && z > box[1] && x < box[2] && z < box[3], `${x},${z} outside ${box}`);
});
