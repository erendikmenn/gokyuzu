// A saved or accelerated flight stays outside the actual free-flight challenge tracker, even after a reset to 1×.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { setupPage } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';

setupPage(); readMarkup();
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });
globalThis.fetch = async () => new Response('{}', { status: 404 });
const { createFreeFlightChallenges, loadChallengeSet } = await import('../src/missions/ff-runtime.js');
const runways = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url)));
const spec = (await import('../src/aircraft/a320neo/spec.js')).default;
const state = { view: { position: { x: 0, y: 5000, z: 0 }, velocity: { x: 0, z: -200 }, spec, failures: { active: new Map() }, on() {} },
  def: { id: spec.id, spec }, world: { runways, getGroundHeight: () => 0, isOnRunway: () => false } };
let land, frames = 0, landings = 0;
const ffc = createFreeFlightChallenges({ state, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
  landing: { onResult: (cb) => { land = cb; } }, hud: { showMessage() {} }, aircraft: spec.id, set: await loadChallengeSet('sf', runways) });
ffc.tracker.update = () => frames++;
ffc.tracker.onLanding = () => landings++;
function sample() {
  ffc.update(0.1);
  land({ stars: 1, onRunway: true }, {});
}
sample();
assert.deepEqual([frames, landings], [1, 1]);
state.longHaulUsed = true;
sample();
ffc.onReset();
sample();
assert.deepEqual([frames, landings, ffc.session.length], [1, 1, 0]);
console.log('PASS long-haul flights cannot progress or submit challenges');
process.exit(0);
