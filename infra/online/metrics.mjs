// What the online rooms measure, written down: one JSON line for each thing that happens, one file a day (docs/arch/online.md,
// "Measuring"). tools/online/report.mjs reads them.
//
//   log = createLog({ dir, place, keepDays })      place(ip) → { city, country, net } or null: looked up here and now, never kept with the address
//   attachOnline(server, { log })
//
// An address is never written. The names are: a file is deleted after `keepDays` days, and what is left of it is a line in
// summary.jsonl without names, sessions or rooms.
import { appendFile, mkdirSync, readdirSync, readFileSync, appendFileSync, unlinkSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { join } from 'node:path';

export const KEEP_DAYS = 30, LINE_MS = 10000;
const FILE = /^(\d{4}-\d\d-\d\d)\.jsonl$/;
export const at = (list, p) => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] * 100) / 100; };

/** Browser and system by name only: the whole text would tell one player's device from all others. */
export function device(ua = '') {
  const s = String(ua);
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /Chrome|CriOS/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : 'other';
  const system = /iPhone|iPad/.test(s) ? 'iOS' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Mac OS X/.test(s) ? 'macOS' : /Linux|CrOS/.test(s) ? 'Linux' : 'other';
  return { browser, system };
}

/** A day without its players: how many there were and how their lines did. */
export function summary(day, lines) {
  const of = (type) => lines.filter((l) => l.type === type), line = of('line'), report = of('report'), server = of('server');
  const nums = (list, k) => list.map((l) => l[k]).filter(Number.isFinite), count = (list, k) => list.reduce((o, l) => { const v = l[k] ?? '?'; o[v] = (o[v] || 0) + 1; return o; }, {});
  const entries = of('enter'), first = new Map(entries.map((l) => [l.session, l]));
  return {
    day, sessions: first.size, players: new Set(entries.map((l) => l.player)).size, rooms: new Set(entries.map((l) => l.room)).size, cities: count([...first.values()], 'city'), nets: count([...first.values()], 'net'), systems: count([...first.values()], 'system'),
    closes: count(of('closed').filter((l) => first.has(l.session)), 'code'), refused: count(of('refused'), 'why'),
    rtt50: at(nums(line, 'rtt50'), 0.5), rtt95: at(nums(line, 'rtt95'), 0.95), behind50: at(nums(report, 'behind50'), 0.5), behind95: at(nums(report, 'behind95'), 0.95), fps50: at(nums(report, 'fps'), 0.5), frameMax: Math.max(0, ...nums(report, 'frameMax')),
    most: Math.max(0, ...nums(server, 'connections')), cpu95: at(nums(server, 'cpu'), 0.95), step95: at(nums(server, 'step95'), 0.95), outMB: Math.round(nums(server, 'outKB').reduce((a, b) => a + b, 0) / 1000),
  };
}
export const readLines = (file) => readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });

