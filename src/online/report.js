// What this page measures of the room, for the server's log (infra/online/metrics.mjs): numbers only, every ten seconds.
//
//   report = createReport({ client, others })      others: slot → { track, d }      (runtime.js)
//   report.frame(at, paced)                        once a frame, after the others were placed; at: the frame's own time, s;
//                                                  paced: the game draws fewer pictures on purpose, which says nothing about the device
//   report.hide()                                  the page goes to the back: the time until the next frame is no slow frame
//
// What cannot be sent, because the line is down, is kept: the time it was down is the one that matters.
import { MAX_PLAYERS, REPORT_MS } from './protocol.js';

/** Values counted in steps of `step` from `from` on: every one of them, in the same small memory, with nothing to sort in a frame. */
export function createBins(step, from, size) {
  const n = new Uint32Array(size); let all = 0;
  return {
    add(v) { n[Math.max(0, Math.min(size - 1, Math.round((v - from) / step)))]++; all++; },
    part(p) { if (!all) return undefined; let k = Math.min(all - 1, Math.floor(all * p)); for (let i = 0; i < size; i++) { k -= n[i]; if (k < 0) return from + i * step; } return undefined; },
    clear() { n.fill(0); all = 0; },
  };
}
const part = (list, p) => { if (!list.length) return undefined; const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

export function createReport({ client, others, every = REPORT_MS }) {
  const behind = createBins(0.5, -500, 3000), uneven = createBins(0.5, 0, 1000), guess = createBins(1, 0, 3100), off = createBins(0.05, 0, 4000), frames = createBins(0.5, 0, 2001);
  let rtts, count, drawn, longest, came, missed, weak, lost, cuts, slow, hidden, slowed, near, bytes, back = false, easy = false, last = -1, from = -1, tryAt = 0;
  const was = new Map(), seen = new Map(), wrong = (m) => off.add(m);      // slot → how its line looked; track → how many had come and had not
  const fresh = (at) => { for (const b of [behind, uneven, guess, off, frames]) b.clear(); rtts = []; count = drawn = longest = came = missed = weak = lost = cuts = slow = hidden = slowed = 0; near = Infinity; from = at; bytes = { ...client.bytes }; };
  fresh(-1);
  client.on('rtt', (ms) => rtts.push(ms));
  client.on('link', (link) => { if (link === 'off') cuts++; });
  return {
    hide() { back = true; },
    frame(at, paced = false) {
      if (from < 0) { const c = cuts; fresh(at); cuts = c; last = at; back = false; easy = paced; return; }
      const ms = (at - last) * 1000; last = at;
      const calm = paced || easy; easy = paced;
      if (back || ms > 60000) hidden += ms; else if (calm && ms < 1000) slowed += ms; else if (ms > 0) { frames.add(ms); count++; drawn += ms; longest = Math.max(longest, ms); if (ms > 50) slow++; }      // (a page at the back draws nothing: no slow frame; a picture that stands still in front is one)
      back = false;
      for (const [slot, o] of others) {
        const k = o.track; k.wrong = wrong;
        if (!k.newest) continue;
        const had = seen.get(slot); if (had?.track === k) { came += k.came - had.came; missed += k.missed - had.missed; had.came = k.came; had.missed = k.missed; } else seen.set(slot, { track: k, came: k.came, missed: k.missed });
        if (k.behind !== null && k.link === 'live') behind.add(k.behind * 1000);
        uneven.add(k.uneven * 1000); guess.add(k.guess * 1000); near = Math.min(near, o.d || Infinity);
        const before = was.get(slot); if (before !== k.link) { was.set(slot, k.link); if (before && k.link === 'weak') weak++; if (before && k.link === 'lost') lost++; }
      }
      if ((at - from) * 1000 < every || at < tryAt || client.link === 'off') return;
      tryAt = at + 1;
      const steps = rtts.slice(1).map((v, i) => Math.abs(v - rtts[i]));
      const sent = client.report({
        rtt50: part(rtts, 0.5), rtt95: part(rtts, 0.95), rttMax: part(rtts, 1), jitter: part(steps, 0.5),
        behind50: behind.part(0.5), behind95: behind.part(0.95), uneven95: uneven.part(0.95), guess95: guess.part(0.95), off50: off.part(0.5), off95: off.part(0.95),
        weak, lost, cuts, missing: came + missed ? 100 * missed / (came + missed) : undefined,
        secs: at - from, fps: drawn ? count / drawn * 1000 : undefined, frame95: frames.part(0.95), frameMax: longest || undefined, slow, hidden: 100 * hidden / ((at - from) * 1000), paced: 100 * slowed / ((at - from) * 1000),
        others: Math.min(MAX_PLAYERS, others.size), near: Number.isFinite(near) ? near : undefined, inKB: (client.bytes.in - bytes.in) / 1000, outKB: (client.bytes.out - bytes.out) / 1000,
      });
      if (sent) fresh(at);
    },
  };
}
