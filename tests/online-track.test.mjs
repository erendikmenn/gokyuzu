// The online record and the path drawn from it (src/online/protocol.js, track.js).   Run: node tests/online-track.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';
import { AIRCRAFT, FLAG, MODES, RECORD, SEND_HZ, isTarget, readState, writeState } from '../src/online/protocol.js';
import { createTrack, DELAY_MAX, DELAY_MIN } from '../src/online/track.js';

assert.deepEqual(AIRCRAFT, AIRCRAFT_IDS, 'every aircraft of the game may fly online');
assert.deepEqual(MODES.filter((mode) => isTarget({ mode })), ['unarmed', 'armed'], 'a ghost is no target');

// ---- the record: what goes in comes out, within what the picture can show
const view = new DataView(new ArrayBuffer(RECORD + 3));
const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -2.1, 1.3));
const s = { slot: 5, epoch: 300, flags: FLAG.nav | FLAG.away, t: 71234.5678, pos: { x: -412345.678, y: 11999.994, z: 87654.321 }, vel: { x: -612.4, y: 33.3, z: 240.1 }, quat: q, gear: 0.5, burner: 1, throttle: 0.6, rotor: 1.02 };
writeState(view, 3, s);
const r = readState(view, 3);
assert.equal(r.slot, 5); assert.equal(r.epoch, 300 & 255); assert.equal(r.flags, s.flags);
assert.ok(Math.abs(r.t - s.t) < 1e-4);
for (const k of ['x', 'y', 'z']) { assert.ok(Math.abs(r.pos[k] - s.pos[k]) <= 0.0051); assert.ok(Math.abs(r.vel[k] - s.vel[k]) < 0.02); }
assert.ok(new THREE.Quaternion().copy(r.quat).angleTo(q) < 1e-3);
assert.ok(Math.abs(r.gear - 0.5) < 0.01 && r.burner === 1 && Math.abs(r.throttle - 0.6) < 0.04 && Math.abs(r.rotor - 1.02) < 0.01);
writeState(view, 0, { ...s, pos: { x: NaN, y: 0, z: Infinity }, vel: { x: NaN, y: 0, z: 0 } });
assert.ok(Number.isFinite(readState(view, 0).pos.x) && Number.isFinite(readState(view, 0).pos.z), 'never NaN on the wire');

