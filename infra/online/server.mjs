// The online rooms on a web server's own port (docs/arch/online.md): `node tools/serve.mjs --online`, for players in the same
// home network. Nobody else is let in: the address a connection comes from has to be a private one, and so has the one the page
// was opened at (a page of the internet cannot reach the room through a visitor's browser, nor by a name that points here).
//
// log (metrics.mjs createLog): what happens and how each line does is written down; nothing is without it.
//
//   attachOnline(httpServer, { log })  →  { handle(req, res) → true when it was a request for the rooms, rooms, close() }
import net from 'node:net';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';
import { PATH } from '../../src/online/protocol.js';
import { createRooms } from './room.mjs';

export const TICK_HZ = 120;
const CONNECTIONS = 200, PER_IP = 24, HELLO_MS = 30000, BEAT_MS = 10000, RTT_MS = 250, RTTS = 32, OWED = 1 << 20, GOING_MS = 2000, ASKED = 256, UNASKED = 50;

// On the internet: lines that have not entered a room yet have little time and a share of their own, so that they shut nobody out.
const OPEN = { helloMs: 10000, lines: 600, perIp: 40, outside: 400, outsidePerIp: 16 }, HOUSE = { helloMs: HELLO_MS, lines: CONNECTIONS, perIp: PER_IP, outside: CONNECTIONS, outsidePerIp: PER_IP };

