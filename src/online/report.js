// What this page measures of the room, for the server's log (infra/online/metrics.mjs): numbers only, every ten seconds.
//
//   report = createReport({ client, others })      others: slot → { track, d }      (runtime.js)
//   report.frame(at)                               once a frame, after the others were placed; at: the frame's own time, s
import { MAX_PLAYERS, REPORT_MS, SEND_HZ } from './protocol.js';

const MOST = 4000;      // values kept of each kind: ten seconds of seven players at 60 frames are 4200
const part = (list, p) => { if (!list.length) return undefined; const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

export function createReport({ client, others, every = REPORT_MS }) {
  let rtts, behind, uneven, guess, frames, came, due, weak, lost, cuts = 0, slow, hidden, near, last = -1, from = -1, was = new Map(), bytes;
  const fresh = (at) => { rtts = []; behind = []; uneven = []; guess = []; frames = []; came = due = weak = lost = slow = hidden = 0; near = Infinity; from = at; bytes = { ...client.bytes }; };
  fresh(-1);
  client.on('rtt', (ms) => rtts.push(ms));
  client.on('states', (list) => { came += list.length; });
  client.on('link', (link) => { if (link === 'off') cuts++; });
  const add = (list, v) => { if (list.length < MOST) list.push(v); };
  return {
    frame(at) {
      if (from < 0) { fresh(at); last = at; return; }
      const ms = (at - last) * 1000; last = at;
      if (ms > 1000) hidden += ms; else if (ms > 0) { frames.push(ms); if (ms > 50) slow++; }      // (a page at the back draws nothing: no slow frame)
      for (const [slot, o] of others) {
        if (!o.track.newest) continue;
        if (o.track.link === 'live' && ms <= 1000) due += ms / 1000 * SEND_HZ;
        if (o.track.behind !== null) add(behind, o.track.behind * 1000);
        add(uneven, o.track.uneven * 1000); add(guess, o.track.guess * 1000); near = Math.min(near, o.d || Infinity);
        const before = was.get(slot); if (before !== o.track.link) { was.set(slot, o.track.link); if (before && o.track.link === 'weak') weak++; if (before && o.track.link === 'lost') lost++; }
      }
      if ((at - from) * 1000 < every) return;
      const passed = (at - from) * 1000, steps = rtts.slice(1).map((v, i) => Math.abs(v - rtts[i])), drawn = frames.reduce((a, b) => a + b, 0);
      client.report({
        rtt50: part(rtts, 0.5), rtt95: part(rtts, 0.95), rttMax: part(rtts, 1), jitter: part(steps, 0.5),
        behind50: part(behind, 0.5), behind95: part(behind, 0.95), uneven95: part(uneven, 0.95), guess95: part(guess, 0.95),
        weak, lost, cuts, missing: due > SEND_HZ ? Math.max(0, 100 * (1 - came / due)) : undefined,
        fps: drawn ? frames.length / drawn * 1000 : undefined, frame95: part(frames, 0.95), frameMax: part(frames, 1), slow, hidden: 100 * hidden / passed,
        others: Math.min(MAX_PLAYERS, others.size), near: Number.isFinite(near) ? near : undefined, inKB: (client.bytes.in - bytes.in) / 1000, outKB: (client.bytes.out - bytes.out) / 1000,
      });
      cuts = 0; fresh(at);
    },
  };
}
