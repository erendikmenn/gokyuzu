// The other aircraft of the missions (src/missions/systems/air/): they stay inside their types' limits, fly smoothly, keep
// formation the way people do, and fly the same way every time. Run: node tests/missions-air.test.mjs
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { Quaternion, Vector3 } from 'three';
import { createAir, touches, TYPES } from '../src/missions/systems/air/index.js';
import { G, density, soundSpeed, thrustOf } from '../src/missions/systems/air/craft.js';
import { level, wing, slotOf, circle, route, gentle, geometry, takeoff, land } from '../src/missions/systems/air/pilots.js';
import { createFleet, filesOf, withoutMissiles, DIR, PAINTS } from '../src/missions/systems/air/fleet.js';
import { KT, wrap180 } from '../src/missions/util.js';

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  [${detail}]` : ''}`); };
const fly = (air, s, each = null, hz = 60) => { for (let i = 0; i < Math.round(s * hz); i++) { air.step(1 / hz); if (each) each(i / hz); } };
const n1 = (v) => v.toFixed(1);
{ // what counts as a collision: the airliner's own shape, not a ball round it (heading east: ahead is +x, its left -z)
  const c = { T: TYPES.a320neo, hdg: 90, pos: new Vector3(0, 5000, 0) }, hit = (ahead, left, up, o = c) => { const p = { T: TYPES.f16, pos: new Vector3(ahead, 5000 + up, -left) }; return touches(o, p, p.pos.distanceTo(o.pos)); };
  check('a collision: nose, tail, both wings, fin', hit(20, 0, 0) && hit(-20, 0, 0) && hit(-3, 14, 1) && hit(-4, -17, -1) && hit(-15, 0, 7) && hit(0, 0, 4));
  check('no collision: 9 m above or below the middle, beside the nose, 25 m off the wing, ahead of the wing tip', !hit(0, 0, 9) && !hit(0, 0, -9) && !hit(16, 12, 0) && !hit(0, 43, 0) && !hit(12, 16, 0) && !hit(15, 0, 7));
  const w = { T: TYPES.f16, hdg: 90, pos: c.pos }; check('two fighters: wing tips two metres apart do not touch', !hit(0, 12, 0, w) && hit(-1, 7, 0, w) && hit(8, 1, 0, w));
}
/** Largest change of the turning speed (deg/s per step) and of the acceleration (m/s² per step) of a craft while `run` flies it. */
function smooth(c) {
  const q = new Quaternion().copy(c.quat), w = new Vector3(), was = new Vector3(), a = c.acc.clone(), d = new Quaternion();
  const r = { turn: 0, acc: 0, first: true, each() {
    d.copy(q).invert().multiply(c.quat); q.copy(c.quat);
    if (d.w < 0) { d.x = -d.x; d.y = -d.y; d.z = -d.z; }
    w.set(d.x, d.y, d.z).multiplyScalar(2 * 60 * 57.2958);
    if (!r.first) r.turn = Math.max(r.turn, w.distanceTo(was));
    r.first = false; was.copy(w);
    r.acc = Math.max(r.acc, a.distanceTo(c.acc)); a.copy(c.acc);
  } };
  return r;
}

