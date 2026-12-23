import assert from 'node:assert/strict';
import { CanvasTexture, Vector2 } from 'three';
import { panelFactory } from '../src/app/flight-deck.js';

function panel(width, height = width) {
  const canvas = { width, height };
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 8;
  return { canvas, texture };
}
const pages = new Map([['a320.isis', panel(512)], ['b737.pfd', panel(1024)],
  ['b737.cdu', panel(512, 410)], ['odd', panel(400)], ['f16.hud', panel(937, 1024)], ['f22.hud', panel(1024, 1024)]]);
const mesh = {};
const create = (type, opts) => {
  if (opts) assert.equal(opts.mesh, mesh);
  return pages.get(type);
};
assert.equal(panelFactory(create, 'b737', false), create);
const standby = pages.get('a320.isis');
const initial = standby.texture.version;
for (const plane of ['b737', 'a320neo', 'b737']) {
  const make = panelFactory(create, plane, true);
  const d = make('a320.isis');  // warm, then bind both seats
  assert.equal(d, standby);
  const t = d.texture, version = t.version;
  assert.equal(make('a320.isis', { mesh }), d);
  assert.equal(make('a320.isis', { mesh }), d);
  assert.equal(t.version, version);
  assert.equal(version, initial + 1, 'reusing the same pixels never triggers another upload');
  assert.equal(t.flipY, false);
  assert.equal(t.anisotropy, 8);
  assert.equal(t.generateMipmaps, true);
  t.updateMatrix();
  for (const v of [0, .125, .5, .875, 1]) {
    // The A320's syncScreenUV flips mesh V whenever map.flipY is set.
    // Its original two flips cancel each other. Boeing mesh UVs are fixed.
    const expected = plane === 'a320neo' ? v : 1 - v;
    assert.deepEqual(t.transformUv(new Vector2(.25, v)).toArray(), [.25, expected]);
  }
}
const make = panelFactory(create, 'b737', true);
assert.equal(make('b737.pfd').texture.flipY, false);
for (const type of ['b737.cdu', 'odd']) {
  const before = pages.get(type).texture.version;
  const { texture } = make(type);
  assert.equal(texture.version, before);
  assert.equal(texture.flipY, true);
  assert.deepEqual([texture.repeat.y, texture.offset.y], [1, 0]);
}
// Fighters: fixed UVs, except the F-22's, which follow map.flipY like the A320's.
for (const [plane, type] of [['f16', 'f16.hud'], ['f22', 'f22.hud']]) {
  const { texture } = panelFactory(create, plane, true)(type, { mesh });
  texture.updateMatrix(); assert.equal(texture.flipY, false);
  assert.deepEqual(texture.transformUv(new Vector2(.25, .125)).toArray(), [.25, plane === 'f22' ? .125 : .875]);
}
console.log('Canvas rows, UVs and shared standby panel passed');
