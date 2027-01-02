// Where the online rooms are: on a server of the home network (node tools/serve.mjs --online), or at the address on the internet the
// build was given (tools/deploy/rooms.mjs). A page with neither has none, and asks for none. Small: the menu loads it.
import { PATH } from './protocol.js';

const isHome = (host) => host === 'localhost' || /^(127\.\d+|10\.\d+|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host) || /^[a-z0-9-]+\.local$/i.test(host);
const HERE = /^(localhost|127\.\d+\.\d+\.\d+)$/;
/** The rooms' address on the internet; '' at home, and where there are none. */
export const roomsAt = (host = location.hostname) => (isHome(host) ? '' : globalThis.__GK_ROOMS__ || '');
export const onlineHere = (host = location.hostname) => isHome(host) || !!roomsAt(host);
/** A server that says nothing: after this long nobody waits for it any more (also under a flight, and in the menu). */
export const WAIT_MS = 5000;
let home, pool = null;      // this computer's address in the home network, as its server says (null: it serves this computer alone); who keeps the members
/** Does this page have rooms? */
export async function onlineReady() {
  if (!onlineHere()) return false;
  try { const r = await fetch(roomsUrl(), { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) }); const a = r.ok && await r.json(); home = (a && a.home) || null; pool = (a && a.members) || null; return !!a && a.online === true; } catch { return false; }
}
/** { url, client } where only members fly (member.js), or null; known after onlineReady(). */
export const membersAt = () => pool;
export const roomsUrl = (room) => `${roomsAt()}${PATH}${room ? `/${room}` : ''}`;
export const socketUrl = () => `${roomsAt().replace(/^http/, 'ws') || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`}${PATH}`;
/** Can another device open this page's address, or the one it is known by in the home network? */
export const reachable = () => !HERE.test(location.hostname) || !!home;
/** The address friends open (`share`: the home network's, where this page was opened at localhost): the same map, time of day and weather, and the room. */
export function inviteUrl({ room, map, night, route }, params = new URLSearchParams(location.search), share = false) {
  const q = new URLSearchParams({ map, oda: room });
  if (night) q.set('night', '1');
  if (map === 'world' && route) {
    q.set('from', route.from);
    if (route.to) q.set('to', route.to);
  }
  for (const k of ['hava', 'tohum']) if (params.get(k)) q.set(k, params.get(k));
  return `${share && home && HERE.test(location.hostname) ? home : location.origin}${location.pathname}?${q}`;
}