// ------------------------------------------------------------------------------------------ every type, on its own
for (const [type, T] of Object.entries(TYPES)) {
  const air = createAir(), alt = T.bank && T.kt === 440 ? 10000 : type === 'cruise' ? 300 : 3000;
  const c = air.spawn({ type, x: 0, y: alt, z: 0, hdg: 40, kt: T.kt, brain: level({ hdg: 40, alt, kt: T.kt }) }), s = smooth(c);
  fly(air, 60, s.each);
  check(`${type}: holds height, speed and heading without its burner`, Math.abs(c.pos.y - alt) < 1 && Math.abs(c.kt - T.kt) < 1 && Math.abs(wrap180(c.hdg - 40)) < 0.2 && !c.burner && c.throttle < 0.95, `lever ${c.throttle.toFixed(2)}, nose ${n1(c.pitch)}°`);
  let over = 0, bank = 0, roll = 0, off = 0, g = 0;
  c.brain = level({ hdg: 130, alt, kt: T.kt });
  fly(air, 150, () => { s.each(); over = Math.max(over, wrap180(c.hdg - 130)); bank = Math.max(bank, Math.abs(c.roll)); roll = Math.max(roll, Math.abs(c.p) * 57.3); off = Math.max(off, Math.abs(c.pos.y - alt)); g = Math.max(g, c.g); });
  check(`${type}: turns 90° onto its heading inside its limits`, Math.abs(wrap180(c.hdg - 130)) < 1 && over < 2 && off < 12 && g <= T.g + 0.01 && roll <= T.roll + 0.5 && (!T.bank || bank < T.bank + 1), `bank ${n1(bank)}°, ${g.toFixed(2)} g, ${n1(roll)}°/s, ${n1(off)} m`);
  let top = -1e9, slow = 1e9;
  const stall = Math.sqrt(2 * T.mass * G / (density(alt + 1000) * T.S * T.clmax)) / KT;
  c.brain = level({ hdg: 130, alt: alt + 1000, kt: T.kt });
  fly(air, 260, () => { s.each(); top = Math.max(top, c.pos.y); slow = Math.min(slow, c.kt); });
  check(`${type}: climbs 1000 m, levels off, never near the stall`, Math.abs(c.pos.y - alt - 1000) < 5 && top < alt + 1000 + (T.bank ? 15 : 60) && slow > stall * 1.12, `over ${n1(top - alt - 1000)} m, slowest ${n1(slow)} kt, stall ${n1(stall)} kt`);
  check(`${type}: nothing jumps`, s.turn < (type === 'cruise' ? 5 : T.bank ? 3 : 13) && s.acc < (T.bank ? 1 : 3), `turning ${s.turn.toFixed(2)}°/s, ${s.acc.toFixed(2)} m/s² in one step`);
}

// ------------------------------------------------------------------------------------------ published figures
{
  const T = TYPES.f16, y = 4572, v = 0.9 * soundSpeed(y), qS = 0.5 * density(y) * v * v * T.S;
  const n = Math.sqrt((thrustOf(T, true, y, 0.9) / qS - T.cd0) / T.k) * qS / (T.mass * G);
  check('F-16: about 6.5 g sustained at Mach 0.9, 15,000 ft', n > 5.8 && n < 7.4, n.toFixed(2));
  const air = createAir(), c = air.spawn({ type: 'f16', x: 0, y, z: 0, hdg: 0, kt: v / KT });
  let best = 0, was = 0;
  c.brain = (k) => { k.want.hdg = k.hdg + 100; k.want.alt = y; k.want.kt = 700; k.want.g = 9; };
  fly(air, 40, () => { best = Math.max(best, wrap180(c.hdg - was) * 60); was = c.hdg; });
  check('F-16: a hard turn peaks near 24°/s and costs its speed', best > 19 && best < 27 && c.kt < 440, `${n1(best)}°/s, ${n1(c.kt)} kt after 40 s`);
  const t = createAir(), a = t.spawn({ type: 'f16', x: 0, y: 300, z: 0, hdg: 0, kt: 450 });
  a.brain = (k) => { k.want.hdg = 0; k.want.alt = 12000; k.want.kt = 520; k.want.climb = 60; };
  let at = 0; fly(t, 120, (s) => { if (!at && a.pos.y > 9144) at = s; });
  check('F-16: 30,000 ft in about a minute with the burner', at > 35 && at < 85, `${n1(at)} s`);
}

