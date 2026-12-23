// Türkiye's missions (src/missions/tr/): what every definition must have, its daily variations, the memorial days, the mission
// systems' registry (src/missions/systems/index.js). Each kind of mission has its own flying test beside this one
// (tests/missions-tr-*.test.mjs). Run: node tests/missions-tr.test.mjs
import { readFileSync } from 'node:fs';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { MISSIONS, BRIDGES, buildMission, dailyMissionId, useRunways } from '../src/missions/tr/catalog.js';
import { loadMissionCatalog } from '../src/missions/catalog.js';
import { createObjective } from '../src/missions/objectives.js';
import { missionMaxScore } from '../src/missions/score-max.js';
import { loadSystems, withNeeds, objectiveTypes, SYSTEM_IDS } from '../src/missions/systems/index.js';
import { resolveStart } from '../src/missions/util.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const RUNWAYS = read('data/tr/runways.json'), REGION = read('data/tr/region.json').local, DECKS = read('data/tr/bridges.json').bridges;
useRunways(RUNWAYS);
const ENDS = runwayEnds(RUNWAYS), KINDS = new Map(AIRCRAFT.map((a) => [a.id, a.category]));

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  [${detail}]` : ''}`); };
const day = (i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, '');

const catalog = await loadMissionCatalog('tr', RUNWAYS);
check('the engine finds the map\'s missions', catalog && catalog.MISSIONS === MISSIONS && MISSIONS.length > 0);
check('ids are unique and carry the map', new Set(MISSIONS.map((m) => m.id)).size === MISSIONS.length && MISSIONS.every((m) => /^tr-[a-z0-9-]+$/.test(m.id)));

const all = await loadSystems(SYSTEM_IDS), max = Object.assign({}, ...all.map(({ mod }) => mod.objectiveMax || {}));
check('a system comes after what it needs, once', withNeeds(['combat', 'air']).join() === 'air,combat');
check('every objective type of a system says how much it can score', all.every(({ mod }) => Object.keys(mod.objectives || {}).every((t) => typeof (mod.objectiveMax || {})[t] === 'function')));

// the standard F-16 and UH-60 carry another country's marks, the standard F-4 and NF-5 none: over Türkiye each flies in a
// Turkish paint (the asset builds' lists, where they are on disk)
{
  const paints = {}; for (const id of ['f16', 'f4', 'nf5', 'uh60']) { try { paints[id] = JSON.parse(readFileSync(new URL(`../assets/aircraft/${id}/liveries.json`, import.meta.url), 'utf8')); } catch { paints[id] = null; } }
  const has = (L, id) => !L || (Array.isArray(L) ? L.some((x) => x.id === id) : id in L);
  const plain = MISSIONS.filter((d) => d.aircraft in paints).filter((d) => { const m = buildMission(d.id), id = m.livery ?? m.paint; return !id || !has(paints[d.aircraft], id); });
  check('every fighter and helicopter wears a Turkish paint', !plain.length, plain.map((d) => d.id).join(' '));
}

for (const def of MISSIONS) {
  const faults = [], say = (t) => { if (!faults.includes(t)) faults.push(t); };
  for (const k of ['title', 'brief', 'goal', 'aircraft', 'minutes', 'level']) if (!def[k]) say(`no ${k}`);
  if (!KINDS.has(def.aircraft)) say(`aircraft ${def.aircraft}`);
  for (let i = -1; i < 60; i++) {
    const m = buildMission(def.id, i < 0 ? null : day(i));
    let s = null;
    try { s = resolveStart(m.start, ENDS); } catch (e) { say(e.message); continue; }
    if (!(s.x > REGION.minX && s.x < REGION.maxX && s.z > REGION.minZ && s.z < REGION.maxZ)) say('start off the map');
    if (![s.x, s.z, s.heading].every(Number.isFinite)) say('start not a number');
    if (/\{\w+\}|undefined|NaN/.test(`${m.brief} ${m.goal} ${m.note} ${m.conditions}`)) say(`text: ${m.brief} ${m.goal}`);
    if (m.board !== null) say('board');
    const types = objectiveTypes(await loadSystems(m.systems));
    try { for (const o of m.objectives) createObjective(o, { ends: ENDS, bridges: BRIDGES, score: m.score, sys: {} }, types); } catch (e) { say(e.message); }
    if (def.tribute) {
      if (!def.tribute.line || m.limit || !m.noFlares || m.score.base) say('a tribute has a sentence and nothing to win or lose');
    } else {
      const best = missionMaxScore(m, say, max);
      if (!Array.isArray(m.stars) ? !['landing', 'ditch'].includes(m.stars) : !(m.stars.length === 3 && m.stars[0] <= m.score.base && m.stars[0] < m.stars[1] && m.stars[1] < m.stars[2] && m.stars[2] < best)) say(`stars ${m.stars} of ${best}`);
      if (!(m.limit > 0)) say('no time limit');
    }
  }
  check(`${def.id}: complete, on the map, winnable on 60 days`, !faults.length, faults.join(' · '));
}

for (const [id, x] of Object.entries(BRIDGES)) {
  const d = DECKS[id], a = d && d.heading * 180 / Math.PI;
  check(`bridge ${id} stands where the map has it`, d && Math.hypot(d.x - x.x, d.z - x.z) < 5 && Math.abs(((a - x.axis) % 180 + 270) % 180 - 90) < 0.5);
}

const ids = Array.from({ length: 400 }, (_, i) => dailyMissionId(day(i)));
check('a mission for every day', ids.every((id) => MISSIONS.some((m) => m.id === id)));
for (const m of MISSIONS.filter((x) => x.on)) for (const d of m.on) check(`${d.slice(2)}.${d.slice(0, 2)}: ${m.id}`, dailyMissionId(`2027${d}`) === m.id);
{ const two = Array.from({ length: 732 }, (_, i) => dailyMissionId(day(i))), again = two.flatMap((id, i) => (i && id === two[i - 1] ? [`${day(i)} ${id}`] : []));
  check('never the same mission two days running, in two years', !again.length, again.join(', ')); }
check('a tribute only on its own day', ids.every((id, i) => { const m = MISSIONS.find((x) => x.id === id); return !m.tribute || (m.on || []).includes(day(i).slice(4)); }));

console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
