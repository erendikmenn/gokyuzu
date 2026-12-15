// Cloudflare adapter. The exact origin gate and rate limit run before a room
// is allocated. Only validated game handshake data is forwarded to the object,
// never site cookies, authorization headers, paths, or proxy requests.
import { DurableObject } from 'cloudflare:workers';
import { Room } from './room.js';
import { grant, clock } from './transport.js';

export class FlightRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = new Room();
    this.timer = clock(this.room, () => {});
  }

  fetch(request) {
    const [client, server] = Object.values(new WebSocketPair());
    server.binaryType = 'arraybuffer';
    // A live session needs its in-memory grace interval and round timer. The
    // standard API keeps the object live while connected. No storage writes.
    server.accept();
    const room = this.room;
    server.addEventListener('message', (event) => {
      room.receive(server, event.data, Date.now());
      if (typeof event.data === 'string' && room.round?.phase === 'countdown') this.timer.start();
    });
    server.addEventListener('close', (event) => room.detach(server, Date.now(), event.code === 1000));
    server.addEventListener('error', () => room.detach(server, Date.now()));
    room.attach(server, Date.now());
    this.timer.start();
    return new Response(null, { status: 101, webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': request.headers.get('Sec-WebSocket-Protocol') } });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const online = env.MP_ENABLED === '1';
    if (url.pathname === '/mp/health' && request.method === 'GET') {
      return Response.json({ online, version: 1 }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (!online || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 404 });
    const protocols = request.headers.get('Sec-WebSocket-Protocol');
    const key = grant(url.pathname + url.search, request.method, request.headers.get('origin'), url.origin, protocols, env.MP_ORIGINS || '');
    if (!key) return new Response(null, { status: 403 });
    const client = request.headers.get('CF-Connecting-IP') || 'local';
    const { success } = await env.MP_HANDSHAKES.limit({ key: 'gk-realtime-' + client });
    if (!success) return new Response(null, { status: 429 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(key));
    return stub.fetch('https://internal/mp/v1', { headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': protocols } });
  },
};
