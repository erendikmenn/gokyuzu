// Where the online room can be had: from a server of the home network (node tools/serve.mjs --online). The published site has
// none, and asks for none. Small: the menu loads it.
import { PATH } from './protocol.js';

export const onlineHere = (host = location.hostname) => host === 'localhost' || /^(127\.\d+|10\.\d+|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host) || /^[a-z0-9-]+\.local$/i.test(host);
/** Does this page's server have rooms? */
export async function onlineReady() {
  if (!onlineHere()) return false;
  try { const r = await fetch(PATH, { cache: 'no-store' }); return r.ok && (await r.json()).online === true; } catch { return false; }
}
export const socketUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${PATH}`;
/** The address friends open: the same map, time of day and weather, and the room. */
export function inviteUrl({ room, map, night }, params = new URLSearchParams(location.search)) {
  const q = new URLSearchParams({ map, oda: room });
  if (night) q.set('night', '1');
  for (const k of ['hava', 'tohum']) if (params.get(k)) q.set(k, params.get(k));
  return `${location.origin}${location.pathname}?${q}`;
}