export function createLog({ dir, place = () => null, keepDays = KEEP_DAYS, now = () => new Date(), everyMs = LINE_MS, write = null }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const conns = new Map(), steps = [], delay = monitorEventLoopDelay({ resolution: 10 }); delay.enable();
  // (a room's id is its invitation and a player's token its place: whoever reads the file must not be able to walk in)
  const short = (id) => createHash('sha256').update(id).digest('base64url').slice(0, 8);
  let day = '', queue = '', busy = false, rooms = 0, connections = 0, cpu = process.cpuUsage(), since = performance.now();
  const total = { in: 0, out: 0 };
  function flush() {
    if (busy || !queue) return;
    busy = true; const text = queue; queue = '';
    appendFile(join(dir, `${day}.jsonl`), text, { mode: 0o600 }, (e) => { busy = false; if (e) console.error('[online] log:', e.message); });
  }
  function put(line) {
    const t = now(), d = t.toISOString().slice(0, 10);
    if (write) { write({ at: t.toISOString(), ...line }); return; }
    if (d !== day) { if (queue) { appendFileSync(join(dir, `${day}.jsonl`), queue, { mode: 0o600 }); queue = ''; } day = d; tidy(); }
    if (queue.length < 4e6) queue += `${JSON.stringify({ at: t.toISOString(), ...line })}\n`;      // (a full disk never fills the memory too)
  }
  /** Files past their time leave one line without names. */
  function tidy() {
    const first = new Date(now().getTime() - keepDays * 864e5).toISOString().slice(0, 10);
    for (const f of readdirSync(dir)) {
      const m = FILE.exec(f);
      if (!m || m[1] >= first) continue;
      try { appendFileSync(join(dir, 'summary.jsonl'), `${JSON.stringify(summary(m[1], readLines(join(dir, f))))}\n`, { mode: 0o600 }); unlinkSync(join(dir, f)); } catch (e) { console.error('[online] log:', e.message); }
    }
  }
  function line(c, conn) {
    if (!c.inside || !c.rtts.length) { c.rtts.length = 0; return; }
    const secs = (performance.now() - c.lineAt) / 1000, states = (conn.states || 0) - c.states, r = c.rtts;
    put({ type: 'line', session: c.session, rtt: at(r, 0), rtt50: at(r, 0.5), rtt95: at(r, 0.95), rttMax: at(r, 1), jitter: at(r.slice(1).map((v, i) => Math.abs(v - r[i])), 0.5), statesPerSec: Math.round(states / secs * 10) / 10, inKB: c.in / 1000, outKB: c.out / 1000, owed: conn.waiting?.() ?? 0 });
    c.rtts = []; c.states = conn.states || 0; c.in = c.out = 0; c.lineAt = performance.now();
  }
  function everyone() {
    for (const [conn, c] of conns) line(c, conn);
    const t = performance.now(), used = process.cpuUsage(cpu);
    if (connections || steps.some((s) => s > 4)) put({ type: 'server', rooms, connections, cpu: Math.round((used.user + used.system) / (t - since)) / 10, memMB: Math.round(process.memoryUsage().rss / 1e6), step95: at(steps, 0.95), stepMax: at(steps, 1), loopMax: Math.round(delay.max / 1e5) / 10, inKB: Math.round(total.in / 1000), outKB: Math.round(total.out / 1000) });
    steps.length = 0; total.in = total.out = 0; cpu = process.cpuUsage(); since = t; delay.reset();
  }
  const clock = setInterval(everyone, everyMs), writing = setInterval(flush, 1000); clock.unref(); writing.unref();

  return {
    opened(conn, req) {
      let p = null; try { p = place(conn.ip); } catch { /* unknown, then */ }
      conns.set(conn, { session: randomBytes(6).toString('base64url'), since: performance.now(), lineAt: performance.now(), from: { city: p?.city ?? null, country: p?.country ?? null, net: p?.net ?? null, ...device(req.headers['user-agent']) }, rtts: [], states: 0, in: 0, out: 0, inside: false });
    },
    event(type, conn, details) {
      const c = conns.get(conn); if (!c) return;
      if (type === 'enter') { c.inside = true; details = { ...details, room: short(details.room), player: short(details.player), ...c.from }; }
      if (type === 'refused') details = { ...details, ...c.from };
      put({ type, session: c.session, ...details });
    },
    rtt(conn, ms) { conns.get(conn)?.rtts.push(ms); },
    bytes(conn, way, n) { const c = conns.get(conn); if (c) c[way] += n; total[way] += n; },
    tick(ms, r, n) { steps.push(ms); rooms = r; connections = n; },
    closed(conn, code) {
      const c = conns.get(conn); if (!c) return;
      line(c, conn); conns.delete(conn);
      if (c.inside) put({ type: 'closed', session: c.session, code, secs: Math.round((performance.now() - c.since) / 1000) });
    },
    close() { clearInterval(clock); clearInterval(writing); everyone(); delay.disable(); if (queue && !write) { appendFileSync(join(dir, `${day}.jsonl`), queue, { mode: 0o600 }); queue = ''; } },
  };
}
