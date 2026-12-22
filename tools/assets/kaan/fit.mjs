// The flight deck was drawn round an earlier, wider canopy. This moves a finished cabin (light
// or full) down into the measured hull and draws its sides in where the canopy is narrower.
import { along, cabinBubble, chine, drop, section } from './form.mjs';

const margin = .014;
// Half-width of the old canopy and of the hull at a height, both in the finished frame.
function old(y, z) {
  if (z < -8.5 || z > -5.98) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (cabinBubble(z, m)[1] - drop > y) lo = m; else hi = m; }
  return cabinBubble(z, lo)[0];
}
const fresh = (y, z) => section(z, along(z, false, p => p[1] > y), false, 1)[0];

export function settle(a, names = [...a.nodes.keys()]) {
  const nodes = names.map(name => a.nodes.get(name));
  for (const node of nodes) node.pivot = [node.pivot[0], +(node.pivot[1] - drop).toFixed(5), node.pivot[2]];
  for (const node of nodes) for (const g of node.groups.values()) {
    const whole = node.name === 'cockpit_arch';
    for (let i = 0; i < g.p.length; i += 3) {
      const x = g.p[i] + node.pivot[0], y = g.p[i + 1] + node.pivot[1], z = g.p[i + 2] + node.pivot[2], r = Math.abs(x);
      if (r < .2 || y < chine(z) + .1) continue;
      const room = fresh(y, z) - margin, was = Math.max(old(y, z), whole ? 0 : room);
      if (was <= room && r <= room) continue;
      // The canopy liner keeps its section; elsewhere only the outer third gives way.
      const from = whole ? 0 : Math.min(.62 * was, .8 * room), k = was > from ? (room - from) / (was - from) : 1;
      const to = r <= from ? r : Math.min(from + (r - from) * Math.min(1, k), whole ? Infinity : room);
      g.p[i] = Math.sign(x) * to - node.pivot[0];
    }
  }
}