// ------------------------------------------------------------------------------------------ formation
const pack = (form, count, kt = 400) => {
  const air = createAir(), L = air.spawn({ id: 'L', type: 'f16', x: 0, y: 3000, z: 0, hdg: 0, kt, brain: gentle(level({ hdg: 0, alt: 3000, kt })) });
  const W = Array.from({ length: count }, (_, i) => { const s = slotOf(form, i, L, L); return air.spawn({ id: `W${i}`, type: 'f16', x: s.right, y: 3000 + s.up, z: s.back, hdg: 0, kt, brain: wing(L, s) }); });
  return { air, L, W };
};
const nearest = (all) => { let d = Infinity; for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) d = Math.min(d, all[i].pos.distanceTo(all[j].pos)); return d; };
for (const form of ['fingertip', 'echelon-right', 'echelon-left', 'route', 'trail']) {
  const { air, L, W } = pack(form, 3), close = form !== 'route' && form !== 'trail';
  let still = 0, turn = 0, near = Infinity;
  fly(air, 15);
  const s = smooth(W[1]);
  let shake = 0; const aw = W[1].acc.clone(), a0 = new Vector3();
  fly(air, 20, () => { s.each(); for (const w of W) still = Math.max(still, w.brain.gap); shake = Math.max(shake, a0.copy(W[1].acc).sub(L.acc).length()); });
  L.brain = gentle(level({ hdg: 90, alt: 3400, kt: 420 }));
  fly(air, 60, () => { s.each(); near = Math.min(near, nearest(air.crafts)); for (const w of W) turn = Math.max(turn, w.brain.gap); });
  const after = Math.max(...W.map((w) => w.brain.gap));
  check(`${form}: three hold their places, straight and through a climbing turn`, still < (close ? 1 : 3.5) && turn < (close ? 9 : 16) && after < (close ? 1.2 : 4), `straight ${n1(still)} m, turn ${n1(turn)} m, after ${n1(after)} m`);
  check(`${form}: small, soft corrections; nobody comes near another`, shake < 1.2 && s.turn < 6 && near > (close ? 10 : 25), `${shake.toFixed(2)} m/s², ${s.turn.toFixed(2)}°/s in a step, nearest ${n1(near)} m`);
}
{
  const { air, L } = pack('fingertip', 0, 350), w = air.spawn({ type: 'f16', x: 2500, y: 2600, z: 3000, hdg: 20, kt: 380, brain: wing(L, slotOf('fingertip', 1, L, L)) });
  let near = Infinity, t = 0;
  fly(air, 140, (s) => { near = Math.min(near, w.pos.distanceTo(L.pos)); if (!t && w.brain.gap < 3) t = s; });
  check('joining from 4 km: there in a minute and a half, without overshooting into him', t > 20 && t < 100 && near > 11 && w.brain.gap < 1.2, `${n1(t)} s, nearest ${n1(near)} m`);
  let jump = 0; const p = w.pos.clone();
  w.brain.set(slotOf('fingertip', 0, L, L));
  fly(air, 40, () => { jump = Math.max(jump, Math.abs(w.pos.distanceTo(p) - w.vel.length() / 60)); p.copy(w.pos); });
  check('sent to the other wing he crosses over smoothly', w.brain.gap < 1.5 && jump < 0.05, `${n1(w.brain.gap)} m`);
}
{   // the leader rolls right round: the wingman waits level instead of following through the roll
  const { air, L, W } = pack('fingertip', 1);
  fly(air, 10);
  L.brain = (c) => { const w = c.want; w.hdg = 0; w.alt = 3000; w.kt = 400; w.rate = 200; w.bank = Math.min(360, (c.t - 10) * 180); };
  let lean = 0; fly(air, 12, () => { lean = Math.max(lean, Math.abs(W[0].roll)); });
  check('a leader who rolls does not throw his wingman about', lean < 75 && W[0].brain.gap < 2, `${n1(lean)}°, then ${n1(W[0].brain.gap)} m`);
}

// ------------------------------------------------------------------------------------------ the same flight every time, at any frame rate
{
  const run = (hz) => {
    const { air, L, W } = pack('fingertip', 2);
    fly(air, 5, null, hz); L.brain = gentle(level({ hdg: 60, alt: 2800, kt: 380 })); fly(air, 30, null, hz);
    return [L, ...W].map((c) => c.pos.clone());
  };
  const a = run(60), b = run(60), c = run(30), d = run(144);
  check('the same mission flies the same way', a.every((p, i) => p.equals(b[i])));
  check('30, 60 and 144 pictures a second: the same place within 5 m after 35 s', a.every((p, i) => p.distanceTo(c[i]) < 5 && p.distanceTo(d[i]) < 5), a.map((p, i) => `${n1(p.distanceTo(c[i]))}/${n1(p.distanceTo(d[i]))}`).join(' '));
}