const local = new net.BlockList();
for (const [a, n] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16]]) local.addSubnet(a, n);
local.addAddress('::1', 'ipv6'); local.addSubnet('fc00::', 7, 'ipv6'); local.addSubnet('fe80::', 10, 'ipv6');
const overlay = new net.BlockList(); overlay.addSubnet('fd7a:115c:a1e0::', 48, 'ipv6');
const bare = (address) => String(address || '').replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
const TUNNEL = /^(utun|tun|tap|wg|zt|feth|ppp|ipsec|cscotun|nord|nebula|proton|gpd|mesh)|tailscale|zerotier|wireguard|openvpn|vpn|warp|outline/i, VIRTUAL = /^(docker|veth|br-|bridge|vmnet|vmenet|virbr|vbox|podman|lxc|vmbr|awdl|llw)|vEthernet|virtualbox|vmware|hyper-v/i;
// A tunnel may have any name (WireGuard takes that of its file), but it has no hardware address.
const NO_MAC = '00:00:00:00:00:00';
const tunnel = (name, x) => TUNNEL.test(name) || (!x.internal && x.mac === NO_MAC);
// A proxy or a public tunnel on this computer comes from 127.0.0.1, whoever is behind it.
const FORWARDED = ['forwarded', 'x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'via'];
/** Did it come in by a network card of the home? A private network that runs over the internet has private addresses too. */
export function byHome(localAddress, cards = networkInterfaces()) {
  const a = bare(localAddress);
  return Object.entries(cards).some(([name, list]) => list.some((x) => !tunnel(name, x) && bare(x.address) === a));
}
/** Does it come from this computer or from the network of one of those cards? (A tunnel's guest can ask for a home address as well.) */
export function fromHome(remoteAddress, cards = networkInterfaces()) {
  const a = bare(remoteAddress), kind = net.isIP(a), type = kind === 6 ? 'ipv6' : 'ipv4';
  if (!kind) return false;
  return Object.entries(cards).some(([name, list]) => list.some((x) => {
    if (tunnel(name, x)) return false;
    const at = bare(x.address), bits = Number(String(x.cidr || '').split('/')[1]);
    if (at === a) return true;
    if (net.isIP(at) !== kind || !bits) return false;
    const near = new net.BlockList(); near.addSubnet(at, bits, type);
    return near.check(a, type);
  }));
}
/** What the others in the home network call this computer: its first private address on a card of the home. */
export function homeAddress(cards = networkInterfaces()) {
  for (const [name, list] of Object.entries(cards)) if (!VIRTUAL.test(name)) for (const x of list) if (!tunnel(name, x) && !x.internal && net.isIPv4(x.address) && !x.address.startsWith('169.254.') && isLocal(x.address)) return x.address;
  return null;
}
export function isLocal(address) {
  const a = bare(address), kind = net.isIP(a);
  return kind > 0 && local.check(a, kind === 6 ? 'ipv6' : 'ipv4') && !(kind === 6 && overlay.check(a, 'ipv6'));
}
/** The host a browser asked for: a private address, localhost or a name of the home network. */
export function localHost(host) {
  const name = String(host || '').replace(/:\d+$/, '').toLowerCase();
  return name === 'localhost' || /^[a-z0-9-]+\.local$/.test(name) || isLocal(name);
}
export function admitted(req, cards) {
  if (FORWARDED.some((h) => h in req.headers)) return false;
  if (!isLocal(req.socket.remoteAddress) || !byHome(req.socket.localAddress, cards) || !fromHome(req.socket.remoteAddress, cards) || !localHost(req.headers.host)) return false;
  const origin = req.headers.origin;
  if (!origin) return true;                         // (not a browser: the measuring tools)
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

/** The home's gate: gate.mjs has the one for the internet. */
const HOME = { admit: (req) => (admitted(req) ? req.socket.remoteAddress : null), headers: () => ({}) };
const isLoopback = (a) => a === '::1' || String(a).startsWith('127.');

export function attachOnline(server, { helloMs, beatMs = BEAT_MS, log = null, gate = HOME, verify = null, members = null, ...options } = {}) {
  const MAX = gate === HOME ? HOUSE : OPEN, rooms = createRooms({ ...options, ...(log && { log: log.event }) }), perIp = new Map(), outside = new Map(), waiting = new Set();      // waiting: lines that have not entered a room, the oldest first → lets one go
  let out = 0;
  const count = (map, ip, d) => { const n = (map.get(ip) || 0) + d; if (n > 0) map.set(ip, n); else map.delete(ip); };
  const wss = new WebSocketServer({ noServer: true, maxPayload: verify ? 6144 : 2048, perMessageDeflate: false, clientTracking: true });
  server.on('upgrade', (req, socket, head) => {
    const ip = gate.admit(req);
    socket.on('error', () => {});
    if (req.url.split('?')[0] !== PATH || !ip || wss.clients.size >= MAX.lines || (perIp.get(ip) || 0) >= MAX.perIp || (out >= MAX.outside && !verify) || (outside.get(ip) || 0) >= MAX.outsidePerIp) {
      socket.once('finish', () => socket.destroy());      // (else it stays half open for as long as its other end likes)
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      // (one that waits makes room: the oldest of the address that has the most of them, or those who keep opening lines would push out a player's)
      if (out >= MAX.outside) { const most = Math.max(...outside.values()); for (const d of waiting) if (outside.get(d.ip) === most) { d(); break; } }
      socket.setNoDelay(true);
      count(perIp, ip, 1); count(outside, ip, 1); out++;
      let waits = true; const inside = () => { if (waits) { waits = false; waiting.delete(drop); count(outside, ip, -1); out--; } }, drop = () => { inside(); ws.terminate(); }; drop.ip = ip; waiting.add(drop);
      let alive = true, asking = false, refusals = 0;
      const pass = (data, binary) => { try { link.message(data, binary); if (link.inside) inside(); } catch (e) { console.error('[online]', e); ws.close(1011); } };
      // Members only: who it is comes from the session, whatever name the message says.
      async function enter(data) {
        if (asking) return;
        asking = true;
        let m = null; try { m = JSON.parse(data.toString()); } catch { /* no entry */ }
        let member = null; try { if (m && m.type === 'enter') member = await verify(m.session); } catch { log?.event('refused', conn, { why: 'keys' }); ws.close(1013); return; }      // (the page tries again)
        asking = false;
        if (ws.readyState !== ws.OPEN) return;
        if (!member) { log?.event('refused', conn, { why: 'member' }); ws.send('{"type":"no","why":"member"}'); if (++refusals > 4) ws.close(1008); return; }
        conn.member = member; delete m.session; m.name = member.name;
        pass(Buffer.from(JSON.stringify(m)), false);
      }
      // (only what was asked is an answer, and only once: anything else is no measurement, and a flood of it ends the line)
      const asked = new Map(); let asks = 0, unasked = 0;      // question → when
      const ask = () => { asked.set(++asks, performance.now()); if (asked.size > ASKED) asked.delete(asked.keys().next().value); ws.ping(String(asks)); };
      const rtts = [];      // ms, the newest ones: the quickest of them is the line's own, the rest had to wait somewhere
      const conn = { ip, rtt: () => (rtts.length ? Math.round(Math.min(...rtts) * 10) / 10 : null), send: (data) => { if (ws.readyState !== ws.OPEN) return; if (ws.bufferedAmount > OWED) ws.terminate(); else { ws.send(data); log?.bytes(conn, 'out', data.length); } }, close: (code) => { ws.close(code); if (code === 1008) setTimeout(() => ws.terminate(), GOING_MS).unref(); }, waiting: () => ws.bufferedAmount }, link = rooms.open(conn);
      log?.opened(conn, req);
      const timing = setInterval(() => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < OWED / 16) ask(); }, RTT_MS);
      const hello = setTimeout(() => { if (!link.inside) ws.terminate(); }, helloMs ?? MAX.helloMs);
      // (the browser answers this one by itself, also in a tab at the back whose timers sleep)
      const beat = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; unasked = Math.max(0, unasked - 10); ask(); }, beatMs);
      ws.on('pong', (data) => {
        const n = data.length < 16 ? Number(data.toString() || NaN) : NaN, at = asked.get(n);
        if (at === undefined) { if (++unasked > UNASKED) ws.terminate(); return; }      // (a beat forgets ten)
        for (const k of asked.keys()) { if (k > n) break; asked.delete(k); }      // (a browser may answer the newest only)
        alive = true;
        const ms = performance.now() - at; rtts.push(ms); if (rtts.length > RTTS) rtts.shift(); log?.rtt(conn, ms);
      });
      ws.on('error', () => {});
      ws.on('message', (data, binary) => {
        if (ws.readyState !== ws.OPEN) return;      // (told to go: it has no say while its line closes)
        alive = true; log?.bytes(conn, 'in', data.length);
        if (verify && !link.inside && !binary) { enter(data); return; }
        pass(data, binary);      // (one player's nonsense never ends the others' flight)
      });
      ws.on('close', (code) => {
        clearTimeout(hello); clearInterval(beat); clearInterval(timing); link.closed(); log?.closed(conn, code);
        count(perIp, ip, -1); inside();
      });
    });
  });
  const clock = setInterval(() => { const t = performance.now(); rooms.tick(); log?.tick(performance.now() - t, rooms.size, wss.clients.size); }, 1000 / TICK_HZ);
  return {
    rooms,
    handle(req, res) {
      const path = req.url.split('?')[0];
      if (path !== PATH && !path.startsWith(`${PATH}/`)) return false;
      const send = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...gate.headers(req) }).end(JSON.stringify(body));
      if (!gate.admit(req)) send(403, {});
      else if (path === PATH) {
        // (a page opened at localhost has to give its friends another address; none where only this computer is served)
        const at = server.address(), home = gate === HOME && at && !isLoopback(at.address) && homeAddress();
        send(200, { online: true, ...(members && { members }), ...(home && { home: `http://${home}:${at.port}` }) });
      }
      else { const info = rooms.info(path.slice(PATH.length + 1)); send(info ? 200 : 404, info || {}); }
      return true;
    },
    close() { clearInterval(clock); log?.close(); for (const ws of wss.clients) ws.terminate(); wss.close(); },
  };
}
