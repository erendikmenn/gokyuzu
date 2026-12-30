// Adapt the A350's own pages to the game's shared canvas, clock and flight view.
import { pages } from '../aircraft/a350/displays.js';
import { black, green, rect, white } from '../aircraft/a350/efis.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { DEG, wrap180 } from './core.js';
import { drawRouteND, ilsFor, MapView, routeIdent } from './nav.js';

const routeColors = { active: green, legs: green, sym: green, toSym: white, label: green, toLabel: white };
const view = new MapView();
function drawPlan(g, s, scale) {
  view.set(300, 503, s.x, s.z, s.hdg, scale);
  drawRouteND(g, s, view, routeColors, 'diamond');
}

function runway(s, { world, nav, flight }) {
  const ends = runwayEnds(world?.runways);
  if (!ends.length) return null;
  const selected = flight?.autopilot?.approachRunway || s.route?.approach?.rw?.name;
  let end = selected && ends.find(r => r.landing && r.name === selected);
  if (!end && !s.onGround) {
    const ils = ilsFor(nav, s);
    if (ils.valid) end = ends.find(r => r.airport === ils.airport && r.ident === ils.runway);
  }
  // At a departure threshold (including departure-only strips), prefer the
  // end facing the aircraft's heading. In cruise show the nearest field.
  if (!end) {
    let best = Infinity;
    for (const r of ends) {
      const distance = Math.hypot(s.x - r.px, s.z - r.pz);
      const score = distance + (s.onGround ? Math.abs(wrap180(s.hdg - r.course / DEG)) * 10 : 0);
      if (score < best) { best = score; end = r; }
    }
  }
  // runwayEnds emits each pavement's two ends consecutively.
  return { ...end, opposite: ends[ends.indexOf(end) ^ 1].ident };
}

export const A350 = Object.fromEntries(Object.entries(pages).map(([type, [draw, hz, vw = 1200, vh = 750]]) => {
  const navigation = ['a350.capt', 'a350.fo', 'a350.mfd', 'a350.chart'].includes(type);
  return [type, {
    vw, vh, size: vw, hz,
    create: () => (g, s, ctx) => {
      rect(g, 0, 0, vw, vh, black);
      const to = navigation && s.route?.activeWaypoint;
      if (type === 'a350.mfd' && to) {
        draw(g, s, { name: routeIdent(s.route, to), x: to.x, z: to.z });
      } else {
        draw(g, s, navigation ? runway(s, ctx) : null, to ? drawPlan : null);
      }
    },
  }];
}));
