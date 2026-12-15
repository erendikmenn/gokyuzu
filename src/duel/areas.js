// Use the same projected city locations as free flight, at a greater height.
// Only the offline game and lobby import these map definitions. The relay's
// shared game constants remain independent of browser and map modules.
import { buildSpawns } from '../maps/tr.js';
import { duelChoice } from './rules.js';

const sights=buildSpawns().filter(s=>s.airborne && !s.final);
const names={IST:'İstanbul Boğazı', ANK:'Ankara', IZM:'İzmir Körfezi'};

export function cityOf(value,aircraft) {
  const id=String(value||'').toUpperCase().replace(/^TR-AIR-/,'');
  return Object.hasOwn(names,id)?id:aircraft==='f35'?'IZM':'ANK';
}

export function arenaChoice(map,aircraft,difficulty,city) {
  const choice=duelChoice(map,aircraft,difficulty);
  if (map!=='tr') return choice;
  const area=cityOf(city,aircraft);
  const point=sights.find(p=>p.city===area);
  const spawn={...point, name:names[area], altitude:point.altitude+740};
  return {...choice,map:'tr',spawnId:spawn.id,spawn};
}
