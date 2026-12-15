// Standalone relay for a reverse proxy or the opt-in --online dev server.
// The game's production bundle carries no ws, Wrangler, or server code.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';
import { grant, clock } from './transport.js';

const MAX_ROOMS = 256;
const MAX_ORIGINS = 4096;
const MAX_UPGRADES = 60;

export function attachRelay(server, { origins = 'self' } = {}) {
  const rooms = new Map(), upgrades = new Map();
  const hub = new WebSocketServer({ noServer: true, clientTracking: false, maxPayload: 2048, perMessageDeflate: false });
  function accept(address, now) {
    let entry = upgrades.get(address);
    if (!entry || entry.until <= now) {
      if (upgrades.size >= MAX_ORIGINS) {
        for (const [key, row] of upgrades) if (row.until <= now) upgrades.delete(key);
        if (upgrades.size >= MAX_ORIGINS) return false;
      }
      entry = { n: 0, until: now + 60000 };
      upgrades.set(address, entry);
    }
    return ++entry.n <= MAX_UPGRADES;
  }
  const upgrade = (req, socket, head) => {
    const close = (status) => socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    const self = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
    const code = grant(req.url, req.method, req.headers.origin, self, req.headers['sec-websocket-protocol'], origins);
    if (!code) return close('403 Forbidden');
    if (!accept(req.socket.remoteAddress, Date.now())) return close('429 Too Many Requests');
    if (!rooms.has(code) && rooms.size >= MAX_ROOMS) return close('503 Service Unavailable');
    hub.handleUpgrade(req, socket, head, (ws) => {
      let entry = rooms.get(code);
      if (!entry) {
        const room = new Room();
        entry = { room, timer: clock(room, () => rooms.delete(code)) };
        rooms.set(code, entry);
      }
      const { room, timer } = entry;
      ws.binaryType = 'arraybuffer';
      ws.on('message', (data, binary) => {
        room.receive(ws, binary ? data : data.toString(), Date.now());
        if (!binary && room.round?.phase === 'countdown') timer.start();
      });
      ws.on('close', (status) => room.detach(ws, Date.now(), status === 1000));
      ws.on('error', () => room.detach(ws, Date.now()));
      room.attach(ws, Date.now());
      timer.start();
    });
  };
  server.on('upgrade', upgrade);
  return {
    get count() { return rooms.size; },
    close() {
      server.off('upgrade', upgrade);
      for (const { timer, room } of rooms.values()) {
        timer.stop();
        for (const ws of room.links.keys()) ws.terminate();
      }
      rooms.clear();
      hub.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.MP_PORT || 8787);
  const host = process.env.MP_BIND || '127.0.0.1';
  const server = http.createServer((req, res) => {
    const ok = req.method === 'GET' && req.url === '/mp/health';
    res.writeHead(ok ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(ok ? '{"online":true,"version":1}' : '{}');
  });
  attachRelay(server, { origins: process.env.MP_ORIGINS || 'self' });
  server.listen(port, host, () => console.log('Gökyüzü relay on ' + host + ':' + port));
}