// ------------------------------------------------------------------------------------------ the ground, the wind, points, circles, falling
{
  const hill = (x, z) => 200 + 1300 * Math.exp(-(((z + 11000) / 3500) ** 2)), air = createAir({ groundAt: hill });
  const c = air.spawn({ type: 'f16', x: 0, y: 600, z: 0, hdg: 0, kt: 420, brain: level({ hdg: 0, alt: 600, kt: 420 }) });
  let low = Infinity; fly(air, 110, () => { low = Math.min(low, c.pos.y - hill(c.pos.x, c.pos.z)); });
  check('a mountain in the way is flown over', low > 60 && Math.abs(c.pos.y - 600) < 30, `${n1(low)} m`);
  const p = air.spawn({ type: 'f16', x: 0, y: 3000, z: 0, hdg: 180, kt: 420, brain: (k) => { k.want = { x: 9000, y: 4000, z: -9000, kt: 450, g: 6 }; } });
  let d = Infinity; fly(air, 80, () => { d = Math.min(d, Math.hypot(p.pos.x - 9000, p.pos.y - 4000, p.pos.z + 9000)); });
  check('a plain object as want: flown to the point', d < 40, `${n1(d)} m`);
}
// out of a steep dive, upside down as often as not: whatever it was asked for, and however gently, it is level again above the sea
{
  let low = 1e9, worst = '', gmax = 0, n = 0, late = 0;
  for (const type of ['f16', 'f4']) for (const kt of [300, 420, 540]) for (const down of [45, 65, 80]) for (const turned of [0, 90, 180]) for (const [name, ask] of [
    ['a heading and a height, at 3 g', (w) => { w.hdg = 120; w.alt = 4200; w.g = 3; }], ['the same, softly', (w) => { w.hdg = 300; w.alt = 1500; w.g = 2; w.hand = 0.5; }],
    ['a point at sea level', (w, c) => { w.x = c.pos.x + 900; w.y = 50; w.z = c.pos.z; }], ['rocking its wings', (w, c) => { w.hdg = 0; w.alt = 2000; w.g = 3; w.bank = 45 * Math.sin(c.t * 2.2); }]]) {
    const air = createAir({ groundAt: () => 0 }), c = air.spawn({ id: 'x', type, x: 0, y: 5200, z: 0, hdg: 40, kt }), V = kt * KT, d = down * Math.PI / 180, a = turned * Math.PI / 180;
    c.va.set(V * Math.cos(d), -V * Math.sin(d), 0); c.up.set(Math.sin(d) * Math.cos(a), Math.cos(d) * Math.cos(a), Math.sin(a)); c.derive();
    c.brain = (x) => { const w = x.want; w.x = w.y = w.z = w.at = w.g = null; w.bank = 0; w.hand = 1; w.kt = kt; ask(w, x); };
    let lo = 1e9, t = 0; for (let k = 0; k < 60 * 60; k++) { air.step(1 / 60); lo = Math.min(lo, c.pos.y); gmax = Math.max(gmax, c.g / c.T.g); if (c.pos.y < 0) break; if (c.va.y < -0.1 * V) t = k / 60; }
    n++; late = Math.max(late, t); if (lo < low) { low = lo; worst = `${type} ${kt} kt, ${down}° down, ${turned}° over, ${name}`; }
  }
  check('out of any dive in time, whatever it was asked for', low > 40 && gmax <= 1.01, `${n} dives, lowest ${Math.round(low)} m: ${worst}; ${(gmax * 100).toFixed(0)}% of its g`);
  const air = createAir({ groundAt: () => 0 }), c = air.spawn({ type: 'f16', x: 0, y: 1300, z: 0, hdg: 90, kt: 420 }), V = 420 * KT, d = 65 * Math.PI / 180;
  c.va.set(V * Math.cos(d), -V * Math.sin(d), 0); c.up.set(Math.sin(d), Math.cos(d), 0); c.derive();
  c.brain = (x) => { x.want = { hdg: 120, alt: 4200, kt: 420, g: 3 }; };
  let lo = 1e9, saved = 0; for (let k = 0; k < 60 * 60; k++) { air.step(1 / 60); if (c.save) saved++; if (!(c.pos.y >= lo)) lo = c.pos.y; }
  check('the same with a plain object as want', saved > 0 && lo > 40 && Math.abs(c.pos.y - 4200) < 50, `${saved} steps of pulling out, lowest ${Math.round(lo)} m, then ${Math.round(c.pos.y)} m`);
}
{
  const air = createAir({ wind: { x: 12, z: 0 } }), c = air.spawn({ type: 'a320neo', x: 0, y: 3000, z: 0, hdg: 0, kt: 250, brain: level({ hdg: 0, alt: 3000, kt: 250 }) });
  fly(air, 60);
  check('the wind carries everybody', Math.abs(c.vel.x - 12 * 30 ** (1 / 7)) < 0.2 && Math.abs(c.kt - 250) < 0.5 && c.pos.x > 1000);
  const o = air.spawn({ type: 'a320neo', x: 8000, y: 3000, z: 0, hdg: 0, kt: 250, brain: circle({ x: 0, z: 0, r: 8000, dir: 'left', alt: 3000, kt: 250 }) });
  let lo = Infinity, hi = 0; fly(air, 420, (t) => { if (t > 60) { const r = Math.hypot(o.pos.x, o.pos.z); lo = Math.min(lo, r); hi = Math.max(hi, r); } });
  check('round a point in the wind', lo > 6800 && hi < 9200, `${n1(lo)}–${n1(hi)} m`);
  const r = route([{ x: 0, z: -9000 }, { x: 9000, z: -9000, alt: 2000 }, { x: 9000, z: 0 }], { alt: 3000, kt: 300 });
  const a = air.spawn({ type: 'b737', x: 0, y: 3000, z: 0, hdg: 0, kt: 300, brain: r });
  fly(air, 260); check('from point to point, and on', r.done && a.pos.z > 0, `leg ${r.leg()}`);
}
{
  const air = createAir({ groundAt: () => 100 }), c = air.spawn({ type: 'f16', x: 0, y: 2500, z: 0, hdg: 0, kt: 420 }), o = { range: 0, off: 0, aspect: 0, closure: 0 };
  const b = air.spawn({ type: 'f16', x: 0, y: 2500, z: -1000, hdg: 0, kt: 400 });
  geometry(c, b, o);
  check('geometry: a kilometre ahead, tail towards us, closing', Math.abs(o.range - 1000) < 1 && o.off < 5 && o.aspect < 5 && Math.abs(o.closure - 20 * KT) < 0.5);
  air.hit(c); let t = 0; fly(air, 90, (s) => { if (c.visible) t = s; });
  check('hit: it falls and is gone', !c.alive && !c.visible && !air.crafts.includes(c) && t > 8 && t < 60 && b.alive, `${n1(t)} s`);
  air.clear(); check('cleared', !air.crafts.length);
}

