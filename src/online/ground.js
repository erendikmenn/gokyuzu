// What the server has to know of the ground so that its bots stay clear of it (infra/online/bot.mjs): the highest place of each square
// round here. Measured a little each frame by the page of the room's owner, and again when they have flown on.
//
//   ground = createGround(world)      ground.tick(x, z, now, far) → { x, z, cell, h } to send, or null      ground.again(): all of it once more      ground.at: where it was measured last, or null
import { GROUND } from './protocol.js';

const CELL = 1000, STEP = 125, SPENT = 0.5, ON = 5000, LATER = [5, 15, 60], PAD = 300;      // m, m, ms a frame, m from the last one, s: finer ground is loaded by and by, m: where this page is not near and has the coarse ground only

export function createGround(world, clock = () => performance.now()) {
  const { n, unit } = GROUND, side = n * CELL / STEP, per = CELL / STEP;
  let at = null, k = 0, top = null, sent = null, sentAt = 0, times = 0, word = '';
  return {
    get at() { return sent; },
    again() { at = sent = null; word = ''; },
    tick(x, z, now, far = false) {
      if (!at) {
        const here = sent && Math.hypot(x - sent.x, z - sent.z) < ON; if (here && now - sentAt < LATER[Math.min(times, LATER.length) - 1]) return null;
        at = here ? { x: sent.x, z: sent.z } : { x: Math.round(x), z: Math.round(z) }; k = 0; top = new Float32Array(n * n);
      }
      const till = clock() + SPENT, x0 = at.x - n * CELL / 2 + STEP / 2, z0 = at.z - n * CELL / 2 + STEP / 2;
      for (const from = k; k < side * side; k++) {
        if (k % 32 === 31 && clock() > till && k !== from) return null;
        const i = k % side, j = Math.floor(k / side), c = Math.floor(j / per) * n + Math.floor(i / per), y = world.getGroundHeight(x0 + i * STEP, z0 + j * STEP);
        if (y > top[c]) top[c] = y;
      }
      const text = btoa(String.fromCharCode(...Array.from(top, (y) => Math.min(255, Math.ceil((y + (far ? PAD : 0)) / unit))))), moved = !sent || at.x !== sent.x || at.z !== sent.z;
      sent = at; sentAt = now; times = moved ? 1 : times + 1; at = null; if (!moved && text === word) return null;
      word = text; return { x: sent.x, z: sent.z, cell: CELL, h: text };
    },
  };
}
