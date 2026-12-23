// The places of a formation of four, as flown past a monument: two spans apart, so the player sees his leader. Pure numbers.
import { dirOf } from '../../util.js';

/** Metres behind, right of and above the leader: two on his left, three on his right, four outside three. */
export const PLACES = { two: { back: 24, right: -24, up: -2, close: true }, three: { back: 24, right: 24, up: -2, close: true }, four: { back: 48, right: 48, up: -4, close: true } };
/** Where place p is when the leader stands at { x, z } on heading hdg. */
export function beside(lead, hdg, p) { const { dx, dz } = dirOf(hdg); return { x: lead.x - dx * p.back - dz * p.right, z: lead.z - dz * p.back + dx * p.right }; }
