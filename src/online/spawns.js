// All initial positions are derived from the local map. A late joiner can
// also request a local reset near a visible pilot from the in-flight roster.
import { FLAGS } from './protocol.js';

function offset(base, ahead, right) {
  const sin = Math.sin(base.heading), cos = Math.cos(base.heading);
  return { ...base, x: base.x + sin * ahead + cos * right, z: base.z - cos * ahead + sin * right };
}

export function seatSpawn(base, { setup, id }) {
  if (setup.mode === 'tag') {
    // Opposite views of the same backdrop. Use the region's higher floor
    // around inland airfields and ignore a runway's ground-start options.
    const sign = id === 0 ? 1 : -1;
    const { x, z } = offset(base, -sign * 560, sign * 28);
    return { id: base.id, name: base.name, x, z, heading: base.heading + id * Math.PI,
      altitude: Math.max(setup.map === 'tr' ? 2700 : 1250, base.altitude || 0), airborne: true };
  }
  if (!id) return { ...base };
  // Stagger runway starts along the centreline. For a flying start split
  // the guests into pairs, keeping both aircraft in the leader's view.
  if (!base.altitude) return offset(base, 64 * id, 0);
  if (base.final || base.id.endsWith('-FINAL')) {
    // The approach spawns use the game's three-degree descent. Keep each
    // guest on the same centreline, in trail instead of beside the leader.
    const trail = 1650 * id;
    return { ...offset(base, -trail, 0), altitude: base.altitude + trail * Math.tan(Math.PI / 60) };
  }
  const row = Math.ceil(id / 2);
  return { ...offset(base, 112 * row, (id % 2 ? -1 : 1) * (34 + 11 * (row - 1))),
    altitude: base.altitude + row * 6 };
}

export function nearSpawn(track, now, map, terrain) {
  const p = track?.latest;
  // A peer may lie. Never follow automatically. Enforce local map bounds
  // and clearance as well as the reported AGL and movement state.
  if (!p || now - track.received > 500 || p.flags & (FLAGS.paused | FLAGS.ground | FLAGS.crashed)
      || !(p.agl >= 185) || !(p.y >= 185 && p.y < 16000)) return null;
  const bound = map === 'tr' ? 500000 : 75000;
  if (!(Math.abs(p.x) < bound && Math.abs(p.z) < bound)) return null;
  const speed = Math.hypot(p.vx, p.vz);
  const heading = speed >= 12 ? Math.atan2(p.vx, -p.vz)
    : Math.atan2(-2 * (p.qx * p.qz + p.qw * p.qy), 1 - 2 * (p.qx * p.qx + p.qy * p.qy));
  const s = offset({ x: p.x, z: p.z, heading }, -145, 36);
  if (!(Math.abs(s.x) < bound && Math.abs(s.z) < bound)) return null;
  const floor = terrain?.getHeight?.(s.x, s.z) ?? 0;
  if (!Number.isFinite(floor) || p.y < floor + 170) return null;
  return { ...s, altitude: p.y + 18, airborne: true };
}
