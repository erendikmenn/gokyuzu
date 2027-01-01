// The online room with eight players over lines from good to bad, without a picture: how late and how exactly the others are drawn,
// how much is sent, and what the server needs. The lines are made here (line.mjs); all of it runs on this machine.
//
//   node tools/online/measure.mjs [--secs 30] [--delay <only this one, ms>] [--jitter <ms>] [--loss <only this one, %>] [--late 1: as drawn while nobody has said how long the lines take] [--json <file>]
import http from 'node:http';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { attachOnline } from '../../infra/online/server.mjs';
import { LIMITS } from '../../infra/online/room.mjs';
import { createTrack } from '../../src/online/track.js';
import { createBot } from './bots.mjs';
import { createLine } from './line.mjs';

const at = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
if (process.argv[2] === '--server') {
  const server = http.createServer((q, r) => { if (!online.handle(q, r)) r.writeHead(404).end(); }), online = attachOnline(server, { limits: { ...LIMITS, roomsPerIp: 1000, entryBurst: 1000 } }), steps = [], tick = online.rooms.tick;
  online.rooms.tick = () => { const t = performance.now(); tick(); steps.push(performance.now() - t); };
  let cpu = process.cpuUsage(), since = performance.now();
  process.on('message', () => { const c = process.cpuUsage(cpu), n = performance.now(); process.send({ step95: at(steps, 0.95), stepMax: Math.max(...steps), cpu: (c.user + c.system) / 10 / (n - since) }); steps.length = 0; cpu = process.cpuUsage(); since = n; });
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
} else {
  const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, secs = Number(value('secs', 30));
  const child = fork(fileURLToPath(import.meta.url), ['--server']), [{ port }] = await once(child, 'message'), rows = [];
  for (const delay of value('delay') ? [Number(value('delay'))] : [0, 50, 100, 200]) for (const loss of value('loss') ? [Number(value('loss'))] : [0, 2, 5]) {
    const line = await createLine({ port: 0, target: port, delay, jitter: Number(value('jitter', delay / 10)), loss }), url = `ws://127.0.0.1:${line.address().port}/online`;
    const first = await createBot({ url, create: { map: 'sf', night: false, spawn: 'KSFO-28R' }, k: 0 });
    const bots = [first, ...await Promise.all([1, 2, 3, 4, 5, 6, 7].map((k) => createBot({ url, room: first.client.room, k })))];
    const seen = bots.map(() => new Map()), pose = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }, truth = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() };
    const age = [], off = [], gap = [], shake = [], wrong = new Map(), err = new THREE.Vector3(), tilt = [], jerk = [], last = new Map(), late = [], shown = [];
    bots.forEach((b, i) => b.client.on('states', (list) => { const now = performance.now() / 1000; for (const s of list) { if (!seen[i].has(s.slot)) seen[i].set(s.slot, createTrack()); seen[i].get(s.slot).push(s, now); late.push(now - s.t); } }));
    if (!value('late')) bots.forEach((b, i) => b.client.on('lines', (ms) => { for (const [slot, k] of seen[i]) k.way = (ms[slot] + ms[b.client.slot]) / 2000; }));
    const bySlot = new Map(bots.map((b) => [b.client.slot, b])), start = performance.now();
    await new Promise((done) => {
      const clock = setInterval(() => {
        const ms = performance.now() - start, now = performance.now() / 1000;
        if (ms > (secs + 5) * 1000) { clearInterval(clock); done(); return; }
        if (ms < 5000) return;
        for (const [slot, track] of seen[1]) {
          if (!track.sample(now, pose)) continue;
          // against the true path at the very moment that is meant to be shown: errors along it count too
          const t = track.shown; bySlot.get(slot).at(t, truth); age.push(now - t); off.push(truth.pos.distanceTo(pose.pos)); tilt.push(truth.quat.angleTo(pose.quat) * 180 / Math.PI);
          err.copy(pose.pos).sub(truth.pos); const old = wrong.get(slot); if (old) { shake.push(old.distanceTo(err)); old.copy(err); } else wrong.set(slot, err.clone());
          bySlot.get(slot).at(now, truth); gap.push(truth.pos.distanceTo(pose.pos)); bySlot.get(slot).at(t, truth);      // (gap: to where it really is at this moment)
          const was = last.get(slot); if (was && now > was.now) { const v0 = was.pos.distanceTo(pose.pos) / (now - was.now); jerk.push(Math.abs(v0 / truth.vel.length() - 1) * 100); }
          last.set(slot, { now, pos: pose.pos.clone() }); shown.push(track.guess > 0 ? 1 : 0);
        }
      }, 1000 / 60);
      bots[1].client.bytes.in = bots[1].client.bytes.out = 0;
    });
    child.send('stats'); const [srv] = await once(child, 'message');
    const kb = (n) => n / 1000 / (secs + 5);
    rows.push({ delay, loss, rtt: Math.round(bots[1].client.rtt), behind50: Math.round(at(age, 0.5) * 1000), behind95: Math.round(at(age, 0.95) * 1000), off99: +at(off, 0.99).toFixed(3), offMax: +Math.max(...off).toFixed(2), gap50: +at(gap, 0.5).toFixed(2), gap99: +at(gap, 0.99).toFixed(2), shake99: +at(shake, 0.99).toFixed(3), tilt99: +at(tilt, 0.99).toFixed(2), pace95: +at(jerk, 0.95).toFixed(1), pace99: +at(jerk, 0.99).toFixed(1), guessed: +(100 * shown.reduce((a, b) => a + b, 0) / shown.length).toFixed(1), downKB: +kb(bots[1].client.bytes.in).toFixed(1), upKB: +kb(bots[1].client.bytes.out).toFixed(1), step95: +srv.step95.toFixed(3), stepMax: +srv.stepMax.toFixed(2), cpu: +srv.cpu.toFixed(1) });
    console.log(JSON.stringify(rows.at(-1)));
    for (const b of bots) b.stop();
    line.close(); await new Promise((r) => setTimeout(r, 300));
  }
  if (value('json')) writeFileSync(value('json'), JSON.stringify(rows, null, 1));
  child.kill(); process.exit(0);
}
