// Same aircraft registry, host and GLB node hierarchy as staged World.
// No mesh decoding, simulation worker, renderer or audio context.
import { existsSync, readFileSync } from 'node:fs';
import { Scene } from 'three';
import { createInThreadHost } from '../src/sim/host.js';
import { parseSkeleton } from '../src/app/aircraft-lod.js';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { createFixedWingModel } from './fdm.mjs';
import { sample } from './world-airfield-fixtures.mjs';

globalThis.irtifaStageGame = true;
const { loadAircraftDefinition } = await import('../src/aircraft/registry.js');
const { worldAnchor } = await import('../src/maps/world/game-map.js');
export const def = await loadAircraftDefinition('a350');
if (!existsSync(new URL(def.model.url)) && !existsSync(new URL(def.model.cockpitUrl))) {
  console.log('SKIP World A350 seat checks require the separately built airframe and cockpit');
  process.exit(0);
}
const skeleton = url => parseSkeleton(glbJson(readFileSync(new URL(url))), { preload() {} });
export const loadDeck = () => skeleton(def.model.cockpitUrl);

export async function aircraft(field = sample('KJFK')) {
  const anchor = worldAnchor(field);
  const world = { ...anchor, getGroundHeight: () => anchor.runways.airports[0].elevation,
    isWater: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
  const body = await skeleton(def.model.url), rig = def.createRig(body);
  const scene = new Scene();
  scene.add(rig.object);
  const host = createInThreadHost({ world });
  const view = host.attach(createFixedWingModel(def.spec, { contacts: rig.contacts, failureSeed: 1 }));
  view.reset(anchor.spawns[0], world);
  return { body, rig, scene, host, view, world };
}
