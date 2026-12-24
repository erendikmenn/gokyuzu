// The people and things of missions 28-31: who waits where, how the winchman goes down and comes up with somebody, how a
// stretcher reaches the cabin door. The objectives (objectives.js, winch.js) say how far each of it is.
import * as THREE from 'three';
import { createPuffs } from './fx.js';
import { createPerson } from './people.js';
import * as P from './props.js';
import { HOIST, WALK } from './winch.js';
import { DOOR, STAND, createWay, wayTo, along } from './way.js';
import { rng, clamp } from '../../util.js';

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export function createPeopleView(o, mats) {
  const { sys, spec, env, scene, state, quality, touch, world } = o, S = spec.scene, light = touch || quality.id === 'low', wind = sys.wind, r = rng(41);
  const site = new THREE.Vector3(S.x, S.y, S.z), group = new THREE.Group(); group.name = 'rescue_site';
  const mesh = (g, mat = mats.body, cast = true) => { const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m; };
  const put = (m, x, y, z, a = 0) => { m.position.set(x, y, z); m.rotation.y = a; group.add(m); return m; };
  const blown = P.windCloth(), blow = blown.userData.uBlow.value;           // (tent and parachute: they move in the wind and under the rotor)
  const cast = [], person = (name) => { const p = createPerson(name, mats.body); p.at.castShadow = quality.shadows !== false; cast.push(p); return p; };
  const face = (dx, dz) => Math.atan2(-dx, -dz);                        // rotation.y that looks along (dx, dz)
  const far = [];                                                       // what casts a shadow from further away
  const upd = [];                                                       // what moves on every frame
  const things_ = [], stand = (m) => { things_.push(m); return m; };     // what stands on the ground: put on it again as it comes finer

  // ---- the crew on the aircraft (in its own axes)
  const craft = new THREE.Group(); craft.name = 'rescue_craft';
  const hoist = S.kind === 'sea' || S.kind === 'peak', arm = hoist ? mesh(P.hoistGeometry(HOIST)) : null;
  if (arm) craft.add(arm);
  const operator = person('operator'); operator.at.position.set(0.72, DOOR.floor, hoist ? -0.45 : 0.35); operator.at.rotation.y = -Math.PI / 2; craft.add(operator.at);
  const winchman = hoist ? person('winchman') : null, cable = hoist ? new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x2b2d2e })) : null, hook = hoist ? mesh(P.hookGeometry()) : null;
  if (hoist) craft.add(winchman.at, cable, hook);

  // ---- the one they came for, and his things
  const SIDE = S.kind === 'sea' ? 1.9 : 0.8, DOORWAY = face(SIDE, 0.35);                  // how far beside him the winchman comes down; the raft's door looks there
  let man = null, raft = null, chute = null, smoke = null, stretcher = null, empty = null, straps = null, folk = [], medics = [], crowd = null, chimneys = null;
  const orange = (at, dy, n0) => createPuffs({ n: light ? 22 : n0, life: 11, rise: 22, quick: light ? 0 : 0.3, s0: 1.0, s1: light ? 7 : 6, near: 4, lean: 0.55, dense: 0.8, seed: 13, wind, from: [0.95, 0.17, 0.012], to: [0.90, 0.23, 0.045] }, (i, v) => v.set(at.x + (r() - 0.5) * 0.3, dy + 0.2, at.z + (r() - 0.5) * 0.3, burning ? 1 : 0));
  let burning = true;
  if (S.kind === 'sea') {
    raft = put(mesh(P.raftGeometry()), 0, 0, 0, DOORWAY);
    man = person('swimmer'); group.add(man.at);
    const W = Math.hypot(wind.x, wind.z) || 1; smoke = orange({ x: wind.x / W * 2.6, z: wind.z / W * 2.6 }, 0.2, 44);   // (floating in the lee of the raft: it does not hide him)
  } else if (S.kind === 'peak') {
    man = person('climber'); group.add(man.at);
    stretcher = mesh(P.stretcherGeometry()); stretcher.name = 'stretcher'; empty = mesh(P.stretcherGeometry(false)); empty.name = 'stretcher_empty'; straps = mesh(P.bridleGeometry(), mats.cloth, false); craft.add(stretcher, empty, straps);
    stand(put(mesh(P.campGeometry(), blown), 6.5, 0, 4.5, 0.7));
  } else if (S.kind === 'plain') {
    man = person('pilot'); group.add(man.at);
    chute = stand(put(mesh(P.chuteGeometry(), blown), -14, 0, 7, 0.4));
    const f = stand(put(mesh(P.flareGeometry()), -4, 0, -3)); smoke = orange(f.position, 0.2, 44);
    bearers('winchman'); empty = mesh(P.stretcherGeometry(false)); empty.name = 'stretcher_empty'; crowd.add(empty);
  } else if (S.kind === 'village') {
    bearers('medic'); folk = [person('villager'), person('villager2'), person('villager3')]; for (const p of folk) crowd.add(p.at);
    chimneys = village();
  }
  if (smoke) group.add(smoke.mesh);
  /** Two with a stretcher. */
  function bearers(who) {
    crowd = new THREE.Group(); group.add(crowd); stretcher = mesh(P.stretcherGeometry()); stretcher.name = 'stretcher'; crowd.add(stretcher);
    medics = [person(who), person(who)]; for (const p of medics) { p.at.name = 'rescue_bearer'; crowd.add(p.at); }
  }

  // ---- the ambulance beside the pad they fly to
  const goal = o.mission.objectives.find((q) => q.type === 'deliver'), amb = new THREE.Group(), van = mesh(P.ambulanceGeometry()), blue = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: 0x3f7dff, toneMapped: false }));
  blue.position.set(0, 2.33, -0.95); amb.add(van, blue); amb.name = 'ambulance'; amb.visible = !!goal; group.add(amb);
  const nurse = person('medic'); nurse.at.position.set(1.9, 0, -1.4); amb.add(nurse.at);
  const spot = P.footShade(), spot2 = S.kind === 'peak' ? P.footShade() : null; spot.position.set(1.9, 0.03, -1.4); amb.add(spot); if (spot2) group.add(spot2);
  let placed = false;
  function park() {
    let best = 1e9, at = null;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, x = goal.x + Math.cos(a) * (goal.r + 11), z = goal.z + Math.sin(a) * (goal.r + 11), y = env.groundAt(x, z); let c = Math.abs(y - goal.y) * 2 + (world.isWater && world.isWater(x, z) ? 99 : 0);
      for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) { c += Math.abs(env.groundAt(x + dx, z + dz) - y) * 3; if (world.getObstacleHeight && world.getObstacleHeight(x + dx, z + dz) > y + 1) c += 50; }
      if (c < best) { best = c; at = [x, y, z, a]; }
    }
    amb.position.set(at[0] - site.x, at[1] - site.y, at[2] - site.z); amb.rotation.y = -at[3] + 0.5;
  }

  /** Houses round the pad: instanced, on ground that is not too steep, never where one lands. */
  function village() {
    const kinds = [0, 1, 2].map(() => []), roofs = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), used = [];
    for (let i = 0; i < 900 && used.length < (light ? 20 : 34); i++) {
      const a = r() * 6.2832, d = 62 + 210 * Math.pow(r(), 1.2), x = Math.cos(a) * d, z = Math.sin(a) * d, y = env.groundAt(site.x + x, site.z + z);
      const sl = Math.max(Math.abs(env.groundAt(site.x + x + 6, site.z + z) - env.groundAt(site.x + x - 6, site.z + z)), Math.abs(env.groundAt(site.x + x, site.z + z + 6) - env.groundAt(site.x + x, site.z + z - 6))) / 12;
      if (sl > 0.2 || used.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 17 * 17) || (world.getObstacleHeight && world.getObstacleHeight(site.x + x, site.z + z) > y + 1)) continue;
      const gx = env.groundAt(site.x + x + 6, site.z + z) - env.groundAt(site.x + x - 6, site.z + z), gz = env.groundAt(site.x + x, site.z + z + 6) - env.groundAt(site.x + x, site.z + z - 6);
      const h = { x, z, y: y - site.y, a: face(-gx || 0.01, -gz || 0.01) + (r() - 0.5) * 0.5, k: Math.floor(r() * 3) };   // (the door looks down the slope)
      used.push(h); kinds[h.k].push(h); roofs.push({ x, y: h.y + 4.9, z });
    }
    const set = (im, L) => { L.forEach((h, i) => im.setMatrixAt(i, m.compose(v.set(h.x, h.y, h.z), q.setFromAxisAngle(up, h.a), one))); im.instanceMatrix.needsUpdate = true; };
    const ims = kinds.map((L, k) => { const im = new THREE.InstancedMesh(P.houseGeometry(k), mats.body, Math.max(1, L.length)); im.count = L.length; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.name = 'village_house'; set(im, L); group.add(im); return im; });
    const stacks = used.filter((_, i) => i % 3 === 0).map((h) => ({ x: h.x + 11 * Math.cos(h.a + 1), z: h.z - 11 * Math.sin(h.a + 1), y: 0, a: h.a })), st = new THREE.InstancedMesh(P.stackGeometry(), mats.body, Math.max(1, stacks.length));
    far.push(...ims, st); st.name = 'village_stack'; st.castShadow = st.receiveShadow = true; st.frustumCulled = false; group.add(st);
    const lay = () => { for (const s of stacks) s.y = env.groundAt(site.x + s.x, site.z + s.z) - site.y; set(st, stacks); }; lay();
    // (finer ground under them as one comes near: one house a frame)
    let n = 0, moved = false;
    upd.push(() => { if (!used.length) return; const h = used[n], y = env.groundAt(site.x + h.x, site.z + h.z) - site.y; if (Math.abs(y - h.y) > 0.15) { h.y = y; moved = true; } if (++n === used.length) { n = 0; if (moved) { moved = false; ims.forEach((im, k) => set(im, kinds[k])); lay(); } } });
    const pf = createPuffs({ n: light ? 24 : 60, life: 13, rise: 24, quick: 0.15, s0: 0.9, s1: 7, near: 6, lean: 0.75, dense: 0.26, seed: 21, wind, from: [0.55, 0.56, 0.58], to: [0.74, 0.76, 0.79] }, (i, w) => { const h = roofs[i % Math.max(1, Math.min(roofs.length, 5))]; if (h) w.set(h.x, h.y, h.z, 0.9); else w.set(0, -500, 0, 0); });
    group.add(pf.mesh);
    return pf;
  }

  scene.add(group);
  group.position.copy(site);

  // ---- what happens
  const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), qi = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), qy = new THREE.Quaternion();
  const hk = { x: 0, z: 0, vx: 0, vz: 0, far: 0, on: false };                   // the hook's swing, in the world
  const team = { x: 0, z: 0, a: 0, home: { x: 0, z: 0 } };               // the group on the ground that comes aboard, from the site
  const way = createWay(), step4 = { x: 0, z: 0, a: 0 };
  let t = 0, heli = 0, boarded = false, whistle = 0, doorWant = null, was = '', seated = false, from0 = 0;
  const home = S.kind === 'village' ? (() => { const a = 2.2; return { x: Math.cos(a) * 41, z: Math.sin(a) * 41 }; })() : S.kind === 'plain' ? { x: 0, z: 0 } : { x: 0, z: 0 };
  const ground = (x, z) => env.groundAt(site.x + x, site.z + z) - site.y;
  /** A thing hanging or standing on the aircraft, given in the world and drawn in the aircraft's axes (no lag, no jitter). */
  const onCraft = (obj, x, y, z, yaw) => { v.set(x - p0.x, y - p0.y, z - p0.z).applyQuaternion(qi); obj.position.copy(v); obj.quaternion.copy(qi).multiply(qy.setFromAxisAngle(up, yaw)); };

  function doors(cur, s) {
    const f = o.flight(), vis = (f && f.visual) || {}, open = (vis.canopy || 0) > 0.5, near = cur && (cur.winch || cur.come) && Math.hypot(cur.def.x - s.x, cur.def.z - s.z) < 500 && s.gs < 40;
    const want = near ? true : s.gs > 25 ? false : null;
    if (want !== null && want !== doorWant) { doorWant = want; if (open !== want && f && f.command) f.command('canopy'); }
    return open;
  }

  /** The winchman, the cable and whoever hangs with him. */
  function lift(dt, s, wn, cur) {
    const armW = v.set(HOIST.x, HOIST.y, HOIST.z).applyQuaternion(q0).add(p0), ax = armW.x, ay = armW.y, az = armW.z, st = wn ? wn.state : 'idle', d = cur && cur.def;
    const out = st === 'down' || st === 'work' || st === 'up' || st === 'back', need = wn ? Math.max(2, wn.need) : 10, L0 = 1.0, len = out ? L0 + (wn.len / need) * (need - L0) : L0;
    winchman.at.visible = heli < 700 && st !== 'in' && !!wn; cable.visible = hook.visible = out;
    if (straps) straps.visible = stretcher.visible = empty.visible = false;
    if (!out) { hk.on = false; if (winchman.at.visible) { winchman.at.position.set(0.98, DOOR.floor - 0.03, HOIST.z); winchman.at.quaternion.setFromAxisAngle(up, -Math.PI / 2); winchman.pose('sit', t); } return; }
    if (!hk.on) { hk.on = true; hk.x = ax; hk.z = az; hk.vx = hk.vz = 0; }
    const pinned = st === 'work' ? 1 : st === 'down' ? smooth(0.86, 1, wn.len / need) : 0;
    if (dt > 0) {
      const g = 9.81 / Math.max(2, len), f = o.flight(), wx = (f.velocity ? f.velocity.x : 0), wz = (f.velocity ? f.velocity.z : 0);
      hk.vx += dt * ((ax - hk.x) * g - 0.55 * (hk.vx - wx)); hk.vz += dt * ((az - hk.z) * g - 0.55 * (hk.vz - wz));
      hk.x += hk.vx * dt; hk.z += hk.vz * dt;
      // (he flew off with the man still below: the hook comes after him, it does not jump)
      hk.far = st === 'work' ? Math.hypot(d.x - ax, d.z - az) : Math.max(0, hk.far - 14 * dt);
      const m = Math.max(Math.min(5, len * 0.35), st === 'back' ? hk.far : 0), ex = hk.x - ax, ez = hk.z - az, e = Math.hypot(ex, ez); if (e > m) { hk.x = ax + ex / e * m; hk.z = az + ez / e * m; }
    }
    // down beside him, not on his head
    const tx = d.x + SIDE, tz = d.z + 0.35, hx = hk.x + (tx - hk.x) * pinned, hz = hk.z + (tz - hk.z) * pinned;
    if (pinned > 0.98) { hk.x = hx; hk.z = hz; hk.vx = hk.vz = 0; }
    const sink = S.kind === 'sea' ? 0.95 * smooth(0.80, 1, len / need) : 0, feet = Math.max(ay - len - 1.0, d.y) - sink, gy = S.kind === 'sea' ? feet : Math.max(feet, env.groundAt(hx, hz));
    const yaw = st === 'work' ? face(d.x - hx, d.z - hz) : 0.35 * Math.sin(t * 0.6) + t * 0.10;
    onCraft(winchman.at, hx, gy, hz, yaw); winchman.pose(st === 'work' ? (S.kind === 'sea' ? 'winch' : 'work') : 'winch', t);
    const topY = gy + (st === 'work' && S.kind !== 'sea' ? 1.05 : 1.62), cy = Math.min(topY, ay - 0.25);
    // the cable: as thin as it is, but never thinner than a pixel
    v.set(HOIST.x, HOIST.y - 0.05, HOIST.z); cable.position.copy(v); w.set(hx - p0.x, cy - p0.y, hz - p0.z).applyQuaternion(qi);
    const k = Math.max(0.006, 0.0013 * o.camera.position.distanceTo(p0)), dl = w.distanceTo(v); cable.scale.set(k, dl, k);
    cable.quaternion.setFromUnitVectors(up, v.sub(w).normalize()); hook.position.copy(w); hook.quaternion.copy(qi);
    if (straps) {      // the climber's foot is broken: he comes up lying on the stretcher that came down with the winchman
      const onIt = st === 'up' || st === 'work' && wn.t > d.work * 0.55, m = onIt ? stretcher : empty, down = st === 'work', a = yaw - Math.PI / 2;
      const sx = down ? d.x + 0.1 : hx - Math.sin(yaw) * 0.42, sz = down ? d.z + 0.62 : hz - Math.cos(yaw) * 0.42;
      m.visible = true; onCraft(m, sx, down ? env.groundAt(sx, sz) + 0.12 : Math.max(gy + 0.57 - 0.4 * pinned, env.groundAt(sx, sz) + 0.12), sz, a);
      straps.visible = !down; if (!down) { straps.position.copy(m.position); straps.quaternion.copy(m.quaternion); }
      if (onIt) man.at.visible = false;
    } else if (st === 'up') { onCraft(man.at, hx - Math.sin(yaw) * 0.42, gy - 0.02, hz - Math.cos(yaw) * 0.42, yaw + Math.PI); man.pose('sling', t); if (man.at.parent !== craft) craft.add(man.at); }
  }

  /** Those who come on foot. In the village they wait with him and come; on the plain two of the crew go out for him and bring him. */
  function board(dt, s, cur, wash) {
    const b = cur && cur.come, st = b ? b.state : 'wait', hx = s.x - site.x, hz = s.z - site.z, fetch = !!(cur && cur.def.fetch), waits = st === 'wait';
    if (fetch && waits) {      // (the stretcher is put down beside him)
      const ex = hx - team.home.x, ez = hz - team.home.z, e = Math.hypot(ex, ez) || 1; team.x = team.home.x + ez / e * 0.85; team.z = team.home.z - ex / e * 0.85; team.moving = false;
      wayTo(way, team.x, team.z, hx, hz, s.hdg); sys.wayToDoor = clamp(way.len, 8, 75);
    } else if (waits && dt > 0 && b) {
      // while he comes in they keep clear of the disc; once he is low they go to where he sees them: ahead of him, never round the tail
      const low = s.agl < 26 && s.gs < 14 && Math.hypot(hx - team.home.x, hz - team.home.z) < 95; wayTo(way, team.x, team.z, hx, hz, s.hdg);
      let gx = team.home.x, gz = team.home.z;
      if (low || way.d < 17) {
        if (Math.abs(way.a) > 75) { along(way, 4, step4); gx = step4.x; gz = step4.z; }
        else { const a = (s.hdg + way.side * clamp(Math.abs(way.a), 25, 60)) * Math.PI / 180; gx = hx + Math.sin(a) * STAND; gz = hz - Math.cos(a) * STAND; }
      }
      const mx = gx - team.x, mz = gz - team.z, m = Math.hypot(mx, mz), step = Math.min(m, WALK * 1.4 * dt);
      team.moving = m > 0.6 && low; if (m > 0.6) { team.x += mx / m * step; team.z += mz / m * step; team.gone += step; if (team.moving) team.a = turn(team.a, face(mx, mz), Math.min(1, dt * 4)); }
      if (!team.moving) team.a = turn(team.a, face(hx - team.x, hz - team.z), Math.min(1, dt * 3));
      sys.wayToDoor = clamp(way.len, 8, 75);
    } else if (b && !waits && st !== 'in') {
      const D = way.p[way.n - 1], r = s.hdg * Math.PI / 180, ox = way.side * (DOOR.x + 0.4), oz = -DOOR.z, off = Math.hypot(hx + ox * Math.cos(r) + oz * Math.sin(r) - D.x, hz + ox * Math.sin(r) - oz * Math.cos(r) - D.z);
      if (b.still > 0 && off > 3) {      // he took off and came down again somewhere else: a new way from where they are (by then they have reached him)
        if (st === 'go' || st === 'pick') { team.x = way.p[0].x; team.z = way.p[0].z; }
        b.state = 'come'; wayTo(way, team.x, team.z, hx, hz, s.hdg); from0 = b.gone; b.need = b.gone + clamp(way.len, 4, 75); team.base = team.gone;
      }
      const at = b.state;
      if (at === 'go') { const k = b.gone / Math.max(0.1, b.need); along(way, (1 - k) * way.len, team); team.a += Math.PI; team.moving = b.still > 0; team.gone = team.base + k * way.len; } else if (at === 'pick') { along(way, 0, team); team.moving = false; team.base = team.gone; from0 = 0; } else {
        const k = at === 'load' ? 1 : (b.gone - from0) / Math.max(0.1, b.need - from0); along(way, k * way.len, team); team.moving = at === 'come' && b.still > 0; team.gone = team.base + k * way.len;
      }
    }
    if (waits) { team.base = team.gone; from0 = 0; }
    const y = ground(team.x, team.z), out = fetch && (st === 'go' || st === 'pick' && b.t < cur.def.fetch.work * 0.55);      // (the stretcher is still empty)
    if (fetch || S.kind === 'plain') {
      const q = st === 'pick' ? smooth(0.25, 0.55, b.t / cur.def.fetch.work) : 0, mx = team.home.x + (team.x - team.home.x) * q, mz = team.home.z + (team.z - team.home.z) * q;      // (they lift him over)
      man.at.visible = waits || out; man.at.position.set(mx, ground(mx, mz) + 0.12 * q, mz); if (!q) man.at.rotation.y = face(hx - mx, hz - mz);
      man.pose(st === 'wait' && wash < 0.3 ? 'sitwave' : 'sit', t); empty.visible = out;
      if (waits || st === 'in') { stretcher.visible = false; for (const p of medics) p.at.visible = false; return; }
      operator.at.position.x = way.side * 0.72; operator.at.rotation.y = -way.side * Math.PI / 2;
    }
    // the stretcher between two of them, along their way
    const c = Math.cos(team.a), sn = Math.sin(team.a), fx = -sn, fz = -c, load = st === 'load' ? smooth(0.1, 0.85, b.t / cur.def.load) : st === 'in' ? 1 : 0, rest = (st === 'wait' || st === 'pick') && !team.moving, h = rest ? 0.16 : 0.80;
    team.h = team.h + (h - team.h) * Math.min(1, dt * 4);
    const ix = (hx - team.x) * 0.62 * load, iz = (hz - team.z) * 0.62 * load, sy = y + team.h + load * 0.12;
    stretcher.visible = st !== 'in' && !out; stretcher.position.set(team.x + ix, sy, team.z + iz); stretcher.rotation.y = team.a + (fetch && st !== 'go' ? Math.PI : 0); if (empty) { empty.position.copy(stretcher.position); empty.rotation.y = stretcher.rotation.y; }
    for (let i = 0; i < medics.length; i++) {
      const p = medics[i], f = i ? -1.28 : 1.28; let x = team.x + fx * f, z = team.z + fz * f, a = team.a; if (st === 'pick' && !i) a += Math.PI;      // (one at each end, over him)
      if (load > 0.02) { const out = i ? 1 : -1; x = team.x + fx * (i ? -1.28 + 0.9 * load : 1.28 - 0.4 * load) + c * out * 0.75 * smooth(0, 0.25, load); z = team.z + fz * (i ? -1.28 + 0.9 * load : 1.28 - 0.4 * load) - sn * out * 0.75 * smooth(0, 0.25, load); }
      if (st === 'in') { if (i) { p.at.visible = false; continue; } team.back = Math.min(26, team.back + dt * 2.6); const ox = team.x - hx, oz = team.z - hz, e = Math.hypot(ox, oz) || 1; x = team.x + ox / e * team.back; z = team.z + oz / e * team.back; a = team.back < 26 ? face(ox, oz) : face(-ox, -oz); }
      p.at.rotation.y = p.at.visible ? turn(p.at.rotation.y, a, Math.min(1, dt * 7)) : a; p.at.visible = true; p.at.position.set(x, ground(x, z), z);
      const low = smooth(20, 15, Math.hypot(x - hx, z - hz));                                  // (the blades turn over them)
      if (st === 'in') p.pose(team.back < 26 ? 'walk' : 'hail', team.back < 26 ? p.stride(team.back) : t, 1, low);
      else if (team.moving) p.pose('carry', p.stride(team.gone), i ? 1 : -1, low); else p.pose(rest ? 'work' : 'carry', rest ? t + i * 2 : 0, i ? 1 : -1, low);
    }
    for (let i = 0; i < folk.length; i++) { const p = folk[i], a = 0.5 + i * 0.35, x = home.x * 1.12 + Math.cos(a) * 5 + i * 1.7, z = home.z * 1.12 + Math.sin(a) * 4, d = Math.hypot(hx - x, hz - z); p.at.position.set(x, ground(x, z), z); p.at.rotation.y = face(hx - x, hz - z); p.pose(d < 45 && wash > 0.3 ? 'crouch' : st === 'in' || (d > 60 && i === 0) ? 'hail' : 'stand', t + i); }
  }

  return {
    group, craft,
    /** All of it once in the picture before the start (programs and textures are ready then). */
    reset() {
      t = 0; boarded = false; seated = false; doorWant = null; was = ''; whistle = 0; hk.on = false; burning = true; placed = false;
      team.home = { x: home.x, z: home.z }; way.n = 0; team.x = home.x; team.z = home.z; team.a = 0; team.gone = team.base = 0; team.h = 0.16; team.back = 0; team.moving = false;
      if (man) { group.add(man.at); man.at.visible = true; man.at.position.set(0, 0, 0); man.at.rotation.set(0, 0, 0); }
      for (const p of medics) p.at.visible = true; if (stretcher) stretcher.visible = true;
      if (smoke) smoke.reset(true); if (chimneys) chimneys.reset(true);
      for (const p of cast) p.pose('stand', 0);
      if (goal) { park(); amb.visible = true; }
    },
    update(dt, s, phase, cur, wash) {
      const rig = state.rig && state.rig.object; if (!rig) return;
      if (craft.parent !== rig) { rig.add(craft); state.rig.crewShut = true; }      // (the rotor turns: only the cabin is opened)
      t += dt; p0.copy(rig.position); q0.copy(rig.quaternion); qi.copy(q0).invert();
      heli = Math.hypot(s.x - site.x, s.z - site.z, s.y - site.y);
      const open = doors(cur, s), warm = phase === 'brief' && t === 0, eye = o.camera ? o.camera.position.distanceTo(site) : heli, near = eye < 1000 || warm, things = heli < 3500 || warm;   // (a man is two pixels at a thousand metres)
      const shade = quality.shadows !== false; for (const p of cast) p.at.castShadow = shade && (eye < 130 || warm); nurse.at.castShadow = shade && (warm || o.camera.position.distanceTo(w.copy(site).add(amb.position)) < 130); for (const m of far) m.castShadow = shade && (eye < 450 || warm);   // (each shadow is a draw of its own)
      operator.at.visible = open || warm; if (operator.at.visible) operator.pose(cur && (cur.winch || cur.come) && s.agl < 60 ? 'lean' : 'crouch', t);
      for (const f of upd) f();
      if (chute || S.kind === 'peak') {
        const c = things_[0], ex = c.position.x + site.x - s.x, ez = c.position.z + site.z - s.z, e = Math.hypot(ex, ez) || 1, k = wash * smooth(34, 12, e) * 0.34, bx = wind.x * 0.016 + ex / e * k, bz = wind.z * 0.016 + ez / e * k, ca = Math.cos(c.rotation.y), sa = Math.sin(c.rotation.y);
        blow.set(bx * ca - bz * sa, bx * sa + bz * ca, 0.5 + 2.2 * k / 0.34, t % 600);
      }
      if (heli < 1500) for (let i = 0; i < things_.length; i++) { const p = things_[i].position; p.y = ground(p.x, p.z) - 0.04; }
      if (hoist) {
        const wn = cur && cur.winch, st = wn ? wn.state : sys.aboard ? 'in' : 'idle';
        if (wn || winchman.at.visible) lift(dt, s, wn, cur);
        if (straps && !wn) straps.visible = stretcher.visible = empty.visible = warm;
        if (warm) { winchman.at.visible = cable.visible = hook.visible = true; if (straps) straps.visible = stretcher.visible = empty.visible = true; }
        if (spot2) { spot2.visible = near && !sys.aboard && st !== 'up'; if (spot2.visible) { spot2.position.set(0, ground(0, 0) + 0.05, 0.1); spot2.quaternion.setFromUnitVectors(up, w.set(ground(-0.6, 0) - ground(0.6, 0), 1.2, ground(0, -0.6) - ground(0, 0.6)).normalize()); } }
        if (st !== 'up') {
          if (st === 'in' || sys.aboard || straps && st === 'work' && wn.t > cur.def.work * 0.55) man.at.visible = false;
          else if ((man.at.visible = near)) {
            if (man.at.parent !== group) group.add(man.at);
            const dx = s.x - site.x, dz = s.z - site.z, sea = S.kind === 'sea', bob = sea ? 0.10 * Math.sin(t * 1.25) + 0.05 * Math.sin(t * 2.1) + 0.05 * wash * Math.sin(t * 9) : 0;
            if (sea) { raft.position.set(0.25 * wash * Math.sin(t * 1.3), bob, 0.25 * wash * Math.cos(t * 1.1)); raft.rotation.set(0.05 * Math.sin(t * 1.4) + 0.05 * wash * Math.sin(t * 7), DOORWAY + 0.12 * Math.sin(t * 0.3), 0.05 * Math.cos(t * 1.1)); }
            const ry = raft ? raft.rotation.y : 0; man.at.position.set(sea ? raft.position.x - Math.sin(ry) * 1.14 : 0, sea ? bob + 0.40 : ground(0, 0), sea ? raft.position.z - Math.cos(ry) * 1.14 : 0); man.at.rotation.y = sea ? ry : turn(man.at.rotation.y, face(dx, dz), Math.min(1, dt * 2 + (warm ? 1 : 0)));
            const busy = st === 'work' || (wn && wn.len > wn.need * 0.7);
            man.pose(busy || straps || heli < 24 ? 'sit' : 'sitwave', t);             // (the climber's foot is broken, the other sits in the door of the raft)
          }
        }
      } else if (S.kind === 'plain') { if (near) board(dt, s, cur && cur.come ? cur : sys.aboard ? null : cur, wash); if (sys.aboard) man.at.visible = false; if (chute) { chute.visible = things; chute.scale.y = 1 + 0.08 * Math.sin(t * 1.7) + 0.25 * wash; } } else if (S.kind === 'village' && near) board(dt, s, cur && cur.come ? cur : sys.aboard ? IN : null, wash);
      if (raft) raft.visible = things; if (crowd) crowd.visible = near;
      if (smoke) { smoke.mesh.visible = heli < 9000 || warm; burning = !sys.aboard; if (smoke.mesh.visible) { smoke.uniforms.uWash.value.set(p0.x - site.x, p0.y + 1.6 - site.y, p0.z - site.z, wash); smoke.update(dt); } }
      if (chimneys) { chimneys.mesh.visible = heli < 5000 || warm; if (chimneys.mesh.visible) chimneys.update(dt); }
      if (goal) {
        const d = Math.hypot(s.x - goal.x, s.z - goal.z); amb.visible = d < 4000 || warm;
        if (amb.visible) { if (!placed && d < 1500) { placed = true; park(); } if (d < 1500) amb.position.y = ground(amb.position.x, amb.position.z); blue.visible = warm || (t * 2.4) % 1 < 0.5; if (d < 600) nurse.pose(wash > 0.3 && d < 60 ? 'crouch' : 'stand', t); }
      }
      if (dt > 0) sounds(dt, s, cur);
    },
  };

  function sounds(dt, s, cur) {
    const b = cur && cur.come, st = cur ? (cur.winch ? 'w' + cur.winch.state : b ? 'b' + b.state : '') : '';
    if (smoke) sys.loop('smoke-hiss', burning && heli < 160 ? 1 : 0, site);
    if (chute) sys.loop('chute-flap', heli < 120 ? 0.35 : 0, site);
    if (b) sys.loop(S.kind === 'plain' ? 'run-steps' : 'snow-steps', team.moving ? 1 : 0, w.set(site.x + team.x, s.y, site.z + team.z));
    if (st !== was) {
      if (st === 'bload') sys.play('stretcher-in');
      if (!b) { sys.loop('run-steps', 0); sys.loop('snow-steps', 0); }
      was = st;
    }
    whistle -= dt; if ((S.kind === 'peak' || S.kind === 'sea') && !sys.aboard && heli < 260 && whistle <= 0 && !(cur && cur.winch && cur.winch.state !== 'idle')) { whistle = 9; sys.play('whistle', site); }
  }
}
const IN = { come: { state: 'in', t: 0, still: 0 }, def: { load: 1 } };
