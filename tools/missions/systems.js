// What the pilot does for the objectives the mission systems bring (src/missions/systems/*). addSystems(pilot) puts a handler per objective type
// into pilot.more. It uses what the player sees: the pointer, the box, the warning, the other aircraft in the sky. No imports.
//   chase, guard      get behind an opponent and stay there; turn into the one behind you      (combat)
export function addSystems(P) {
  const G = 9.80665, KT = 0.514444, D = Math.PI / 180;

  // ---- air combat without a shot: five seconds behind each of them
  const fight = (T, w, o, dt) => {
    const { chase, wing, clamp, st, skill } = T, C = w.sys?.combat, enc = C?.enc; if (!enc) return false;
    const me = enc.units.find((u) => u.player), foes = enc.units.filter((u) => u.side !== 'tr' && !u.out && u.craft.alive);
    if (!me || !foes.length) return false;
    const F = st.fight ||= { tgt: null, back: 0, looks: skill.soft < 1 ? 1.6 : 0.7, g: skill.soft < 1 ? 5 : 7 }, V = Math.max(60, Math.hypot(w.vx, w.vy, w.vz)), ias = w.kt * KT / V;   // (indicated for true)
    const rel = (c) => { const dx = c.pos.x - w.x, dy = c.pos.y - w.y, dz = c.pos.z - w.z, r = Math.hypot(dx, dy, dz) || 1, cv = c.vel, v = Math.hypot(cv.x, cv.y, cv.z) || 1; return { r, off: Math.acos(clamp((dx * w.vx + dy * w.vy + dz * w.vz) / r / V, -1, 1)) / D, tail: Math.acos(clamp((dx * cv.x + dy * cv.y + dz * cv.z) / r / v, -1, 1)) / D, v }; };
    // the one the pointer shows, until he is gone or another is much easier
    if (!F.tgt || F.tgt.out || !foes.includes(F.tgt)) F.tgt = null;
    let best = F.tgt, k0 = F.tgt ? (() => { const q = rel(F.tgt.craft); return q.r + q.off * 40 - 2500; })() : 1e9;
    for (const u of foes) { const q = rel(u.craft), k = q.r + q.off * 40 + (o.def.type === 'guard' && C.ward ? Math.hypot(u.craft.pos.x - C.ward.unit.craft.pos.x, u.craft.pos.z - C.ward.unit.craft.pos.z) * 0.4 : 0); if (k < k0) { k0 = k; best = u; } }
    F.tgt = best; const c = best.craft, q = rel(c);
    F.back = me.held > 0.8 && me.holder ? F.back + dt : 0;
    // the edge of the area: "geri dön" is obeyed, by a beginner a little later
    const area = enc.area, room = area ? area.r - Math.hypot(w.x - area.x, w.z - area.z) : 1e9; F.in ||= room > 0;
    F.out = F.in && room < 0 ? (F.out || 0) + dt : 0; if (F.out > (skill.soft < 1 ? 3 : 1.5)) F.home = true; if (room > 2500) F.home = false;
    if (F.home || (F.in && room < 1500 && q.off > 40)) { wing(w, { hdg: T.bearing(w.x, w.z, area.x, area.z), alt: clamp(w.y, 2500, 6500), kt: 360, low: 600, bank: 70 }, dt); return; }
    if (F.back > F.looks) { chase(w, me.holder.craft.pos, { g: F.g, kt: 420, low: 900, noAb: false, noBrake: true }, dt); return; }   // somebody behind: into him
    // where to point: ahead of him from afar, at him in the turn, a little behind him close by
    const lead = q.r > 4000 ? clamp(q.r / (V + 80), 0, 14) : q.r > 1200 ? 0.6 : -0.35, p = { x: c.pos.x + c.vel.x * lead, y: c.pos.y + c.vel.y * lead, z: c.pos.z + c.vel.z * lead };
    const want = q.r > 15000 ? 620 : q.r < 3500 && q.tail < 90 ? clamp(q.v / KT + (q.r - 900) * 0.07, 250, 520) : 460;
    if (q.r > 9000) { wing(w, { hdg: T.bearing(w.x, w.z, p.x, p.z), gamma: clamp(Math.atan2(p.y - w.y, q.r) / D, -12, 14), kt: want * ias, low: 600, bank: 65 }, dt); if (want > 500 && w.kt < want * ias - 20) T.out.lever = 1; return; }
    chase(w, p, { g: F.g, kt: want * ias, low: 900, tau: q.r < 3000 && q.off < 25 ? 0.8 : 1.1 }, dt);
  };
  P.more.chase = fight; P.more.guard = fight;
  void G;
}
