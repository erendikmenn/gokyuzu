// Where the online room can be had: from a server of the home network (node tools/serve.mjs --online). The published site has
// none, and asks for none. Small: the menu loads it.
import { PATH } from './protocol.js';

export const onlineHere = (host = location.hostname) => host === 'localhost' || /^(127\.\d+|10\.\d+|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host) || /^[a-z0-9-]+\.local$/i.test(host);
const HERE = /^(localhost|127\.\d+\.\d+\.\d+)$/;
let home;      // this computer's address in the home network, as its server says; null: it serves this computer alone
/** Does this page's server have rooms? */
export async function onlineReady() {
  if (!onlineHere()) return false;
  try { const r = await fetch(PATH, { cache: 'no-store' }); const a = r.ok && await r.json(); home = (a && a.home) || null; return !!a && a.online === true; } catch { return false; }
}
export const socketUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${PATH}`;
/** Can another device open this page's address, or the one it is known by in the home network? */
export const reachable = () => !HERE.test(location.hostname) || !!home;
/** The address friends open (`share`: the home network's, where this page was opened at localhost): the same map, time of day and weather, and the room. */
export function inviteUrl({ room, map, night }, params = new URLSearchParams(location.search), share = false) {
  const q = new URLSearchParams({ map, oda: room });
  if (night) q.set('night', '1');
  for (const k of ['hava', 'tohum']) if (params.get(k)) q.set(k, params.get(k));
  return `${share && home && HERE.test(location.hostname) ? home : location.origin}${location.pathname}?${q}`;
}
