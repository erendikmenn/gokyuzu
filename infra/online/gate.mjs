// Who may come to the room server on the internet (main.mjs): pages of the game's own addresses. It stands behind Caddy on the same
// machine, which ends TLS and says where a connection comes from; nobody else reaches its port.
// An address of a page keeps other sites out, not other programs: those meet the session (auth.mjs) and the limits (room.mjs).
import net from 'node:net';

export function publicGate(origins) {
  const list = new Set(origins);
  const allowed = (req) => list.has(req.headers.origin);
  return {
    /** The address it comes from, or null: not let in. */
    admit(req) {
      const from = req.socket.remoteAddress || '';
      if (!/^(::ffff:)?127\.|^::1$/.test(from) || !allowed(req)) return null;
      const ip = String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim();      // (the last one is what Caddy saw itself)
      return net.isIP(ip) ? ip : null;
    },
    headers: (req) => (allowed(req) ? { 'Access-Control-Allow-Origin': req.headers.origin, Vary: 'Origin' } : {}),
  };
}
