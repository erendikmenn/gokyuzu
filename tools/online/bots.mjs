// Players that nobody sits at: they enter a room and fly circles, for looking at the online rooms and for measuring.
//
//   node tools/online/bots.mjs <ws url> <room> [--count 7] [--x 0] [--z 0] [--y 1500] [--radius 1500] [--secs 600] [--follow <slot>]
//
// --follow: in formation ahead of that player instead, 60 to 200 m away, all of them in the picture (the heaviest one).
//
// createBot() is what tools/online/measure.mjs flies with.
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { WebSocket as Ws } from 'ws';
import { createClient } from '../../src/online/client.js';
import { createTrack } from '../../src/online/track.js';
import { AIRCRAFT, FLAG, MODES, SEND_HZ } from '../../src/online/protocol.js';

const UP = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), side = new THREE.Vector3();
/** Turns to one side and the other along a wide circle, with a slow rise and fall; k tells the bots apart. */
export function path(k, { x = 0, y = 1500, z = 0, radius = 1500, speed = 200 } = {}) {
  const R = radius + 90 * k, w = speed / R, a0 = k * 0.12, WEAVE = 120, W = 0.8;      // (120 m to each side at 0.8 rad/s: about 11 g at the ends)
  const r = (t) => R + WEAVE * Math.sin(W * t);
  return (t, out = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }) => {
    const a = a0 + w * t;
    const rt = r(t), dr = WEAVE * W * Math.cos(W * t), turn = rt * w * w + WEAVE * W * W * Math.sin(W * t);
    out.pos.set(x + rt * Math.cos(a), y + 40 * k + 30 * Math.sin(t / 3), z + rt * Math.sin(a));
    out.vel.set(dr * Math.cos(a) - rt * w * Math.sin(a), 10 * Math.cos(t / 3), dr * Math.sin(a) + rt * w * Math.cos(a));
    const bank = Math.atan(turn / 9.81), back = out.vel.clone().normalize().negate();
    side.crossVectors(UP, back).normalize();
    out.quat.setFromRotationMatrix(m.makeBasis(side, new THREE.Vector3().crossVectors(back, side), back)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -bank));
    return out;
  };
}
export async function createBot({ url, room, create, k, aircraft = AIRCRAFT[(k + 1) % AIRCRAFT.length], mode = MODES[k % 3], where, follow = -1, ahead, session, pass, WebSocket = Ws }) {
  const client = createClient({ url, WebSocket }), at = path(k, where), pose = at(0);
  await client.enter({ room, create, name: `Pilot ${k + 1}`, aircraft, mode, token: null, key: null, ...(session && { session }), ...(pass && { pass }) });
  const lead = createTrack(), place = ahead ? new THREE.Vector3(0, 0, -ahead) : new THREE.Vector3((k - 3) * 22, 8 + (k % 3) * 9, -60 - 20 * k);
  if (follow >= 0) client.on('states', (list) => { for (const s of list) if (s.slot === follow) lead.push(s, performance.now() / 1000); });
  let n = 0;
  const clock = setInterval(() => {
    const t = performance.now() / 1000;
    if (follow < 0) at(t, pose); else if (lead.sample(t, pose)) pose.pos.add(place.clone().applyQuaternion(pose.quat)); else return;
    client.send({ slot: 0, epoch: 1, count: n++ & 255, flags: FLAG.nav | FLAG.strobe, t, ...pose, gear: 0, burner: k % 2, throttle: 0.9, rotor: 1 });
  }, 1000 / SEND_HZ);
  return { client, at, stop() { clearInterval(clock); client.leave(); } };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href && import.meta.url.endsWith('/bots.mjs')) {      // (not inside a bundle of another tool)
  const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : Number(args[i + 1]); };
  const where = { x: value('x', 0), y: value('y', 1500), z: value('z', 0), radius: value('radius', 1500) };
  const bots = await Promise.all(Array.from({ length: value('count', 7) }, (_, k) => createBot({ url: args[0], room: args[1], k, where, follow: value('follow', -1) })));
  console.log(`${bots.length} bots in the room`);
  const end = () => { for (const b of bots) b.stop(); setTimeout(() => process.exit(0), 200); };
  setTimeout(end, value('secs', 600) * 1000); process.on('SIGTERM', end); process.on('SIGINT', end);
}
