// What the online rooms measure, written down: one JSON line for each thing that happens, one file a day (docs/arch/online.md,
// "Measuring"). tools/online/report.mjs reads them.
//
//   log = createLog({ dir, place, keepDays })      place(ip) → { city, country, net } or null: looked up here and now, never kept with the address
//   attachOnline(server, { log })
//
// An address is never written. The names are: a file is deleted after `keepDays` days, and what is left of it is a line in
// summary.jsonl without names, sessions or rooms.
import { appendFile, createReadStream, mkdirSync, readdirSync, readFileSync, appendFileSync, statSync, unlinkSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { join } from 'node:path';

export const KEEP_DAYS = 30, LINE_MS = 10000, TIDY_MS = 3600000, LOOP_MS = 10, REFUSED = 20, ENTERED = 60, DONE = 120, REPORTS = 300, DAY_MAX = 450e6;
const FILE = /^(\d{4}-\d\d-\d\d)\.jsonl$/;
export const at = (list, p) => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] * 100) / 100; };

/** Browser and system by name only: the whole text would tell one player's device from all others. */
export function device(ua = '') {
  const s = String(ua);
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /Chrome|CriOS/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : 'other';
  const system = /iPhone|iPad/.test(s) ? 'iOS' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Mac OS X/.test(s) ? 'macOS' : /Linux|CrOS/.test(s) ? 'Linux' : 'other';
  return { browser, system };
}

/** A day without its players: how many there were and how their lines did. add() each line; finish() in steps, so that a flight on this server never waits for it. */
export function summarize(day) {
  const KEYS = { line: ['rtt50', 'rtt95'], report: ['behind50', 'behind95', 'off50', 'off95', 'fps', 'frameMax'], server: ['connections', 'cpu', 'step95', 'outKB'] };
  const all = {}, players = new Set(), rooms = new Set(), sessions = new Set(), sums = { cities: {}, nets: {}, systems: {}, closes: {}, refused: {} };
  const count = (o, v) => { const k = v ?? '?'; o[k] = (o[k] || 0) + 1; }, part = (k, p) => { const v = all[k]; if (!v?.length) return null; const s = Float64Array.from(v).sort(); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] * 100) / 100; };
  return {
    add(l) {
      for (const k of KEYS[l.type] || []) if (Number.isFinite(l[k])) (all[k] ||= []).push(l[k]);
      if (l.type === 'enter') { players.add(l.player); rooms.add(l.room); if (!sessions.has(l.session)) { sessions.add(l.session); count(sums.cities, l.city); count(sums.nets, l.net); count(sums.systems, l.system); } }
      else if (l.type === 'closed' && sessions.has(l.session)) count(sums.closes, l.code); else if (l.type === 'refused') count(sums.refused, l.why);
    },
    *finish() {
      const out = { day, sessions: sessions.size, players: players.size, rooms: rooms.size, ...sums };
      for (const [name, k, p] of [['rtt50', 'rtt50', 0.5], ['rtt95', 'rtt95', 0.95], ['behind50', 'behind50', 0.5], ['behind95', 'behind95', 0.95], ['off50', 'off50', 0.5], ['off95', 'off95', 0.95], ['fps50', 'fps', 0.5], ['frameMax', 'frameMax', 1], ['most', 'connections', 1], ['cpu95', 'cpu', 0.95], ['step95', 'step95', 0.95]]) { out[name] = part(k, p); yield; }
      out.outMB = Math.round((all.outKB || []).reduce((a, b) => a + b, 0) / 1000);
      return out;
    },
  };
}
const parsed = (l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } };
export const readLines = (file) => readFileSync(file, 'utf8').split('\n').flatMap(parsed);
const turn = () => new Promise((done) => { setImmediate(done); });

const RTTS = 200;      // of one line between two of its lines in the file

