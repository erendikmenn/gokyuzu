// Mission systems: what a mission needs beyond its objectives (other aircraft, radar and missile warnings, fire and
// rescue, display smoke, sounds). A mission names them (`systems: ['air', 'combat']`); each is its own chunk, fetched by
// planMission() before the flight starts, so free flight and the other missions pay nothing.
//
// A module exports
//   objectives?          { type: class extends Objective }     its objective types (src/missions/objectives.js Objective)
//   objectiveMax?        { type: (def, score) => points }      the most points each can give (src/missions/score-max.js)
//   create(o) → system   o = { mission, plan, env, state, scene, camera, hud, input, audio, world, touch, flight(), say(text, kind),
//                              loader (loadGLTF …), compile(object) → promise (its programs in this scene), quality (the preset; {} in Node),
//                              earlyDepth (the card drops what is hidden before it paints it: no log depth) }
// and a system has any of
//   prepare()            → promise: models, programs; awaited behind the loading screen. Everything it will ever draw is in
//                          the scene (or compiled) by then: no first draw in flight.
//   reset(start)         the mission's start state: first start and every "Tekrar dene" ({ x, z, heading, altitude, speed })
//   begin()              the run starts (the briefing closed)
//   update(dt, s, phase) every frame after the flight; dt = 0 while paused or held; s = the runtime's flight sample
//   control(inp, dt)     the pilot's stick and lever on the way to the flight model; returns what the model gets
//   claimCrash(flight)   true: this contact is the system's own business (no crash card)
//   finish(ok)           the run is over; the result card comes about 1.5 s later
// Per frame: no allocation, no DOM writes unless a text changed. The systems see each other (and the objectives see them)
// as env.sys[<id>]; `needs` lists what must be loaded with a system, earlier in the order.
import { loadCode } from '../../core/load-code.js';

const SYSTEMS = {
  air: { load: () => loadCode(() => import('./air/index.js')) },                                  // other aircraft and their pilots
  combat: { load: () => loadCode(() => import('./combat/index.js')), needs: ['air'] },            // the chase from behind, pilots, target box, warnings
  rescue: { load: () => loadCode(() => import('./rescue/index.js')) },                            // fire, water drops, people to pick up
  show: { load: () => loadCode(() => import('./show/index.js')) },                                // display smoke figures, wing rock, on time
  snow: { load: () => loadCode(() => import('./snow/index.js')) },                                // falling snow
  border: { load: () => loadCode(() => import('./border/index.js')) },                            // a word before the country's border
  sound: { load: () => loadCode(() => import('./sound/index.js')) },                              // siren, warning tones, the mask's breath
};
export const SYSTEM_IDS = Object.keys(SYSTEMS);

/** ['combat'] → ['air', 'combat']: with what each needs, once, in the order they are created. */
export function withNeeds(ids) {
  const out = [];
  const add = (id) => {
    if (!SYSTEMS[id]) throw new Error(`unknown mission system ${id}`);
    for (const n of SYSTEMS[id].needs || []) add(n);
    if (!out.includes(id)) out.push(id);
  };
  for (const id of ids || []) add(id);
  return out;
}

/** The modules of a mission's systems → [{ id, mod }] (a failed download rejects: the page's network handling takes it). */
export async function loadSystems(ids) {
  return Promise.all(withNeeds(ids).map(async (id) => ({ id, mod: await SYSTEMS[id].load() })));
}

/** Every objective type the loaded systems bring. */
export function objectiveTypes(systems) {
  return Object.assign({}, ...(systems || []).map(({ mod }) => mod.objectives || {}));
}
