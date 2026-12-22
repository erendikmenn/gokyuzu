// F-4E 2020 sound: the J79 is deeper than the F-16's engine, howls most around approach power and gives way to the roar.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import f4 from '../src/audio/profiles/f4.js';
import f16 from '../src/audio/profiles/f16.js';

const engine = (pow, ab = 0, i = 0) => ({ i, n1: 0.65 + 0.35 * pow, n1s: 0.3 + 0.7 * pow, pow, ab, rev: 0, on: 1 });
const layer = (p, id) => p.layers.find((l) => l.id === id);

test('howl: strongest near approach power, well down at MIL and in afterburner', () => {
  const howl = (pow, ab) => layer(f4, 'howl').gain({}, engine(pow, ab));
  assert.ok(howl(0.5) > 1.5 * howl(0));
  assert.ok(howl(0.5) > 3 * howl(1) && howl(1) > howl(1, 1));
  assert.equal(layer(f4, 'howl').gain({}, { ...engine(0.5), on: 0 }), 0);
});

test('whines turn slower than the F-16\'s, and the two engines are never exactly in tune', () => {
  for (const id of ['whine_lo', 'whine_mid', 'whine_hi']) for (const pow of [0, 0.5, 1]) {
    const rate = (p, i) => layer(p, id).rate({}, engine(pow, 0, i));
    assert.ok(rate(f4, 0) < 0.9 * rate(f16, 0));
    assert.notEqual(rate(f4, 0), rate(f4, 1));
  }
});

test('the burner loops sound only with the afterburner lit', () => {
  for (const id of ['ab', 'crackle']) {
    assert.equal(layer(f4, id).gain({}, engine(1, 0)), 0);
    assert.ok(layer(f4, id).gain({}, engine(1, 1)) > 1);
  }
  assert.notEqual(layer(f4, 'ab').rate({}, engine(1, 1)), layer(f4, 'crackle').rate({}, engine(1, 1)));
});
