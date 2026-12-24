// The runway the mission's step asks for: "İnişe geç" goes there first (src/ui/assist-hud.js → src/flight/assist.js pickRunway), and the
// mission's mark and the compass follow the runway being flown to. Pure: runs in Node tests (tests/assist-wanted.test.mjs).
//   wantedRunways(objective)  → names of the runway ends (runwayEnds()) it asks for, the one its mark stands at first; null: it asks for none
//   approachRunways(objective) → the same without the ends whose way in leaves the mission's area; for the request itself
//   landingTarget(objective, approach, onGround)   the mark of a landing step moves to the end the assisted approach flies to

const GATE = 7000, ROOM = 2000;   // m before the threshold where the final is joined (src/flight/assist.js), m to the area's edge there

/** A landing with `runways` or `airports`, or the way home (combat 'home': the base; 'air-home' with `land`: the field at home). "any": null. */
export function wantedRunways(o) {
  const c = o && (o.cur || o);                                 // (a watch: its present step)
  if (!c || c.status !== 'active' || !c.lands) return null;
  const d = c.def, env = c.env || {}, ends = env.ends || [], sys = env.sys || {};
  let ok;
  if (d.type === 'land') {
    if (d.any || !(d.runways || d.airports)) return null;
    ok = d.runways ? (e) => d.runways.includes(e.name) : (e) => d.airports.includes(e.airport);
  } else if (d.type === 'home' && sys.combat?.home?.airport) ok = (e) => e.airport === sys.combat.home.airport;
  else if (d.type === 'air-home' && sys.air?.home) { const h = sys.air.home; ok = (e) => Math.hypot((e.aimX ?? e.x) - h.x, (e.aimZ ?? e.z) - h.z) < 6000; }   // (as its onLanding)
  else return null;
  const out = ends.filter((e) => ok(e) && !(d.exclude && d.exclude.includes(e.name))).map((e) => e.name);
  out.sort((a, b) => (b === d.target) - (a === d.target));     // (stable: the others stay in the map's order)
  return out.length ? out : null;
}

/** Of the runways it asks for, those with the way in (the turn onto the final too) inside the mission's area, whose edge ends it; all if none has. */
export function approachRunways(o) {
  const all = wantedRunways(o), c = o && (o.cur || o), b = c?.env?.bounds;
  if (!all || !b) return all;
  const inside = all.filter((n) => { const e = c.env.ends.find((q) => q.name === n), x = e.x - e.dx * GATE, z = e.z - e.dz * GATE; return Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z) > ROOM; });
  return inside.length ? inside : all;
}

/** The mark of a landing step that has one: at the end the assisted approach flies to while the step accepts it, else at its own `target`. */
export function landingTarget(o, app, onGround) {
  if (!o || o.def.type !== 'land' || !o.targetEnd || (onGround && !app)) return;   // (rolling out: it stays where it was)
  const rw = app && app.rw && app.rw !== o.targetEnd && wantedRunways(o)?.includes(app.rw.name) ? app.rw : o.targetEnd;
  if (rw === o.markEnd) return;
  o.markEnd = rw;
  o.target = { x: rw.aimX ?? rw.x, y: rw.elevation ?? 4, z: rw.aimZ ?? rw.z };
}
