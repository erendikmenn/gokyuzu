// The F-16 HUD draws exactly what staging fc6f155 drew (before the F-22 ladder work): stroke lists hashed per state.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHud } from '../src/avionics/hud.js';
import { f16States, strokeHash } from './hud-f16-golden.mjs';

test('F-16 HUD output identical to staging fc6f155 over the reference states', () => {
  const ref = JSON.parse(readFileSync(new URL('./fixtures/hud-f16-golden.json', import.meta.url), 'utf8'));
  const states = f16States();
  assert.equal(states.length, ref.states);
  const diff = states.filter((s, i) => strokeHash(createHud, s) !== ref.hashes[i]);
  assert.equal(diff.length, 0, `F-16 HUD differs in ${diff.length} states, e.g. ${JSON.stringify(diff.slice(0, 3))}`);
});
