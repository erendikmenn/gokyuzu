import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createAtcLogic, radioPackId, radioRng, runwayEnds } from '../src/audio/radio-logic.js';
import { radioClips } from '../src/audio/radio-data.js';

const file = name => new URL('../'+name, import.meta.url);
const runways = JSON.parse(readFileSync(file('data/tr/runways.json')));
const ends = runwayEnds(runways);
assert.equal(radioPackId('tr'), 'ist');
assert.equal(radioPackId('sf'), 'sf');
const clips = new Map(radioClips(radioPackId('tr'), ends).map(c => [c.id, c]));
const audio = file('assets/audio/radio_ist/');
const make = mode => createAtcLogic({ map: 'tr', runways, mode, aircraft: 'a320neo', rng: radioRng(913) });
const newFields = new Set(['LTAC', 'LTBJ', 'LTBL']);
const noStation = /istanbul|ataturk|sabiha|norcal|san francisco|runway|localizer|tower|departure|radar contact|cleared for/i;
const events = new Set();

for (const e of ends) {
  // Check every standstill line-up and final, including non-default runway directions.
  const local = !newFields.has(e.icao);
  const radio = make('on');
  const pos = d => ({ x: e.x+d*e.dx, z: e.z+d*e.dz, hdg: e.hdg });
  const messages = [];
  for (let t = 0; t < 500; t++) {
    const landed = t < 10;
    messages.push(...radio.step(t, { ...pos(55), onGround: landed, gs: 0,
      agl: landed ? 0 : t < 14 ? 80 : 1900, vs: landed ? 0 : 2200, apOn: t > 35 }));
  }
  const takeoff = messages.flatMap(m => m.tx).some(x => x.ids.some(id => id.startsWith('to_'+e.icao.toLowerCase()+'_')));
  assert.equal(takeoff, local);
  for (let t = 500; t < 615; t++) {
    messages.push(...radio.step(t, { ...pos(-12900+(t-500)*95), onGround: false, agl: 1650, vs: -700, gs: 95 }));
  }
  for (const tx of messages.flatMap(m => m.tx)) {
    for (const id of tx.ids) {
      const clip = clips.get(id);
      assert.ok(clip, 'missing script '+id);
      assert.ok(tx.cap);
      if (!local) {
        assert.doesNotMatch(clip.text+' '+tx.cap, noStation);
        events.add(id);
      }
      if (existsSync(audio)) assert.ok(existsSync(new URL(id+'.m4a', audio)), 'missing file '+id);
    }
  }
  const off = make('off');
  for (let t = 0; t < 120; t++) assert.deepEqual(off.step(t, { ...pos(55), onGround: true }), []);
}
const bg = [...events].filter(id => id.startsWith('bg'));
assert.equal(bg.length, 8, 'all four geographically neutral exchanges');
assert.ok([...events].some(id => id.startsWith('trf')), 'neutral traffic report');

const flight = make('on');
const resets = flight.resets;
for (let n = 0; n < 220; n++) {
  flight.step(n, { x: n*1000, z: 0, onGround: false, agl: 10000, gs: 250 });
}
assert.equal(flight.resets, resets+1, 'leaving station coverage cancels local messages exactly once');
console.log('PASS regional radio at', ends.length, 'runway ends with', bg.length/2, 'neutral background exchanges');
