// The room server on the internet (docs/arch/online-server.md): built into one file by build.mjs, run by systemd behind Caddy.
// Settings come from the environment: PORT, ORIGINS (comma separated), LOG_DIR, AUTH_ISSUER and AUTH_CLIENT (without them nobody gets
// in, unless OPEN=1: the line tests before there are members), GEO_CITY and GEO_ASN (.mmdb files), ROOMS (how many at once).
import { readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { Reader } from 'mmdb-lib';
import { createVerifier } from './auth.mjs';
import { publicGate } from './gate.mjs';
import { createLog } from './metrics.mjs';
import { LIMITS } from './room.mjs';
import { attachOnline } from './server.mjs';

const E = process.env, port = Number(E.PORT || 8080);
const open = (file) => { try { return file ? new Reader(readFileSync(file)) : null; } catch (e) { console.error('[online] geo:', e.message); return null; } };
let cities = open(E.GEO_CITY), nets = open(E.GEO_ASN), geoAt = Date.now();
// (a new one comes every month)
setInterval(() => { const newer = (f) => { try { return statSync(f).mtimeMs > geoAt; } catch { return false; } }; if (newer(E.GEO_CITY) || newer(E.GEO_ASN)) { geoAt = Date.now(); cities = open(E.GEO_CITY) || cities; nets = open(E.GEO_ASN) || nets; } }, 3600000).unref();
const place = (ip) => { const c = cities?.get(ip), n = nets?.get(ip); return { city: c?.city?.names?.en ?? null, country: c?.country?.iso_code ?? null, net: n?.autonomous_system_organization ?? null }; };
if (!E.AUTH_ISSUER && E.OPEN !== '1') { console.error('[online] AUTH_ISSUER is missing'); process.exit(1); }

const verify = E.AUTH_ISSUER && E.OPEN !== '1' ? createVerifier({ issuer: E.AUTH_ISSUER, client: E.AUTH_CLIENT }) : null;
verify?.ready();
const log = E.LOG_DIR ? createLog({ dir: E.LOG_DIR, place }) : null;
const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ ok: true, rooms: online.rooms.size })); return; }
  if (!online.handle(req, res)) res.writeHead(404).end();
});
const online = attachOnline(server, {
  log, gate: publicGate(String(E.ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)),
  members: E.AUTH_ISSUER && E.OPEN !== '1' ? { url: `${new URL(E.AUTH_ISSUER).origin}/`, client: E.AUTH_CLIENT } : null,
  verify,
  limits: { ...LIMITS, rooms: Number(E.ROOMS || 10), roomsHeldPerIp: 4 },
});
server.headersTimeout = 10000; server.requestTimeout = 15000;
server.listen(port, '127.0.0.1', () => console.log(`[online] on ${port}`));
const end = () => { online.close(); server.close(); setTimeout(() => process.exit(0), 300).unref(); };
process.on('SIGTERM', end); process.on('SIGINT', end);