// ---- a fighter in a hard turn, over lines from good to bad: how far the picture is from where it was, `delay` ago
let seed = 1; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const V = 240, W = 0.3, R = V / W;
const truth = (t) => ({ pos: new THREE.Vector3(R * Math.cos(W * t), 1000 + 20 * Math.sin(t / 2), R * Math.sin(W * t)), vel: new THREE.Vector3(-V * Math.sin(W * t), 10 * Math.cos(t / 2), V * Math.cos(W * t)), quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -W * t) });
function fly({ lag, jitter, loss, secs = 40, ordered = false, gap = null, way = null }) {
  const track = createTrack(), packets = [], v = new DataView(new ArrayBuffer(RECORD)); let free = 0; track.way = way;
  for (let i = 0; i < secs * SEND_HZ; i++) {
    const t = i / SEND_HZ; let at = t + lag + random() * jitter;
    if (gap && t > gap[0] && t < gap[1]) continue;
    if (random() < loss) { if (!ordered) continue; at += 0.2 + lag; }        // (TCP: sent again, and everything behind it waits)
    if (ordered) free = at = Math.max(at, free);
    writeState(v, 0, { slot: 1, epoch: 0, flags: 0, t, ...truth(t), gear: 0, burner: 0, throttle: 0, rotor: 0 });
    packets.push([at, readState(v, 0)]);
  }
  packets.sort((a, b) => a[0] - b[0]);
  const out = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }, off = [], jumps = []; let last = null;
  for (let now = 0; now < secs; now += 1 / 60) {
    while (packets.length && packets[0][0] <= now) { const [at, p] = packets.shift(); track.push(p, at); }
    if (!track.sample(now, out) || now < 5) continue;
    // against the nearest moment of the true path (what is shown is late on purpose, by how much is measured apart)
    let best = Infinity, behind = 0;
    for (let d = 0; d < 1.2; d += 0.0005) { const e = truth(now - d).pos.distanceTo(out.pos); if (e < best) { best = e; behind = d; } }
    off.push(best); jumps.push(last ? Math.abs(out.pos.distanceTo(last) - V / 60) : 0); last = out.pos.clone();
    fly.behind = behind;
  }
  const at = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
  return { p99: at(off, 0.99), step99: at(jumps, 0.99), worst: Math.max(...jumps), delay: track.delay, behind: fly.behind, track, out };
}
const good = fly({ lag: 0.002, jitter: 0.003, loss: 0 });
assert.ok(good.p99 < 0.1 && good.step99 < 0.3, `home network: ${good.p99.toFixed(3)} m off, ${good.step99.toFixed(3)} m a frame`);
assert.ok(good.delay >= DELAY_MIN && good.delay < 0.04, 'a good line waits little');
// told how long the line takes, it is drawn where it is now: in Istanbul, across the country, and on a line that stops and catches up
for (const [name, line, late, off] of [['5 ms', { lag: 0.005, jitter: 0.003, loss: 0 }, 0.004, 0.3], ['20 ms', { lag: 0.02, jitter: 0.005, loss: 0 }, 0.006, 0.8], ['stops', { lag: 0.02, jitter: 0.01, loss: 0.02, ordered: true }, 0.2, 3]]) {
  const x = fly({ ...line, way: line.lag });
  assert.ok(x.behind <= late && x.p99 < off && x.step99 < 0.4, `${name}: ${x.behind.toFixed(4)} s behind, ${x.p99.toFixed(2)} m off, ${x.step99.toFixed(2)} m a frame`);
  assert.ok(Math.abs(x.track.behind - x.behind) < 0.01, `it knows how late it is: ${x.track.behind}`);
}
const far = fly({ lag: 0.05, jitter: 0.02, loss: 0.02 });
assert.ok(far.p99 < 0.3 && far.behind < 0.2, `100 ms there and back, 2 % lost: ${far.p99.toFixed(3)} m off, ${far.behind.toFixed(3)} s behind`);
const bad = fly({ lag: 0.05, jitter: 0.03, loss: 0.05 });
assert.ok(bad.p99 < 0.3, `5 % lost: ${bad.p99.toFixed(3)} m off`);
const tcp = fly({ lag: 0.05, jitter: 0.01, loss: 0.02, ordered: true });
assert.ok(tcp.delay <= DELAY_MAX && tcp.worst < 1, `a line that stops and catches up: ${tcp.worst.toFixed(1)} m at worst in a frame, delay ${tcp.delay.toFixed(2)}`);
console.log('track:', Object.entries({ good, far, bad, tcp }).map(([k, x]) => `${k} ${x.p99.toFixed(2)} m off, ${Math.round(x.behind * 1000)} ms behind, step ${x.step99.toFixed(2)}/${x.worst.toFixed(2)} m`).join(' | '));

// ---- nothing comes any more: weak, lost, and there again
const cut = fly({ lag: 0.02, jitter: 0, loss: 0, secs: 12, gap: [8, 100] });
assert.equal(cut.track.link, 'lost'); assert.ok(Number.isFinite(cut.out.pos.x));
const back = fly({ lag: 0.02, jitter: 0, loss: 0, secs: 20, gap: [8, 14] });
assert.equal(back.track.link, 'live'); assert.ok(back.p99 >= 0 && truth(20 - 1 / 60 - back.behind).pos.distanceTo(back.out.pos) < 1);

// ---- a new start somewhere else is there at once; a page loaded again (its clock starts over) is taken as new
const t2 = createTrack(), pose = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() };
const rec = (epoch, t, x, flags = 0) => ({ slot: 0, epoch, flags, t, pos: { x, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 } });
t2.push(rec(1, 100, 0), 1); t2.push(rec(1, 100.03, 0), 1.03);
t2.push(rec(2, 100.06, 5000), 1.06); t2.sample(1.07, pose); assert.equal(pose.pos.x, 5000);
t2.push(rec(1, 100.09, 1), 1.07); t2.sample(1.08, pose); assert.equal(pose.pos.x, 5000, 'a late record of the start before');
t2.push(rec(2, 3, 9000), 1.1); t2.sample(1.12, pose); assert.equal(pose.pos.x, 9000);
t2.push(rec(2, 3.03, 9000, FLAG.away), 1.13); t2.sample(60, pose); assert.equal(t2.link, 'live', 'a paused player is not a lost one');