export function createLog({ dir, place = () => null, keepDays = KEEP_DAYS, now = () => new Date(), everyMs = LINE_MS, dayMax = DAY_MAX, write = null }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const conns = new Map(), steps = [], delay = monitorEventLoopDelay({ resolution: LOOP_MS }); delay.enable();
  // (a room's id is its invitation and a player's token its place: whoever reads the file must not be able to walk in)
  const short = (id) => createHash('sha256').update(id).digest('base64url').slice(0, 8);
  let day = '', size = 0, queue = '', busy = false, rooms = 0, connections = 0, cpu = process.cpuUsage(), since = performance.now();
  const total = { in: 0, out: 0 };
  function flush() {
    if (busy || !queue) return;
    busy = true; const text = queue; queue = '';
    appendFile(join(dir, `${day}.jsonl`), text, { mode: 0o600 }, (e) => { busy = false; if (e) console.error('[online] log:', e.message); });
  }
  function put(line) {
    const t = now(), d = t.toISOString().slice(0, 10);
    if (write) { write({ at: t.toISOString(), ...line }); return; }
    if (d !== day) { if (queue) { try { appendFileSync(join(dir, `${day}.jsonl`), queue, { mode: 0o600 }); } catch (e) { console.error('[online] log:', e.message); } queue = ''; } day = d; size = 0; try { size = statSync(join(dir, `${day}.jsonl`)).size; } catch { /* a new day */ } }
    if (size >= dayMax || queue.length >= 4e6) return;      // (a full disk never fills the memory too; thirty days of somebody who does this all day never fill the disk)
    let text = `${JSON.stringify({ at: t.toISOString(), ...line })}\n`; size += Buffer.byteLength(text);
    if (size >= dayMax) text += `${JSON.stringify({ at: t.toISOString(), type: 'full' })}\n`;      // (the last line: boot.sh looks for it and warns)
    queue += text;
  }
  /** Files past their time leave one line without names, and are gone also when that line cannot be made. A little at a time: flights go on meanwhile. */
  let tidying = false;
  async function tidy() {
    if (tidying) return;
    tidying = true;
    try {
      const first = new Date(now().getTime() - keepDays * 864e5).toISOString().slice(0, 10);
      let done = ''; try { done = readFileSync(join(dir, 'summary.jsonl'), 'utf8'); } catch { /* none yet */ }
      for (const f of readdirSync(dir)) {
        const m = FILE.exec(f), file = join(dir, f);
        if (!m || m[1] >= first) continue;
        if (done.includes(`"day":"${m[1]}"`)) { unlinkSync(file); continue; }      // (a new machine got the day's file back from the store, its line is there already)
        try {
          const sum = summarize(m[1]); let rest = '';
          for await (const text of createReadStream(file, { encoding: 'utf8', highWaterMark: 65536 })) { const list = (rest + text).split('\n'); rest = list.pop(); for (const l of list) for (const x of parsed(l)) sum.add(x); await turn(); }
          for (const x of parsed(rest)) sum.add(x);
          const steps = sum.finish(); let s = steps.next(); while (!s.done) { await turn(); s = steps.next(); }
          appendFileSync(join(dir, 'summary.jsonl'), `${JSON.stringify(s.value)}\n`, { mode: 0o600 });
        } catch (e) { console.error('[online] log:', e.message); }
        unlinkSync(file);
      }
    } catch (e) { console.error('[online] log:', e.message); } finally { tidying = false; }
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
    if (connections || steps.some((s) => s > 4)) put({ type: 'server', rooms, connections, cpu: Math.round((used.user + used.system) / (t - since)) / 10, memMB: Math.round(process.memoryUsage().rss / 1e6), step95: at(steps, 0.95), stepMax: at(steps, 1), loopMax: Math.round(Math.max(0, delay.max / 1e6 - LOOP_MS) * 10) / 10, inKB: Math.round(total.in / 1000), outKB: Math.round(total.out / 1000) });
    steps.length = 0; total.in = total.out = 0; cpu = process.cpuUsage(); since = t; delay.reset();
  }
  const clock = setInterval(everyone, everyMs), writing = setInterval(flush, 1000), cleaning = setInterval(tidy, TIDY_MS); for (const t of [clock, writing, cleaning]) t.unref();
  const ready = write ? null : tidy();
  const often = { refused: new Map(), entered: new Map(), done: new Map(), reports: new Map() }; let minute = -1;      // address → how often in this minute it was turned away or put out, came in, did something (in memory only): one address does not fill the day, whoever keeps knocking or a room full of people who do
  const times = (what, ip) => { const m = Math.floor(performance.now() / 60000), of = often[what]; if (m !== minute) { minute = m; for (const k of Object.values(often)) k.clear(); } const n = (of.get(ip) || 0) + 1; if (n === 1 && of.size >= 10000) return Infinity; of.set(ip, n); return n; };
  function gone(conn, c, code) { line(c, conn); conns.delete(conn); if (c.inside) put({ type: 'closed', session: c.session, code, secs: Math.round((performance.now() - c.since) / 1000) }); }

  return {
    /** The first clearing of old files is done (tests). */
    ready,
    opened(conn, req) {
      let p = null; try { p = place(conn.ip); } catch { /* unknown, then */ }
      conns.set(conn, { session: randomBytes(6).toString('base64url'), since: performance.now(), lineAt: performance.now(), from: { city: p?.city ?? null, country: p?.country ?? null, net: p?.net ?? null, ...device(req.headers['user-agent']) }, rtts: [], states: 0, in: 0, out: 0, inside: false });
    },
    event(type, conn, details) {
      const c = conns.get(conn); if (!c) return;
      if (type === 'refused' || type === 'struck') { if (times('refused', conn.ip) > REFUSED) return; }
      else if (type === 'enter') { if (times('entered', conn.ip) > ENTERED) { c.inside = false; return; } }      // (then nothing of it is written, its end neither)
      else if ((type !== 'open' && !c.inside) || (type === 'report' ? times('reports', conn.ip) > REPORTS : times('done', conn.ip) > DONE)) return;      // (forty pages at one address, one report every ten seconds: 240)
      if (type === 'enter') { c.inside = true; details = { ...details, room: short(details.room), player: short(details.player), ...c.from }; }
      if (type === 'refused') details = { ...details, ...c.from };
      put({ type, session: c.session, ...details });
    },
    rtt(conn, ms) { const r = conns.get(conn)?.rtts; if (r && r.length < RTTS) r.push(ms); },
    bytes(conn, way, n) { const c = conns.get(conn); if (c) c[way] += n; total[way] += n; },
    tick(ms, r, n) { steps.push(ms); rooms = r; connections = n; },
    closed(conn, code) {
      const c = conns.get(conn); if (c) gone(conn, c, code);
    },
    close() { for (const t of [clock, writing, cleaning]) clearInterval(t); for (const [conn, c] of conns) gone(conn, c, 1012); everyone(); delay.disable(); if (queue && !write) { try { appendFileSync(join(dir, `${day}.jsonl`), queue, { mode: 0o600 }); } catch (e) { console.error('[online] log:', e.message); } queue = ''; } },
  };
}
