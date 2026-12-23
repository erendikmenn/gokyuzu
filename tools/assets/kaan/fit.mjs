// The flight deck was drawn round an earlier, wider canopy. This moves a finished cabin (light
// or full) down into the measured hull and draws its sides in where the canopy is narrower.
import { along, cabinBubble, chine, drop, section } from './form.mjs';

const margin = .014;
// Everything here is drawn in the units of the photographs' solution, where the span is 14.108. The
// maker gives 13.4 m: the finished parts are brought to that size, flight deck and pilot included.
export const size = 13.4 / 14.108;
export function resize(a) {
  const groups = new Set();
  for (const node of a.nodes.values()) {
    node.pivot = node.pivot.map(v => v * size);
    for (const g of node.groups.values()) groups.add(g);
  }
  for (const { p } of groups) for (let i = 0; i < p.length; i++) p[i] *= size;
}
// Half-width of the old canopy and of the hull at a height, both in the finished frame.
function old(y, z) {
  if (z < -8.5 || z > -5.98) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (cabinBubble(z, m)[1] - drop > y) lo = m; else hi = m; }
  return cabinBubble(z, lo)[0];
}
const fresh = (y, z) => section(z, along(z, false, p => p[1] > y), false, 1)[0];
// The canopy liner keeps its section and is drawn in as a whole: one factor for each height, up to the crown.
function liner(y, z) {
  const foot = chine(z), crest = cabinBubble(z, 0)[1] - drop, h = Math.min(.985, (y - foot) / (crest - foot));
  const roof = section(z, 0, false, 1)[1];
  return Math.min(1, (fresh(foot + h * (roof - foot), z) - margin) / old(foot + h * (crest - foot), z));
}

export function settle(a, names = [...a.nodes.keys()]) {
  const nodes = names.map(name => a.nodes.get(name));
  for (const node of nodes) node.pivot = [node.pivot[0], +(node.pivot[1] - drop).toFixed(5), node.pivot[2]];
  for (const node of nodes) for (const g of node.groups.values()) {
    if (node.name === 'screen_hud') continue;   // drawn light, not a part: squeezed, its symbols lean and shrink towards the narrow end
    const whole = node.name === 'cockpit_arch';
    for (let i = 0; i < g.p.length; i += 3) {
      const x = g.p[i] + node.pivot[0], y = g.p[i + 1] + node.pivot[1], z = g.p[i + 2] + node.pivot[2], r = Math.abs(x);
      if (y < chine(z) + .1) continue;
      if (whole) { g.p[i] *= liner(y, z); continue; }
      if (r < .2) continue;
      const room = fresh(y, z) - margin, was = Math.max(old(y, z), room);
      if (was <= room && r <= room) continue;
      // Only the outer third gives way.
      const from = Math.min(.62 * was, .8 * room), k = was > from ? (room - from) / (was - from) : 1;
      const to = r <= from ? r : Math.min(from + (r - from) * Math.min(1, k), room);
      g.p[i] = Math.sign(x) * to - node.pivot[0];
    }
  }
}