// ---- this page was hidden for a minute while records went on coming, a little later than before: right again at the first frame
const t3 = createTrack();
for (let i = 0; i < 30 * 70; i++) { const t = i / 30, late = t > 5 ? 0.03 : 0; t3.push({ ...rec(1, t, 200 * t), vel: { x: 200, y: 0, z: 0 } }, t + late); if (t < 5) t3.sample(t + 0.01, pose); }
t3.sample(70, pose); assert.ok(70 - pose.pos.x / 200 > 0.05 && 70 - pose.pos.x / 200 < 0.12, `${70 - pose.pos.x / 200} s behind`);

// ---- the sender's page was hidden for eight seconds, or its frames hitch: seen where it is, never far ahead or flying back
const { createSendClock } = await import('../src/online/track.js');
function sender(frames) {
  const clock = createSendClock(), track = createTrack(); let x = 0, epoch = 0, sent = -1, worst = 0, back = 0, was = null; const packets = [];
  let now = 0;
  for (const passed of frames) {
    const dt = Math.min(passed, 0.1);
    if (passed > 1) track.push({ ...rec(epoch, clock.t + 0.001, x, FLAG.away) }, now + 0.02);      // (the page's last word)
    for (let k = 1; k < passed * 60; k++) { track.sample(now + k / 60, pose); if (was !== null) back = Math.min(back, pose.pos.x - was); was = pose.pos.x; worst = Math.max(worst, pose.pos.x - x); }
    now += passed; x += 250 * dt;
    if (clock.step(dt, now, false)) { epoch++; sent = -1; }
    if (now - sent > 0.029) { sent = now; track.push({ ...rec(epoch, clock.t, x), vel: { x: 250, y: 0, z: 0 } }, now + 0.001); }
    track.sample(now + 0.002, pose); if (was !== null) back = Math.min(back, pose.pos.x - was); was = pose.pos.x; worst = Math.max(worst, pose.pos.x - x);
  }
  return { worst, back };
}
const even = Array(600).fill(1 / 60), away = sender([...even, 8, ...even]), hitches = sender([...even, ...Array.from({ length: 12 }, () => [0.2, ...Array(40).fill(1 / 60)]).flat(), ...even]);
assert.ok(away.worst < 5 && away.back > -5, `hidden for 8 s: ${away.worst.toFixed(1)} m ahead, ${away.back.toFixed(1)} m back`);
assert.ok(hitches.worst < 50 && hitches.back > -5, `twelve hitches: ${hitches.worst.toFixed(1)} m ahead, ${hitches.back.toFixed(1)} m back`);
console.log('sender:', JSON.stringify({ away, hitches }));
// ---- one slow picture at the sender, told how long the line takes: drawn ahead for a moment at most, not for eight seconds
for (const [what, slow] of [['150 ms', [0.15]], ['190 ms', [0.19]], ['six of 130 ms', Array.from({ length: 6 }, () => [0.13, ...Array(300).fill(1 / 60)]).flat()], ['five of 110 ms', Array.from({ length: 5 }, () => [0.11, ...Array(60).fill(1 / 60)]).flat()]]) {
  const clock = createSendClock(), track = createTrack(); let now = 0, x = 0, epoch = 0, hitch = 0, worst = 0; track.way = 0.01;
  for (const passed of [...Array(600).fill(1 / 60), ...slow, ...Array(600).fill(1 / 60)]) {
    const dt = Math.min(passed, 0.1); now += passed; x += 250 * dt; if (passed > 0.1) hitch = now;
    if (clock.step(dt, now, false)) epoch++;
    track.push({ ...rec(epoch, clock.t, x), vel: { x: 250, y: 0, z: 0 } }, now + 0.01); track.sample(now + 0.011, pose);
    if (now > 5 && now - hitch > 2) worst = Math.max(worst, Math.abs(pose.pos.x - x - 250 * 0.011));
  }
  assert.ok(worst < 1, `${what}: ${worst.toFixed(1)} m off two seconds later`);
}
// ---- this page stood still for a moment and then read all that had piled up: no bad line, drawn where it is right after
for (const first of ['records', 'picture']) for (const stop of [0.4, 0.8]) {
  const track = createTrack(); track.way = 0.01; let off = 0, held = [];
  for (let i = 0; i < 60 * 16; i++) {
    const now = i / 60, still = now > 10 && now < 10 + stop, r = { ...rec(1, now - 0.01, 250 * (now - 0.01)), vel: { x: 250, y: 0, z: 0 } };
    if (still) { held.push(r); continue; }
    if (first === 'picture') track.sample(now, pose);
    for (const q of [...held, r]) track.push(q, now + 0.001); held = [];
    track.sample(now + 0.002, pose); if (now > 11.5) off = Math.max(off, Math.abs(pose.pos.x - 250 * (now + 0.002)));
  }
  assert.ok(off < 1, `${stop} s, ${first} first: ${off.toFixed(1)} m off`);
}
// ---- a friend comes back over a slower line, a faster one: what the old one was like does not draw them ahead
for (const [before, after] of [[0.01, 0.07], [0.07, 0.01]]) {
  const track = createTrack(); let ahead = 0, off = 0; track.way = before;
  for (let i = 0; i < 60 * 20; i++) {
    const t = i / 60, now = t + (t < 10 ? before : after); if (i === 600) track.again(); if (i === 660) track.way = after;
    track.push({ ...rec(1, t, 250 * t), count: i & 255, vel: { x: 250, y: 0, z: 0 } }, now); track.sample(now + 0.001, pose);
    const d = pose.pos.x - 250 * (now + 0.001); if (t > 5) ahead = Math.max(ahead, d); if (t > 16) off = Math.max(off, Math.abs(d));
  }
  assert.ok(ahead < 1 && off < 1, `${before} → ${after} s: ${ahead.toFixed(1)} m ahead at the worst, ${off.toFixed(1)} m off at the end`); assert.equal(track.missed, 0);
}
{ const track = createTrack(); for (let i = 0; i < 600; i++) if (i % 10) track.push({ ...rec(1, i / 60, 0), count: i & 255 }, i / 60); assert.ok(Math.abs(track.missed / (track.came + track.missed) - 0.1) < 0.01, 'what never came is counted'); }
// ---- past the last record: it goes on turning for a second and flying for three; a paused or crashed one stands
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), fresh = () => ({ pos: V3(), vel: V3(), quat: new THREE.Quaternion() });
function heard({ secs = 3, hz = SEND_HZ, flags = 0, last = flags, state, epoch = 1 }) {      // (its newest record and what comes `on` seconds after it)
  const track = createTrack(); let t = 0, n = 0;
  for (; n < secs * hz; n++) { t = n / hz; track.push({ slot: 0, epoch, flags: n > secs * hz - 2 ? last : flags, gear: 0, burner: 0, throttle: 0, rotor: 0, t, ...state(t) }, t + 0.001); track.sample(t + 0.001, pose); }
  return { track, t, on: (s) => { const o = fresh(); track.sample(t + 0.001 + s, o); return o; } };
}
{
  const h = heard({ state: truth }), d = h.track.delay, o = h.on(0.6), e = truth(h.t + 0.6 - d);
  assert.ok(o.pos.distanceTo(e.pos) < 2 && o.quat.angleTo(e.quat) < 0.02, `0.6 s of silence in a turn: ${o.pos.distanceTo(e.pos).toFixed(1)} m, ${o.quat.angleTo(e.quat).toFixed(3)} rad off`);
  assert.equal(h.track.link, 'live'); h.on(1.2); assert.equal(h.track.link, 'weak', 'a second of silence shows');
  const end = h.on(4), later = h.on(20); assert.equal(h.track.link, 'lost');
  assert.ok(end.pos.distanceTo(later.pos) < 1e-6, 'after three seconds it goes no further');
  assert.ok(end.pos.distanceTo(truth(h.t).pos) < 3.1 * V);
  for (const last of [FLAG.away, FLAG.crashed]) {
    const g = heard({ state: (t) => ({ pos: V3(200 * t, 0, 0), vel: V3(200, 0, 0), quat: new THREE.Quaternion() }), last }), at = 200 * g.t;
    assert.ok(Math.abs(g.on(2).pos.x - at) < 0.01, 'paused, or in the ground: it stands');
  }
}
// ---- a roll through all of 360°, sent with either sign of the quaternion (the same attitude): the short way, also while it is guessed
{
  const W2 = 4, roll = (t) => { const q = new THREE.Quaternion().setFromAxisAngle(V3(0, 0, -1), W2 * t); if (Math.floor(t * SEND_HZ) % 2) q.set(-q.x, -q.y, -q.z, -q.w); return { pos: V3(0, 0, -200 * t), vel: V3(0, 0, -200), quat: q }; };
  for (const secs of [2, 2 + 1 / SEND_HZ]) {
    const h = heard({ state: roll, secs }), o = h.on(0.4);
    assert.ok(o.quat.angleTo(roll(h.t + 0.4 - h.track.delay).quat) < 0.05, `${o.quat.angleTo(roll(h.t + 0.4 - h.track.delay).quat).toFixed(2)} rad off`);
  }
}
// ---- a record that says otherwise than what was guessed: the difference fades, in place and in attitude
{
  const h = heard({ state: (t) => ({ pos: V3(200 * t, 0, 0), vel: V3(200, 0, 0), quat: new THREE.Quaternion() }) }), was = h.on(0.5), t = h.t + 0.5, tilt = new THREE.Quaternion().setFromAxisAngle(UP, 0.5);
  h.track.push({ slot: 0, epoch: 1, flags: 0, t, pos: V3(200 * t, 40, 0), vel: V3(200, 0, 0), quat: tilt }, t + 0.001);
  const now = h.on(0.501); assert.ok(now.pos.distanceTo(was.pos) < 8 && now.quat.angleTo(was.quat) < 0.1, `a jump of ${now.pos.distanceTo(was.pos).toFixed(1)} m, ${now.quat.angleTo(was.quat).toFixed(2)} rad`);
  for (let i = 1; i < 60; i++) { h.track.push({ slot: 0, epoch: 1, flags: 0, t: t + i / 30, pos: V3(200 * (t + i / 30), 40, 0), vel: V3(200, 0, 0), quat: tilt }, t + i / 30 + 0.001); h.on(0.501 + i / 30); }
  const o = h.on(2.47); assert.ok(Math.abs(o.pos.y - 40) < 0.1 && o.quat.angleTo(tilt) < 0.01, 'and is gone after a second or two');
}
// ---- a new start in the air (the sender's frame hitched, or it was put somewhere near): it flies on, it does not stop in the air
{
  const track = createTrack(), v0 = 250, speeds = []; let was = null;
  for (let i = 0; i < 60 * 20; i++) {
    const now = i / 60;
    if (i % 2 === 0) track.push({ slot: 0, epoch: Math.floor(now / 3), flags: 0, t: now, pos: V3(v0 * now, 0, 0), vel: V3(v0, 0, 0), quat: new THREE.Quaternion() }, now + 0.002);
    track.sample(now + 0.004, pose);
    if (now > 2 && was !== null) speeds.push((pose.pos.x - was) * 60); was = pose.pos.x;
  }
  assert.ok(Math.min(...speeds) > 0.8 * v0 && Math.max(...speeds) < 1.2 * v0, `a new start every 3 s: ${Math.min(...speeds).toFixed(0)} to ${Math.max(...speeds).toFixed(0)} m/s, flown at ${v0}`);
}
// ---- the sender's clock goes on in a pause (or its records from after it would be older than the one that said so)
{
  const c = createSendClock(); c.step(0.016, 10, false); const t = c.t;
  for (let i = 1; i <= 100; i++) assert.equal(c.step(0, 10 + i / 10, true), false, 'a pause is no lost time');
  assert.ok(Math.abs(c.t - t - 10) < 1e-6);
}
console.log('online-track ok');
