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
function fly({ lag, jitter, loss, secs = 40, ordered = false, gap = null }) {
  const track = createTrack(), packets = [], v = new DataView(new ArrayBuffer(RECORD)); let free = 0;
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
    for (let d = 0; d < 1.2; d += 0.002) { const e = truth(now - d).pos.distanceTo(out.pos); if (e < best) { best = e; behind = d; } }
    off.push(best); jumps.push(last ? Math.abs(out.pos.distanceTo(last) - V / 60) : 0); last = out.pos.clone();
    fly.behind = behind;
  }
  const at = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
  return { p99: at(off, 0.99), step99: at(jumps, 0.99), worst: Math.max(...jumps), delay: track.delay, behind: fly.behind, track, out };
}
const good = fly({ lag: 0.002, jitter: 0.003, loss: 0 });
assert.ok(good.p99 < 0.1 && good.step99 < 0.3, `home network: ${good.p99.toFixed(3)} m off, ${good.step99.toFixed(3)} m a frame`);
assert.ok(good.delay >= DELAY_MIN && good.delay < 0.075, 'a good line waits little');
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
console.log('online-track ok');
