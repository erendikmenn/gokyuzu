// How many full rooms one machine holds: starts a room server of its own next to these players, on the same computer, so the numbers are
// on the dear side. To try the real machine, bundle this and copy it there with the server (docs/arch/online-server.md).
//
//   node tools/online/load.mjs <server.mjs> [--rooms 1,2,4,7,10] [--secs 20] [--port 8081]
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createBot } from './bots.mjs';

const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, secs = Number(value('secs', 20)), port = Number(value('port', 8081)), steps = value('rooms', '1,2,4,7,10').split(',').map(Number);
const logs = mkdtempSync(join(tmpdir(), 'online-load-')), SITE = 'https://load.example', wait = (ms) => new Promise((r) => setTimeout(r, ms)), at = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
// (ended with this program, also when that is killed: the line between them closes then)
const server = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent("process.on('disconnect', () => process.exit()); process.channel.unref();")}`, args[0]], { env: { PATH: process.env.PATH, PORT: String(port), ORIGINS: SITE, OPEN: '1', ROOMS: String(Math.max(...steps)), LOG_DIR: logs }, stdio: ['ignore', 'pipe', 'inherit', 'ipc'] }); await once(server.stdout, 'data');
const rooms = [];
try {
  for (const n of steps) {
    while (rooms.length < n) {
      const i = rooms.length, late = [];      // (each room from another address, as far as the server can tell)
      class Line extends WebSocket { constructor(u) { super(u, { headers: { Origin: SITE, 'X-Forwarded-For': `198.51.100.${i + 1}` } }); } }
      const o = { url: `ws://127.0.0.1:${port}/online`, WebSocket: Line }, first = await createBot({ ...o, create: { map: 'ist', night: false, spawn: 'x' }, k: 0 }), bots = [first, ...await Promise.all([1, 2, 3, 4, 5, 6, 7].map((k) => createBot({ ...o, room: first.client.room, k })))];
      for (const b of bots) b.client.on('states', (list) => { const now = performance.now() / 1000; for (const s of list) late.push((now - s.t) * 1000); });
      rooms.push({ bots, late });
    }
    await wait(3000); for (const r of rooms) r.late.length = 0; const own = process.cpuUsage(), t0 = performance.now(), from = Date.now(); await wait(secs * 1000); const used = process.cpuUsage(own), ms = performance.now() - t0, late = rooms.flatMap((r) => r.late), lost = rooms.flatMap((r) => r.bots).filter((b) => b.client.link !== 'on').length;
    await wait(2500); const lines = readdirSync(logs).flatMap((f) => readFileSync(join(logs, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'server' && Date.parse(l.at ?? l.t) > from), most = (k) => Math.max(...lines.map((l) => l[k] ?? 0));
    console.log(JSON.stringify({ rooms: n, lines: n * 8, lost, cpu: most('cpu'), step95: most('step95'), stepMax: most('stepMax'), memMB: most('memMB'), outKBs: Math.round(at(lines.map((l) => l.outKB ?? 0), 0.5) / 10), late50: +at(late, 0.5).toFixed(1), late95: +at(late, 0.95).toFixed(1), late99: +at(late, 0.99).toFixed(1), playersCpu: +((used.user + used.system) / 10 / ms).toFixed(0) }));
  }
} finally { for (const r of rooms) for (const b of r.bots) b.stop(); await wait(300); if (server.exitCode === null && !server.signalCode) { server.kill(); await once(server, 'exit'); } rmSync(logs, { recursive: true, force: true }); }
process.exit(0);
