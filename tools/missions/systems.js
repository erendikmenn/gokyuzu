// What the pilot does for the objectives the mission systems bring (src/missions/systems/*). addSystems(pilot) puts a handler per objective type
// into pilot.more. It uses what the player sees: the pointer, the box, the warning, the other aircraft in the sky. No imports.
//   pass, rock, depart, figure, place, pullup      over a monument, the greeting, the way out, a heart, a place in a formation   (show)
//   chase, guard      get behind an opponent and stay there; turn into the one behind you      (combat)
//   evade, stop, shadow      out of a lock; down behind a low flier; round and round a slow one   (combat)
//   find, drop, fill, hoist, board, deliver      the smoke, the water on the fire, the hover, the landings   (rescue)
//   air-scramble, -point, -find, -place, -rock, -lead, -overfly, -break, -join, -fuel, -duty      the alert force beside another aircraft   (air)
export function addSystems(P) {
  const G = 9.80665, KT = 0.514444, D = Math.PI / 180;

  // ---- air combat without a shot: behind them and staying there
  const fight = (T, w, o, dt) => {
    const { chase, wing, clamp, st, skill } = T, C = w.sys?.combat, enc = C?.enc; if (!enc) return false;
    const me = enc.units.find((u) => u.player), foes = enc.units.filter((u) => u.side !== 'tr' && !u.out && u.craft.alive);
    if (!me) return false;
    if (!foes.length) { const a = C.home || enc.area; wing(w, { hdg: T.bearing(w.x, w.z, a.x, a.z), alt: clamp(w.y, 2500, 6000), kt: 380, low: 600, bank: 60 }, dt); return; }      // all of them outside: on the way back already
    const F = st.fight ||= { tgt: null, back: 0, looks: skill.soft < 1 ? 1.6 : 0.7, g: skill.soft < 1 ? 5 : 7 }, V = Math.max(60, Math.hypot(w.vx, w.vy, w.vz)), ias = w.kt * KT / V;   // (indicated for true)
    const rel = (c) => { const dx = c.pos.x - w.x, dy = c.pos.y - w.y, dz = c.pos.z - w.z, r = Math.hypot(dx, dy, dz) || 1, cv = c.vel, v = Math.hypot(cv.x, cv.y, cv.z) || 1; return { r, off: Math.acos(clamp((dx * w.vx + dy * w.vy + dz * w.vz) / r / V, -1, 1)) / D, tail: Math.acos(clamp((dx * cv.x + dy * cv.y + dz * cv.z) / r / v, -1, 1)) / D, v }; };
    // out of speed: nose down, full power, until it flies again (nobody hangs on the stick)
    if ((F.slow = F.slow ? w.kt < 320 : w.kt < 215)) { wing(w, { hdg: T.trackOf(w), gamma: w.y > 2500 ? -14 : -4, kt: 480, low: 900, bank: 30 }, dt); T.out.lever = 1; return; }
    // the one the pointer shows, until he is gone or another is much easier
    if (!F.tgt || F.tgt.out || !foes.includes(F.tgt)) F.tgt = null;
    let best = F.tgt, k0 = F.tgt ? (() => { const q = rel(F.tgt.craft); return q.r + q.off * 40 - 2500; })() : 1e9;
    for (const u of foes) { const q = rel(u.craft), k = q.r + q.off * 40 + (o.def.type === 'guard' && C.ward ? Math.hypot(u.craft.pos.x - C.ward.unit.craft.pos.x, u.craft.pos.z - C.ward.unit.craft.pos.z) * 0.4 : 0); if (k < k0) { k0 = k; best = u; } }
    if (enc.press && (F.see = (F.see || 0) - dt) <= 0) { F.see = skill.soft < 1 ? 2 : 1; const u = C.focus && foes.find((x) => x.craft.pos === C.focus); if (u && me.holds < 1) F.ptr = u; }      // (the one the arrow shows)
    if (enc.press && F.ptr && foes.includes(F.ptr)) best = F.ptr;
    F.tgt = best; const c = best.craft, q = rel(c);
    F.back = me.held > 0.8 && me.holder ? F.back + dt : 0;
    // the edge of the area: "geri dön" is obeyed, by a beginner a little later
    const area = enc.area, room = area ? area.r - Math.hypot(w.x - area.x, w.z - area.z) : 1e9; F.in ||= room > 0;
    F.out = F.in && room < 0 ? (F.out || 0) + dt : 0; if (F.out > (skill.soft < 1 ? 3 : 0.4)) F.home = true; if (room > 2500) F.home = false;
    if (F.home || (F.in && room < 1500 && q.off > 40)) { wing(w, { hdg: T.bearing(w.x, w.z, area.x, area.z), alt: clamp(w.y, 2500, 6500), kt: 360, low: 600, bank: 70 }, dt); return; }
    if (F.back > F.looks) { chase(w, me.holder.craft.pos, { g: F.g, kt: 420, low: 900, noAb: false, noBrake: true }, dt); return; }   // somebody behind: into him
    // where to point: ahead of him from afar, at him in the turn, a little behind him close by
    const lead = q.r > 4000 ? clamp(q.r / (V + 80), 0, 14) : q.r > 1200 ? 0.6 : -0.35, p = { x: c.pos.x + c.vel.x * lead, y: c.pos.y + c.vel.y * lead, z: c.pos.z + c.vel.z * lead };
    const want = q.r > 15000 ? 620 : q.r < 3500 && q.tail < 90 ? clamp(q.v / KT + (q.r - 900) * 0.07, 250, 520) : 460;
    if (q.r > 9000) { wing(w, { hdg: T.bearing(w.x, w.z, p.x, p.z), gamma: clamp(Math.atan2(p.y - w.y, q.r) / D, -12, 14), kt: want * ias, low: 600, bank: 65 }, dt); if (want > 500 && w.kt < want * ias - 20) T.out.lever = 1; return; }
    chase(w, p, { g: F.g, kt: want * ias, low: 900, tau: q.r < 3000 && q.off < 25 ? 0.8 : 1.1 }, dt);
  };
  P.more.chase = fight; P.more.guard = fight; P.more.repel = fight;
  // home: to the gate that stands on the way
  P.more.home = (T, w, o, dt) => { const g = o.target, d = Math.hypot(g.x - w.x, g.z - w.z); T.wing(w, { hdg: T.bearing(w.x, w.z, g.x, g.z), gamma: T.clamp(Math.atan2(g.y - w.y, Math.max(d, 800)) / D, -14, 12), kt: 400, low: 500, bank: 60 }, dt); };

  // the lock's tone: full power, on the side, pull; a beginner hears it later and pulls less
  P.more.evade = (T, w, o, dt) => {
    const { st, wing, wrap, bearing, skill } = T, C = w.sys?.combat, me = C?.enc.units.find((u) => u.player), E = st.evade ||= { hdg: T.trackOf(w), t: 0, turn: 0, alt: Math.max(3000, w.y) }; if (!me) return false;
    E.t = me.held > 0.05 && me.holder ? E.t + dt : 0; const beginner = skill.soft < 1;
    if (E.t > (beginner ? 1.4 : 0.5) && !E.turn) { const c = me.holder.craft.pos; E.turn = wrap(bearing(w.x, w.z, c.x, c.z) - w.hdg) < 0 ? -1 : 1; }
    if (E.turn && me.held > 0) { wing(w, { bankIs: E.turn * (beginner ? 68 : 78), gamma: w.y < 3000 ? 3 : -3, kt: 430, g: beginner ? 5 : 7.5, tauG: 0.3, low: 700, noBrake: true }, dt); T.out.pitch = Math.max(T.out.pitch, beginner ? 0.55 : 0.85); T.out.lever = 1; E.hdg = T.trackOf(w); return; }
    if (E.turn && me.held === 0) E.turn = 0;
    const a = C.enc.area, room = a ? a.r - Math.hypot(w.x - a.x, w.z - a.z) : 1e9; if (room < 6000) E.hdg = bearing(w.x, w.z, a.x, a.z);
    wing(w, { hdg: E.hdg, alt: E.alt, kt: 400, low: 600, bank: 45 }, dt);
  };
  // a low flier: over it from behind, a little above, no lower than one dares
  P.more.stop = (T, w, o, dt) => {
    const { st, wing, chase, clamp, bearing, skill } = T, C = w.sys?.combat, enc = C?.enc; if (!enc) return false; const foes = enc.units.filter((u) => u.side !== 'tr' && !u.out && u.craft.alive); if (!foes.length) return T.level(w, dt);
    const F = st.low ||= { tgt: null }; if (!F.tgt || !foes.includes(F.tgt)) F.tgt = (C.focus && foes.find((u) => u.craft.pos === C.focus)) || foes[0];
    const c = F.tgt.craft, v = Math.hypot(c.vel.x, c.vel.z) || 1, ux = c.vel.x / v, uz = c.vel.z / v, dx = c.pos.x - w.x, dz = c.pos.z - w.z, r = Math.hypot(dx, dz), V = Math.max(80, Math.hypot(w.vx, w.vz)), beginner = skill.soft < 1;
    const behind = dx * ux + dz * uz, over = beginner ? 380 : 230;      // m ahead of us along its way
    if (behind > 500 && r < 4200) { chase(w, c.pos, { g: beginner ? 5 : 6.5, kt: clamp(c.kt + (r - 1300) * 0.06, 300, 560), low: beginner ? 260 : 150, tau: 1.2 }, dt); if (w.y - c.pos.y > over + 400 && r > 1500) T.out.lever = Math.min(T.out.lever, 1); return; }
    // the place behind it, where it will be when we get there
    const go = clamp(r / (behind > 0 ? Math.max(60, V - v) : V + v), 0, 60), back = behind > 0 ? 900 : 1600, px = c.pos.x + c.vel.x * go - ux * back, pz = c.pos.z + c.vel.z * go - uz * back, d = Math.hypot(px - w.x, pz - w.z);
    wing(w, { hdg: bearing(w.x, w.z, px, pz), gamma: clamp(Math.atan2(c.pos.y + over + clamp((r - 4000) * 0.2, 0, 1600) - w.y, Math.max(d, 2500)) / D, -16, 14), kt: behind > 0 && r > 3000 ? 600 : 430, low: beginner ? 260 : 160, bank: 75, g: 6.5 }, dt);
    if (behind > 0 && r > 3500) T.out.lever = 1;
  };
  // much slower than we are: close by once, then a circle round it, down to a height one dares
  P.more.shadow = (T, w, o, dt) => {
    const { st, wing, clamp, bearing, skill } = T, C = w.sys?.combat, s = C?.shadow; if (!s) return false; const c = s.unit.craft, dx = c.pos.x - w.x, dz = c.pos.z - w.z, r = Math.hypot(dx, dz), beginner = skill.soft < 1, R = beginner ? 1900 : 1400, S = st.shadow ||= { side: 1 };
    const floor = w.ground(w.x, w.z) + (beginner ? 450 : 300);
    if (!s.known) { const go = clamp(r / Math.max(60, Math.hypot(w.vx, w.vz)), 0, 40), side = 160; const px = c.pos.x + c.vel.x * go, pz = c.pos.z + c.vel.z * go, L = Math.hypot(px - w.x, pz - w.z) || 1; wing(w, { hdg: bearing(w.x, w.z, px - (pz - w.z) / L * side, pz + (px - w.x) / L * side), alt: Math.max(floor, c.pos.y + 60), kt: r > 5000 ? 330 : 240, low: 250, bank: 60 }, dt); return; }
    const a = bearing(c.pos.x, c.pos.z, w.x, w.z), h = a + 90 - clamp((R - r) / (R * 0.5) * 50, -85, 60); void S;
    wing(w, { hdg: h, alt: Math.max(floor, c.pos.y + 250), kt: beginner ? 260 : 235, low: 220, bank: 65, tau: 1.6, g: 5 }, dt);
  };

  // ---- commemorative flights: over the point along the line, wings level; to the second where a time is given
  const heliCat = (T) => T.category === 'helicopter';
  P.more.pass = (T, w, o, dt) => {
    const { st, clamp, wrap, dir, bearing, wing, heli, route, follow, radius, near } = T, d = o.def, V = Math.max(30, Math.hypot(w.vx, w.vz)), y = (d.hmin + d.hmax) / 2 + st.off[1] * (d.hmax - d.hmin) * 0.25, h = d.hdg, [nx, nz] = dir(h);
    const ahead = -((w.x - d.x) * nx + (w.z - d.z) * nz), side = (w.z - d.z) * nx - (w.x - d.x) * nz, kt0 = w.startKt ?? (heliCat(T) ? 110 : 300);
    if (heliCat(T)) {
      if (ahead < -150) st.round = true; if (ahead > 1500) st.round = false;
      if (st.round) { T.goTo(w, { x: d.x - nx * 2200, y, z: d.z - nz * 2200 }, { kt: kt0 }, dt); return; }
      const v = kt0 * T.KT, back = clamp(-(side - st.off[0] * d.half * 0.4) * 0.05, -0.4, 0.4); heli(w, { vx: (nx - nz * back) * v, vz: (nz + nx * back) * v, alt: y, low: 25 }, dt); return;
    }
    // the way: through the ring that shows the line, along the line, over the point; again from far out when it did not count
    const line = (m, up = 0) => ({ x: d.x - nx * m - nz * st.off[0] * d.half * 0.4, z: d.z - nz * m + nx * st.off[0] * d.half * 0.4, h, y: y + up }), n = o.gates?.length || 0;
    if (!st.way || st.way.s > st.wayEnd + V * 1.5 || Math.abs(st.way.off) > V * 5) {
      const legs = []; if (st.way) { st.missed = (st.missed || 0) + 1; legs.push(line(9000)); } else if ((o.index || 0) < n) for (const g of o.gates.slice(o.index || 0)) legs.push({ x: g.x, z: g.z, h: g.nx == null ? h : bearing(0, 0, g.nx, g.nz), y: g.y }); else if (Math.abs(side) > 400 && ahead > 4500) legs.push(line(ahead * 0.5));
      legs.push(line(Math.min(2500, Math.max(300, ahead * 0.4))), line(0), line(-V * 14)); st.way = route(w, legs, radius(kt0, skill(T) ? 60 : 45)); st.wayEnd = st.way.marks[legs.length - 2];
    }
    let kt = kt0; if (d.due != null) { const left = d.due - w.rt.debug().t, go = st.wayEnd - st.way.s; if (left > 1.5 && go > 0) kt = clamp(w.kt * go / left / V, 200, 430); }
    follow(w, st.way, { kt, low: 60, bank: 60, noAb: true }, dt); void wrap; void wing; void near;
  };
  const skill = (T) => T.skill.soft >= 1;
  P.more.depart = (T, w, o, dt) => {
    T.st.hold ??= { hdg: T.trackOf(w) }; const [dx, dz] = T.dir(T.st.hold.hdg);
    if (heliCat(T)) return T.heli(w, { vx: dx * 100 * KT, vz: dz * 100 * KT, alt: w.y + 60, low: 40, vs: 6 }, dt);
    T.wing(w, { hdg: T.st.hold.hdg, gamma: 11, kt: Math.max(280, w.startKt || 300), low: 80, bank: 20 }, dt);
  };
  P.more.rock = (T, w, o, dt) => {
    const { st, wing, near, bearing, clamp } = T, d = o.def, r = near(w, d), kt = w.startKt ?? 300, y = Math.max(d.y + 250, T.ahead(w, 6) + 160);
    if (r < d.r * 0.92 || (st.rocking && r < d.r * 1.2)) {
      st.rocking = true; st.rockT = (st.rockT || 0) + dt; const s = Math.sin(st.rockT * (skill(T) ? 2.6 : 2)); st.rockH ??= T.trackOf(w); void s;
      wing(w, { bankIs: (st.rockTo ??= -1) * 34, alt: Math.max(w.y, y - 60), kt, low: 90, snap: 1, tauG: 1 }, dt); if (w.roll * st.rockTo > (d.deg ?? 15) + 6) st.rockTo = -st.rockTo; return;
    }
    if (st.rocking) { st.rocking = false; st.away = 0; }
    wing(w, { hdg: bearing(w.x, w.z, d.x, d.z), gamma: clamp(Math.atan2(y - w.y, Math.max(1500, r * 0.6)) / D, -8, 10), kt, low: 100, bank: 55 }, dt);
  };
  // the rings of the heart: through each along its own direction, as round as they stand; from the beginning again when it was given up
  P.more.figure = (T, w, o, dt) => {
    const { st, bearing, dir } = T, i = o.index, kt = w.startKt ?? 275, V = kt * KT; if (!o.gates[i]) return T.level(w, dt);
    if (!st.way || i < st.wayFrom || Math.abs(st.way.off) > 900 || st.way.s > st.way.len - 60) {
      const legs = o.gates.slice(i).map((g) => ({ x: g.x, z: g.z, h: bearing(0, 0, g.nx, g.nz), y: g.y })), e = legs[legs.length - 1], [dx, dz] = dir(e.h); legs.push({ x: e.x + dx * V * 8, z: e.z + dz * V * 8, h: e.h, y: e.y });
      st.way = T.route(w, legs, T.radius(kt, 70)); st.wayFrom = i;
    }
    T.follow(w, st.way, { kt, low: 60, bank: 76, noAb: true }, dt);
  };
  // the formation flies the aircraft while the stick is free; a beginner cannot leave it alone
  P.more.place = (T, w, o, dt) => { const n = T.out; n.pitch = n.roll = n.yaw = 0; n.lever = null; if (!skill(T)) { n.roll = 0.35 * Math.sin(T.st.t * 0.9); n.pitch = 0.2 * Math.sin(T.st.t * 0.6); } };
  P.more.pullup = (T, w, o, dt) => {
    const top = (o.def.pitch ?? 50) + 12; T.wing(w, { bankIs: 0, gamma: Math.min(70, top), kt: 400, g: skill(T) ? 5.5 : 4, tauG: 0.5, low: null }, dt);
    if (w.pitch > top) T.out.pitch = Math.min(T.out.pitch, 0); T.out.lever = 1;
  };

  // ---- rescue with the helicopter. The crew's help: hands off the stick while the hold is on; when it is done, a push forward (or O) and away
  const helped = (T, w, o, dt, land) => {
    const crew = w.sys?.rescue?.crew, n = T.out, st = T.st; if (!crew || !w.ap) { st.apT = 0; return false; } st.apT = (st.apT || 0) + dt;
    const far = !o.hold || T.near(w, o.hold) > (o.hold.engage || 45) + 120;
    if (!crew.engaged) { if (st.apT > 1.5 && far) { T.press('autopilot', 3); st.apT = 0; } return false; }   // (his own hold, forgotten: O again)
    // away: a good pilot switches it off, a beginner pushes until it lets go
    if (far) { n.roll = n.yaw = 0; n.lever = null; st.iCol = w.lever; if (skill(T)) { n.pitch = 0; if (st.apT > 0.4) { T.press('autopilot', 3); st.apT = 0; } } else n.pitch = -1; return true; }   // (held right forward: a key tapped would start the count again)
    n.pitch = n.roll = n.yaw = 0; st.iCol = w.lever; const r = T.near(w, o.def);
    n.lever = land && r < o.def.r * 0.6 && Math.hypot(w.vx, w.vz) < 2 ? (st.tap = ((st.tap || 0) + dt) % 0.5) < (w.agl > 6 ? 0.2 : 0.1) ? Math.max(0, w.lever - 0.06) : w.lever : null;   // (taps on the lever: the hold follows it down)
    if (w.onGround) { n.lever = 0; n.brake = 0.5; } return true;
  };
  const hoverMore = (T, w, o, dt) => { if (!heliCat(T) || !w.sys?.rescue) return false; return helped(T, w, o, dt, false) ? undefined : false; };
  // too near the one on the ground: up again and down on the mark (it stands in the notes). st.beside: he comes down beside him on purpose (--do close)
  const tooNear = (T, w, o, dt) => {
    const d = o.def, st = T.st, top = Math.max(d.y, w.ground(d.x, d.z)); if (!d.man) return false;
    const up = /: kalk/.test(o.progress || '');      // (as the strip says it, not by the mission's own notes)
    if (up) { if (!st.again) T.notes.add(st.beside ? 'came down beside him, told to go up again' : 'came down too near him'); st.again = true; }
    if (st.again && w.onGround && !up) return false;
    if (st.again) { if (w.onGround || w.y < top + 6 && T.near(w, d) > 6) T.heli(w, { to: d, max: 4, alt: top + 9, hdg: w.hdg }, dt); else T.setDown(w, d, d.y, dt); return true; }
    if (!st.beside || w.onGround || T.near(w, d) > 90) return false;
    const r = T.near(d, d.man) || 1; T.setDown(w, { x: d.man.x + (d.x - d.man.x) / r * 8, z: d.man.z + (d.z - d.man.z) / r * 8 }, d.y, dt); return true;
  };
  const padMore = (T, w, o, dt) => { if (!heliCat(T) || !w.sys?.rescue) return false; if (tooNear(T, w, o, dt)) return; if (w.onGround && o.card) { T.out.pitch = T.out.roll = T.out.yaw = 0; T.out.lever = 0; T.out.brake = 0.5; T.st.iCol = 0.3; return; } return helped(T, w, o, dt, true) ? undefined : false; };
  P.more.hover = hoverMore; P.more.pad = padMore;
  const away = (T, w, o, dt) => helped(T, w, { hold: null }, dt, false);
  P.more.find = (T, w, o, dt) => {
    if (away(T, w, o, dt)) return; const { st, near, goTo } = T, d = o.def, m = d.man, r = near(w, m), y = d.y + 70, F = st.find ||= { a: 0 };
    // the smoke is seen from afar by a good pair of eyes, from close by the others: they fly rounds about the last known place first
    if (r < (skill(T) ? 1800 : 1000)) { goTo(w, { x: m.x, y, z: m.z }, { kt: 55 }, dt); return; }
    if (near(w, d) < 250) F.round = true; if (F.round) { F.a += dt * 6; const R = 350 + F.a * 0.9; goTo(w, { x: d.x + Math.sin(F.a * D) * R, y, z: d.z - Math.cos(F.a * D) * R }, { kt: 60 }, dt); } else goTo(w, { x: d.x, y, z: d.z }, { kt: 100 }, dt);
  };
  P.more.drop = (T, w, o, dt) => {
    const { heli, goTo, near, clamp } = T, R = w.sys?.rescue; if (!R?.rings) return false; if (away(T, w, o, dt)) return; const kt = skill(T) ? 42 : 58, v = kt * KT, [p0, p1, p2] = R.rings, u = R.rdir, i = R.ring;
    if (R.dropped || R.tank.dropping) { heli(w, { vx: u.x * v, vz: u.z * v, alt: p1.y + 10, low: 25 }, dt); return; }
    // lined up on the first ring he flies the whole line; then round again from its beginning
    const along = (w.x - p0.x) * u.x + (w.z - p0.z) * u.z, side = (w.x - p1.x) * u.z - (w.z - p1.z) * u.x, L = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1, all = (p2.x - p0.x) * u.x + (p2.z - p0.z) * u.z, st = T.st, fwd = w.vx * u.x + w.vz * u.z;
    if (st.line && (along > all + 90 || Math.abs(side) > 220 || along < -400)) st.line = false; void i;
    if (!st.line && along > -170 && along < L * 0.6 && Math.abs(side) < 70 && fwd > 4) st.line = true;
    if (!st.line) {
      // from beside or behind the line first to a place before the ring, then in through it
      const ready = along < -120 && Math.abs(side) < 160, q = ready ? 40 : 330, p = { x: p0.x - u.x * q, y: p0.y, z: p0.z - u.z * q }, d = near(w, p); goTo(w, p, { kt: clamp(d * 0.3, ready ? kt : 22, 85), low: 25 }, dt); return;
    }
    const drift = w.vx * u.z - w.vz * u.x, k = clamp((side + st.off[0] * (skill(T) ? 3 : 12)) * 0.022 + drift * (skill(T) ? 0.045 : 0.03), -0.5, 0.5);
    heli(w, { vx: (u.x - u.z * k) * v, vz: (u.z + u.x * k) * v, alt: along < L ? p0.y + (p1.y - p0.y) * clamp(along / L, 0, 1) : p2.y, low: 22, vs: 5 }, dt);
  };

  // ---- the alert force: up to another aircraft from behind, beside it, a sign with the wings
  const craftOf = (w, o, T) => {      // (a beginner sees it as late as he sees himself)
    const c = o.def.id ? w.sys?.air?.find(o.def.id) : null, l = T.skill.late || 0; if (!c || !l) return c;
    return { pos: { x: c.pos.x - c.vel.x * l, y: c.pos.y - c.vel.y * l, z: c.pos.z - c.vel.z * l }, vel: c.vel };
  };
  const iasK = (w) => w.kt * KT / Math.max(60, Math.hypot(w.vx, w.vy, w.vz));       // (the scale shows less than it flies over the ground, up high)
  /** To a place that moves at `v`: overtaking less the nearer it is; close by in small corrections. */
  const joinUp = (T, w, p, v, dt, { over = 150 } = {}) => {
    const { wing, clamp, bearing } = T, g = skill(T), dx = p.x - w.x, dy = p.y - w.y, dz = p.z - w.z, d = Math.hypot(dx, dz) || 1, V = Math.max(60, Math.hypot(w.vx, w.vy, w.vz));
    const k = Math.min(over / d, 1 / (g ? 9 : 12), Math.sqrt((g ? 4 : 2.6) * d) / d), wx = v.x + dx * k, wz = v.z + dz * k, vy = clamp(dy / Math.max(6, Math.min(d / 120, 30)), -45, 45) + (v.y || 0);
    wing(w, { hdg: bearing(0, 0, wx, wz), gamma: clamp(Math.asin(clamp(vy / V, -0.5, 0.5)) / D, -14, 16), kt: Math.hypot(wx, wz) / KT * iasK(w), low: 200, bank: d < 400 ? 30 : 60, tau: d < 400 ? 2.2 : 1.4, brake: true, noAb: d < 6000 }, dt);
  };
  const frame = (c) => { const v = Math.hypot(c.vel.x, c.vel.z) || 1, fx = c.vel.x / v, fz = c.vel.z / v; return { fx, fz, at: (ahead, left, up) => ({ x: c.pos.x + fx * ahead + fz * left, y: c.pos.y + up, z: c.pos.z + fz * ahead - fx * left }) }; };
  P.more['air-scramble'] = (T, w, o, dt) => { T.wing(w, { hdg: T.st.heading0 ?? w.hdg, gamma: 12, kt: 350, low: 60, bank: 20 }, dt); T.out.lever = 1; };
  P.more['air-point'] = (T, w, o, dt) => {
    const p = o.target; if (!p) return T.level(w, dt); const r = T.near(w, p), up = p.y + 60 - w.y;
    T.wing(w, { hdg: T.bearing(w.x, w.z, p.x, p.z), gamma: T.clamp(Math.atan2(up, Math.max(600, r * 0.6)) / D, -8, w.kt > 280 ? 24 : 10), kt: r > 7000 ? 520 : 380, low: 200, bank: 65 }, dt); if (up > 500) T.out.lever = 1;
  };
  // up to a height first, turned towards the one to find
  P.more['air-climb'] = (T, w, o, dt) => {
    const c = craftOf(w, o, T), up = o.def.min + 60 - w.y; T.wing(w, { hdg: c ? T.bearing(w.x, w.z, c.pos.x, c.pos.z) : T.trackOf(w), gamma: T.clamp(8 + up / 60, 10, w.kt > 260 ? 32 : 14), kt: 400, low: 150, bank: 45 }, dt); if (up > 500) T.out.lever = 1;
  };
  P.more['air-join'] = (T, w, o, dt) => { T.st.hold ??= { hdg: T.trackOf(w), alt: w.y }; T.wing(w, { ...T.st.hold, kt: 290, low: 200 }, dt); };
  const beside = (T, w, o, dt) => {
    const c = craftOf(w, o, T), { st, clamp } = T; if (!c) return T.level(w, dt);
    const F = frame(c), d = Math.hypot(c.pos.x - w.x, c.pos.z - w.z), L = o.def.left || [200, 300], A = o.def.ahead || [0, 0], U = o.def.up || [0, 20], mid = (a, i) => (a[0] + a[1]) / 2 + st.off[i] * (a[1] - a[0]) * 0.22;
    // from behind and wide first, never through it; then into the place
    const back = o.def.type === 'air-find' ? 500 : clamp(d - 700, 0, 900);
    joinUp(T, w, F.at((back ? -back : 0) + (back ? 0 : mid(A, 0)), mid(L, 1), mid(U, 2)), c.vel, dt);
    if (d > 9000) T.out.lever = 1;
  };
  P.more['air-find'] = beside; P.more['air-place'] = beside; P.more['air-stay'] = beside;
  // home: turned towards the base; with `land` on over the field, wheels up
  P.more['air-home'] = (T, w, o, dt) => {
    const h = o.target; if (!h) return T.level(w, dt); const d = Math.hypot(h.x - w.x, h.z - w.z);
    T.wing(w, { hdg: T.bearing(w.x, w.z, h.x, h.z), gamma: T.clamp(Math.atan2(h.y + 100 - w.y, Math.max(1500, d * 0.8)) / D, -9, 10), kt: d > 15000 ? 450 : 330, low: 250, bank: 50 }, dt);
  };
  P.more['air-rock'] = (T, w, o, dt) => {
    const c = craftOf(w, o, T), { st } = T; if (!c) return T.level(w, dt);
    const F = frame(c), l = o.def.follow ? 420 : 130, ahead = (w.x - c.pos.x) * F.fx + (w.z - c.pos.z) * F.fz, R = st.rockAt === o ? st.rk : (st.rockAt = o, st.rk = { to: 1 });
    if (!o.asked && ahead > -40 && Math.hypot(w.x - c.pos.x, w.z - c.pos.z) < 950) {
      // the stick from side to side, a little longer towards the way it flies
      const lean = T.clamp(T.wrap(T.bearing(0, 0, c.vel.x, c.vel.z) - T.trackOf(w)) * 1.2, -6, 6);
      if ((w.roll - lean) * R.to > 17) R.to = -R.to;
      T.wing(w, { bankIs: R.to * 24 + lean, alt: c.pos.y + 30, kt: Math.hypot(c.vel.x, c.vel.z) / KT * iasK(w), low: 200 }, dt); T.out.roll = R.to * (skill(T) ? 0.5 : 0.42); return;
    }
    joinUp(T, w, F.at(90, l, 30), c.vel, dt);
  };
  P.more['air-lead'] = (T, w, o, dt) => {
    const c = craftOf(w, o, T), p = o.target, r = T.near(w, p), gap = c ? Math.hypot(c.pos.x - w.x, c.pos.z - w.z) : 0, k = iasK(w), v = c ? Math.hypot(c.vel.x, c.vel.z) / KT : 250;
    T.wing(w, { hdg: T.bearing(w.x, w.z, p.x, p.z), gamma: T.clamp(Math.atan2(p.y - w.y, Math.max(1500, r)) / D, -5, 5), kt: (gap > (skill(T) ? 1500 : 2400) ? v - 18 : v + 12) * k, low: 200, bank: 24, tau: 2.5, noAb: true, brake: true }, dt);
  };
  P.more['air-overfly'] = (T, w, o, dt) => {
    const e = o.e; if (!e) return T.level(w, dt); if (!w.gearDown && w.kt < 290) T.press('gear', 3);
    const along = (w.x - e.x) * e.dx + (w.z - e.z) * e.dz, V = Math.max(60, Math.hypot(w.vx, w.vz)), late = along > (e.length || 3000), q = late ? -7000 : along + Math.max(1400, V * 12);
    T.wing(w, { hdg: T.bearing(w.x, w.z, e.x + e.dx * q, e.z + e.dz * q), alt: e.elevation + (along < -3000 ? 260 : 170), kt: w.gearDown ? 220 : 240, low: 90, bank: 28, tau: 2, noAb: true, brake: true }, dt);
  };
  P.more['air-break'] = (T, w, o, dt) => { const h = T.st.brk?.o === o ? T.st.brk.h : (T.st.brk = { o, h: (T.trackOf(w) + 260) % 360 }).h; T.wing(w, { hdg: h, gamma: 9, kt: 340, low: 200, bank: 65 }, dt); };
  // the tanker's own pilot flies the approach while the stick is left alone
  P.more['air-fuel'] = (T, w, o, dt) => { const { st, out } = T, y = w.sys?.air?.tanker; st.nextSlip = st.t + 5; if (!y?.trip) return T.level(w, dt); st.hold = null; out.pitch = out.roll = out.yaw = 0; out.lever = null; };
  P.more['air-duty'] = (T, w, o, dt) => {
    const c = o.cur, { st } = T; if (!c) return T.level(w, dt); if (st.duty !== c) { st.duty = c; st.hold = null; st.way = null; }
    const f = P.more[c.def.type]; if (f) return f(T, w, c, dt); if (c.def.type === 'altitude') return void T.climb(w, c, dt); T.notes?.add(`unknown objective ${c.def.type}`); T.level(w, dt);
  };
  void G;
}