// ------------------------------------------------------------------------------------------ cost: eight aircraft
{
  const { air } = pack('fingertip', 3), more = pack('route', 3);
  for (const c of more.air.crafts) air.crafts.push(c);
  fly(air, 20);
  globalThis.gc?.();
  const m0 = process.memoryUsage().heapUsed; let ms = Infinity;
  for (let i = 0; i < 10; i++) { const t0 = performance.now(); fly(air, 10); ms = Math.min(ms, (performance.now() - t0) / 600); }      // (the best tenth: other tests run beside this one)
  const kb = (process.memoryUsage().heapUsed - m0) / 6000 / 1024;
  check('eight aircraft: a small part of a millisecond per frame', ms < 0.2, `${(ms * 1000).toFixed(0)} µs`);
  if (globalThis.gc) check('nothing but a few numbers of memory per frame', kb < 0.6, `${(kb * 1024).toFixed(0)} B`);
}
// ------------------------------------------------------------------------------------------ on and off the ground
{
  const air = createAir({ groundAt: () => 100 }), c = air.spawn({ type: 'f16', x: 0, z: 0, hdg: 0, ground: 100 }); let off = null;
  c.brain = takeoff((k) => k.t > 2, level({ hdg: 0, alt: 1500, kt: 300 }), { hdg: 0 });
  fly(air, 40, (s) => { if (!off && !c.rolling) off = { t: s, d: -c.pos.z, kt: c.kt }; });
  check('take-off: off after a few hundred metres, wheels in, climbing', off && off.d > 250 && off.d < 900 && off.kt > 130 && off.kt < 185 && c.gear === 0 && c.pos.y > 900, off && `${n1(off.t)} s, ${n1(off.d)} m, ${n1(off.kt)} kt`);
  for (const type of ['a320neo', 'prop', 'f16']) {
    const l = air.spawn({ type, x: 400, z: 12000, y: 900, hdg: 0, kt: 220, brain: land({ x: 0, z: 0, hdg: 0, y: 100 }) }); let td = null;
    fly(air, 270, () => { if (!td && l.rolling) td = { at: -l.pos.z, off: l.pos.x, sink: l.sink, kt: l.kt }; });
    check(`landing (${type}): on the line, in the touchdown zone, softly, to a stop`, td && td.at > 200 && td.at < 900 && Math.abs(td.off) < 3 && td.sink < 2 && l.kt < 1 && -l.pos.z < 3000, td && `${n1(td.at)} m in, ${n1(td.sink)} m/s, stopped at ${n1(-l.pos.z)} m`);
    air.remove(l);
  }
}

