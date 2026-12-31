// A bad line on this machine: passes TCP on to another port, and holds back what belongs to the online room (/online) as a real
// line would. Everything else, the game's files, goes through at full speed.
//
//   node tools/online/line.mjs <port> <target port> [--delay <ms there and back>] [--jitter <ms>] [--loss <percent>]
//
// Loss as TCP shows it: the piece is sent again after a wait (200 ms, or the delay if longer) and everything behind it waits too.
import net from 'node:net';
import { pathToFileURL } from 'node:url';

export function createLine({ port, target, delay = 0, jitter = 0, loss = 0 }) {
  const server = net.createServer((near) => {
    const far = net.connect(target, '127.0.0.1');
    let slow = null; const first = [];
    near.setNoDelay(true); far.setNoDelay(true);
    const hold = (to) => {
      let free = 0;
      return (data) => {
        const now = performance.now();
        let at = now + delay / 2 + Math.random() * jitter;
        if (Math.random() * 100 < loss) at += Math.max(200, delay);
        free = at = Math.max(at, free);
        setTimeout(() => { if (!to.destroyed) to.write(data); }, at - now);
      };
    };
    const up = hold(far), down = hold(near);
    near.on('data', (d) => {
      if (slow === null) { first.push(d); slow = /^GET \/online[ ?]/.test(Buffer.concat(first).toString('latin1', 0, 32)) && /upgrade/i.test(d.toString('latin1')); far.write(d); } else if (slow) up(d); else if (!far.write(d)) { near.pause(); far.once('drain', () => near.resume()); }
    });
    far.on('data', (d) => { if (slow) down(d); else if (!near.write(d)) { far.pause(); near.once('drain', () => far.resume()); } });
    for (const [x, y] of [[near, far], [far, near]]) { x.on('error', () => y.destroy()); x.on('close', () => setTimeout(() => y.end(), delay)); }
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), value = (n) => { const i = args.indexOf(`--${n}`); return i < 0 ? 0 : Number(args[i + 1]); };
  await createLine({ port: Number(args[0]), target: Number(args[1]), delay: value('delay'), jitter: value('jitter'), loss: value('loss') });
  console.log(`line on http://localhost:${args[0]} to ${args[1]}`);
}
