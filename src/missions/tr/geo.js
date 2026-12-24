// Places of the Türkiye map for its missions. Everything is on the map's grid (src/maps/tr-grid.js: UTM 35N less Galata's
// origin; x = east, z = −north, metres; y = metres above sea level). Two things to know in the east: a metre on the ground is
// up to 1.03 m on the grid (gridScale), and the compass differs from a grid heading by gridVariation. No DOM, no three.js.
import { utm } from '../../maps/ist.js';
import { runwayEnds } from '../../flight/fixedwing-autopilot.js';
import { groundDistance } from '../../maps/tr-grid.js';
import { dirOf, bearing } from '../util.js';

const [E0, N0] = utm.fwd(28.974167, 41.025556);
/** Longitude, latitude → { x, z }. */
export function at(lon, lat) { const [e, n] = utm.fwd(lon, lat); return { x: Math.round(e - E0), z: Math.round(N0 - n) }; }

/**
 * The runway ends of data/tr/runways.json by name ('LTBF 18'), filled by useRunways before a mission is built: the file is
 * the only source, so nothing here can drift from it.
 */
export const ENDS = {};
export function useRunways(runways) {
  for (const e of runwayEnds(runways)) ENDS[e.name] = e;
  return ENDS;
}
export function end(name) { const e = ENDS[name]; if (!e) throw new Error(`Türkiye missions: runway ${name} not loaded`); return e; }

/** A point `d` m before a threshold on its final, on the glide path. */
export function onFinal(name, d) { const e = end(name); return { x: e.x - e.dx * d, z: e.z - e.dz * d, y: e.elevation + (d + 300) * e.gsTan, hdg: Math.atan2(e.dx, -e.dz) * 180 / Math.PI }; }
/** A point `d` m from p on a grid heading (deg). */
export function from(p, hdg, d) { const { dx, dz } = dirOf(hdg); return { x: Math.round(p.x + dx * d), z: Math.round(p.z + dz * d) }; }
export const heading = (a, b) => bearing(a.x, a.z, b.x, b.z);
export const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
/** Metres on the ground (what a briefing says: the grid is up to 3 % longer in the east). */
export const groundKm = (a, b) => String(Math.round(groundDistance(a, b) / 1000));

/** The highest points of the map's own ground (published: Ağrı 5.137 m; the terrain's cells are 30 m wide, so a summit is a
 *  little lower on it). tests/missions-tr-rota.test.mjs compares them with the ground. */
export const SUMMITS = {
  agri: { x: 1320950, z: 2959, y: 5105 },
  nemrut: { x: 866874, z: 274146, y: 2175 },
};
