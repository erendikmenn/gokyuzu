// Strict, browser-only handshake, shared by Node and Workers. A room key is
// carried in the negotiated subprotocol so that it is absent from HTTP URLs.
import { protocolCode, ENDPOINT } from '../../src/online/protocol.js';

export function grant(path, method, origin, self, protocols, allowed) {
  if (method !== 'GET' || path !== ENDPOINT || !origin || origin === 'null') return '';
  const permitted = allowed.split(',').some((value) => {
    const rule = value.trim();
    return rule === 'self' ? origin === self : /^https?:\/\//.test(rule) && origin === rule;
  });
  if (!permitted) return '';
  return protocolCode(protocols);
}

// Stop scheduling immediately when a room becomes empty. A game clock
// belongs only to an active tag round. All other rooms just expire idle seats.
export function clock(room, onIdle) {
  let timer = null;
  function tick() {
    room.tick(Date.now());
    if (room.idle) {
      timer = null;
      onIdle();
      return;
    }
    const phase = room.round?.phase;
    const interval = phase === 'run' || phase === 'countdown' ? 50 : 1000;
    timer = setTimeout(tick, interval);
    timer.unref?.();
  }
  return {
    start() {
      // During the transition into a round don't wait up to a full second.
      if (timer !== null) clearTimeout(timer);
      tick();
    },
    stop() { if (timer !== null) clearTimeout(timer); timer = null; },
  };
}
