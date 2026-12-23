// F-4E 2020 sound: a J79 of its own that howls most around approach power, and the angle-of-attack tone of the flight manual.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import f4 from '../src/audio/profiles/f4.js';
import { f4Units } from '../src/audio/alertlogic.js';
import { aoaUnits } from '../src/avionics/f4.js';

const engine = (pow, ab = 0, i = 0) => ({ i, n1: 0.65 + 0.35 * pow, n1s: 0.65 + 0.35 * pow, pow, ab, rev: 0, on: 1, lit: 1 });
const layer = (id) => f4.layers.find((l) => l.id === id);

test('howl: strongest near approach power, gone at MIL and without a flame', () => {
  const howl = (pow, ab) => layer('whine_howl').gain({}, engine(pow, ab));
  assert.ok(howl(0.4) > 2 * howl(0) && howl(0.4) > 10 * howl(1));
  assert.equal(layer('whine_howl').gain({}, { ...engine(0.4), lit: 0 }), 0);
});

test('one shaft: no core loop, and every whine is the J79\'s own', () => {
  assert.equal(layer('whine_core'), undefined);
  for (const id of ['whine_lo', 'whine_mid', 'whine_hi', 'roar_lo', 'roar_hi', 'ab', 'rumble']) assert.match(layer(id).file, /^f4\//);
});

test('the burner sounds only with the afterburner lit', () => {
  assert.equal(layer('ab').gain({}, engine(1, 0)), 0);
  assert.ok(layer('ab').gain({}, engine(1, 1)) > 1);
});

test('angle of attack: the tones and units of the flight manual', () => {
  for (const d of [0, 11.7, 22]) assert.equal(f4Units(d), aoaUnits(d));
  const deg = (u) => 11.7 + (u - 19) * 0.95, sys = f4.alerts.systems[1]();
  const heard = (units, o = {}) => {
    const on = [];
    sys.update({ onGround: false, dead: false, kt: 150, gear: 1, aoa: deg(units), w: {}, ...o }, { loop: (id, x) => { if (x) on.push(id); } });
    return on.join();
  };
  assert.equal(heard(14), '');
  assert.equal(heard(15.2), 'aoa_fast1');
  assert.equal(heard(19.2), 'aoa_on');
  assert.equal(heard(21), 'aoa_slow2');
  assert.equal(heard(23), 'aoa_stall');
  assert.equal(heard(19.2, { gear: 0 }), '', 'gear up: silent below 21 units');
  assert.equal(heard(21.5, { gear: 0 }), 'aoa_slow2');
  assert.equal(heard(19.2, { onGround: true }), '');
  assert.equal(heard(26, { w: { stall: true } }), 'aoa_stall,shaker');
  heard(18.75);
  assert.equal(heard(18.65), 'aoa_on', 'no flutter at the edge of a step');
  assert.equal(heard(18.5), 'aoa_fast3');
});