// ------------------------------------------------------------------------------------------ how they are drawn
{
  const geo = () => new THREE.BoxGeometry(1, 1, 1), asked = [];
  const loader = { async loadGLTF(url) {
    asked.push(url); const scene = new THREE.Group(), paint = /-/.test(url.split('/').pop());
    for (const n of paint ? ['paint'] : ['body', 'far', 'gear']) { const m = new THREE.Mesh(geo(), new THREE.MeshStandardMaterial({ map: paint ? new THREE.Texture() : null })); m.name = n; scene.add(m); }
    return { scene };
  } };
  const list = [{ type: 'f16', paint: 'tr', n: 3 }, { type: 'f16', paint: 'gr', n: 2 }, { type: 'f4', n: 1 }, { type: 'prop', n: 1 }, { type: 'a320neo', n: 1 }], cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 1e5);
  const air = createAir({ groundAt: () => 0 });
  air.fleet = await createFleet({ scene: new THREE.Scene(), loader, quality: { deviceClass: 'desktop' }, night: false, smoke: false }, list);
  check('a file is asked for once', asked.length === new Set(asked).size && filesOf(list).every((f) => asked.includes(DIR + f)) && asked.length === filesOf(list).length, `${asked.length} files`);
  let k = 0; const flown = list.flatMap(({ type, paint, n }) => Array.from({ length: n }, () => air.spawn({ type, paint, x: 551615 + 40 * k++, y: 3000, z: -10750 - 60 * k, hdg: 30, kt: 260, brain: level({ hdg: 30, alt: 3000, kt: 260 }) })));
  const frame = () => { air.step(1 / 60); cam.position.set(551615, 3010, -10700); cam.updateMatrixWorld(); air.fleet.update(1 / 60, air.crafts, cam, flown[0].pos, 1080); };
  frame();
  const g = air.fleet.groups.find((x) => x.key === 'f16-tr'), m = new THREE.Matrix4(), at = new THREE.Vector3();
  g.near.getMatrixAt(1, m); m.premultiply(air.fleet.root.matrix); at.setFromMatrixPosition(m);
  check('three aircraft of a paint in one draw, each in its place', g.near.count === 3 && at.distanceTo(flown[1].pos) < 0.05 && g.far.count === 0 && !g.far.visible);
  { // a light beside us covers the same part of the screen however coarse the picture is drawn, and grows with the zoom
    const L = air.fleet.root.children.find((x) => x.isPoints), u = L.material.uniforms.uPx, at = (h, zoom = 1) => { cam.zoom = zoom; cam.updateProjectionMatrix(); L.onBeforeRender({ getDrawingBufferSize: (v) => v.set(h * 1.6, h) }, null, cam); return u.value / h; };
    const full = at(1080), half = at(540), near = at(1080, 2); at(1080);
    check('their lights are measured in the pixels the picture has', Math.abs(full - 0.5 / Math.tan(Math.PI / 6)) < 1e-9 && Math.abs(half - full) < 1e-9 && Math.abs(near - 2 * full) < 1e-9, [full, half, near].join(' '));
  }
  { // at night the sky, the city and our own lights fall on whoever is beside us: the patch of the standard shader still fits, and every aircraft has it
    const dark = await createFleet({ scene: new THREE.Scene(), loader, quality: { deviceClass: 'desktop' }, night: true, smoke: false }, [{ type: 'prop', n: 1 }]), mat = dark.groups[0].near.material, sh = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    mat.onBeforeCompile(sh); check('at night the one beside us is not black', sh.uniforms.uOurs.value > 0.05 && sh.uniforms.uNightSky.value.z > 0.05 && /uNightGround[^]*\* \( uOurs \*/.test(sh.fragmentShader) && mat.customProgramCacheKey() === 'air-lamp' && g.near.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile); dark.dispose();
  }
  { // wing 0.8–4.6 m, launcher 4.594–4.762, missile 4.751–4.878 with a fin on its inner side 4.685–4.774
    const parts = [[0.8, 4.6], [4.594, 4.762], [4.751, 4.878], [4.685, 4.774], [-4.6, -0.8], [-4.762, -4.594], [-4.878, -4.751], [-4.774, -4.685]], pos = [], idx = [];
    parts.forEach(([a, b], i) => { pos.push(a, i, 0, b, i, 0, b, i, 1); idx.push(3 * i, 3 * i + 1, 3 * i + 2); });
    const whole = new THREE.BufferGeometry(); whole.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); whole.setIndex(idx);
    const g = withoutMissiles(whole, { from: 4.65, past: 4.77 }), left = [...new Set([...g.index.array].map((i) => Math.floor(i / 3)))];
    check('a commemorative flight flies without missiles: wing and empty launcher stay, on both sides; the shared model is as it was', left.join() === '0,1,4,5' && whole.index.count === 24 && g.attributes.position === whole.attributes.position, left.join());
  }
  let threw = ''; try { air.spawn({ type: 'f16', paint: 'us', x: 0, y: 1000, z: 0, hdg: 0 }); } catch (e) { threw = e.message; }
  check('no aircraft in a paint that does not exist', /paint/.test(threw), threw);
  for (let i = 0; i < 1200; i++) frame();
  globalThis.gc?.(); const m0 = process.memoryUsage().heapUsed; let us = Infinity;
  for (let k = 0; k < 10; k++) { const t0 = performance.now(); for (let i = 0; i < 600; i++) frame(); us = Math.min(us, (performance.now() - t0) / 0.6); }
  const b = (process.memoryUsage().heapUsed - m0) / 6000;
  check('eight aircraft flown and laid out: a small part of a millisecond', us < 200, `${us.toFixed(0)} µs`);
  if (globalThis.gc) check('nothing but a few numbers of memory per frame (drawing)', b < 800, `${b.toFixed(0)} B`);
  const missing = Object.entries(PAINTS).flatMap(([type, P]) => Object.keys(P).flatMap((paint) => [...filesOf([{ type, paint }]), ...filesOf([{ type, paint }], true)])).filter((f) => !existsSync(new URL('../' + DIR + f, import.meta.url)));
  if (existsSync(new URL('../' + DIR, import.meta.url))) check('every paint has its files', !missing.length, missing.join(' '));
}
{ // the view beside another aircraft: as little as needed, never past its limit, back again, no step in it
  const { turnFor, createGaze } = await import('../src/missions/systems/air/gaze.js'), D = 180 / Math.PI, half = 45.7 / D;
  const seen = (a, l, y) => Math.abs(Math.atan2(l + 22 * Math.sin(y), a + 22 * Math.cos(y)) - y) * D;
  check('ahead: the view stays ahead', turnFor(400, 60, 22, half) === 0 && turnFor(400, -60, 22, half) === 0);
  let y = turnFor(50, -100, 22, half); check('beside, on the right: inside the picture, the way ahead too', y < 0 && y * D > -45 && seen(50, -100, y) < 28, `${(y * D).toFixed(0)}°`);
  y = turnFor(0, 135, 22, half); check('level with its wing: inside the picture', y * D <= 60 && seen(0, 135, y) < 40, `${(y * D).toFixed(0)}°`);
  y = turnFor(-90, -130, 22, half, 115 / D); check('behind our wing while they answer: inside the picture', y * D > -115 && seen(-90, -130, y) < 30, `${(y * D).toFixed(0)}°`);
  y = turnFor(0, -90, 22, half, 60 / D, 0.38); check('a phone: clear of the buttons at the side', seen(0, -90, y) < 32, `${(y * D).toFixed(0)}°, ${seen(0, -90, y).toFixed(0)}° from the middle`);
  y = turnFor(50, -100, 22, 15 / D); check('a phone held upright: inside the picture', seen(50, -100, y) < 14, `${(y * D).toFixed(0)}°`);
  const rig = { mode: 'chase', y: 0, glance(v) { this.y = v; } }, g = createGaze(rig, { fov: 60, aspect: 16 / 9 }), p = { pos: new THREE.Vector3(), hdg: 90 }, c = { visible: true, pos: new THREE.Vector3(50, 0, 100) };
  let most = 0, was = 0; const run = (s, on) => { for (let i = 0; i < s * 60; i++) { if (on) g.on(c); g.update(1 / 60, p); most = Math.max(most, Math.abs(rig.y - was)); was = rig.y; } };
  run(5, true); const there = rig.y; run(8, false);
  check('it turns there gently and comes back', there * D < -25 && rig.y === 0 && most * 60 < 1.11, `${(there * D).toFixed(0)}°, ${(most * 60).toFixed(2)} rad/s`);
  g.on(c); rig.mode = 'tower'; run(2, true); check('not in the other views', rig.y === 0); rig.mode = 'chase'; run(1, true); g.clear(); check('a new attempt looks ahead', rig.y === 0);
  // (heading 090: far behind the right wing) from the seat no further round than the glass goes; the camera behind us may
  c.pos.set(-90, 0, 90); const far = (mode) => { rig.mode = mode; g.clear(); for (let i = 0; i < 480; i++) { g.on(c, true); g.update(1 / 60, p); } return rig.y * D; };
  const seat = far('cockpit'), outside = far('chase'); check('the seat: never into the canopy frame', seat < -70 && seat > -75.5 && outside < seat - 2, `${seat.toFixed(0)}°, from outside ${outside.toFixed(0)}°`);
}
{ // the wings are rocked: the navigation lights flash with them, at irregular intervals, and stay on afterwards (ICAO Annex 2, table 2.1)
  const { create } = await import('../src/missions/systems/air/index.js'), log = []; let t = 0;
  const f = { position: new THREE.Vector3(0, 3000, 0), velocity: new THREE.Vector3(0, 0, -130), quaternion: new THREE.Quaternion(), heading: 0 }, st = { x: 0, z: 0, altitude: 3000, heading: 0, speed: 130 };
  const air = create({ mission: { aircraft: 'f16', air: { cast: [] } }, env: { groundAt: () => 0, sys: {} }, flight: () => f, state: { rig: { darkNav: (off) => log.push(off) } }, camera: {}, plan: { start: st } });
  air.reset(st); const fly = (s, on) => { log.length = 0; for (let i = 0; i < s * 60; i++) { t += 1 / 60; if (on) air.blink(t); air.update(1 / 60, { x: 0, y: 3000, z: 0, agl: 3000, onGround: false }, 'run'); } return log.slice(); };
  const spans = (l) => l.reduce((a, x, i) => { if (!i || x !== l[i - 1]) a.push(0); a[a.length - 1]++; return a; }, []);
  const rock = fly(12, true), dark = rock.filter(Boolean).length / rock.length, S = spans(rock);
  check('rocking the wings: the lights flash, irregularly', dark > 0.2 && dark < 0.6 && S.length > 12 && Math.max(...S.slice(1, -1)) > 1.8 * Math.min(...S.slice(1, -1)), `${Math.round(dark * 100)} % dark, ${S.length} changes in 12 s`);
  check('… and burn steadily before and after', fly(2, false).every((x) => !x)); air.blink(1.3); air.reset(st); check('… a new attempt begins with them on', log.at(-1) === false);
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
