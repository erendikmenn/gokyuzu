// What the rooms write down (infra/online/metrics.mjs), what a page may say (room.mjs cleanReport, src/online/report.js) and the
// report made of it (tools/online/report.mjs).   Run: node tests/online-metrics.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLog, device, readLines, summary } from '../infra/online/metrics.mjs';
import { cleanReport, createRooms } from '../infra/online/room.mjs';
import { createReport } from '../src/online/report.js';
import { REPORT_MS, VERSION } from '../src/online/protocol.js';
import { digest, page } from '../tools/online/report.mjs';

// ---- a page says numbers and nothing else
assert.deepEqual(cleanReport({ rtt50: 12.34, fps: 1e9, behind50: -1, frameMax: NaN, name: 'x', others: '3', extra: { slow: 1 } }), { rtt50: 12.3, fps: 1000 });

// ---- the system and the browser by name, never the whole text
assert.deepEqual(device('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605 (KHTML, like Gecko) CriOS/140.0 Mobile/15E Safari/604'), { browser: 'Chrome', system: 'iOS' });
assert.deepEqual(device('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537 (KHTML, like Gecko) Chrome/140 Safari/537 Edg/140'), { browser: 'Edge', system: 'Windows' });
assert.deepEqual(device(undefined), { browser: 'other', system: 'other' });

const dir = mkdtempSync(join(tmpdir(), 'gk-online-log-'));
try {
  // ---- a day past its time leaves one line without names
  writeFileSync(join(dir, '2026-10-01.jsonl'), [{ type: 'enter', session: 's', player: 'p', room: 'r', name: 'Ada', city: 'Ankara' }, { type: 'line', session: 's', rtt50: 9, rtt95: 14 }, { type: 'closed', session: 's', code: 1006 }].map((l) => JSON.stringify(l)).join('\n') + '\n{"half');
  const ADDRESS = '203.0.113.7';
  const log = createLog({ dir, everyMs: 1e9, now: () => new Date('2026-12-20T10:00:00Z'), place: (ip) => (ip === ADDRESS ? { city: 'İzmir', country: 'TR', net: 'Bir Sağlayıcı' } : null) });
  const rooms = createRooms({ log: log.event }), conn = { ip: ADDRESS, send: () => {}, close: () => {}, waiting: () => 0, rtt: () => 11 }, link = rooms.open(conn);
  log.opened(conn, { headers: { 'user-agent': 'Firefox/140 (X11; Linux)' } });
  link.message(JSON.stringify({ type: 'enter', version: 0 }), false);
  link.message(JSON.stringify({ type: 'enter', version: VERSION, name: 'Ada', aircraft: 'f16', mode: 'armed', create: { map: 'sf', night: false, spawn: 'KSFO-28R' } }), false);
  for (const ms of [10, 12, 30]) log.rtt(conn, ms);
  link.message(JSON.stringify({ type: 'report', behind50: 3, fps: 60, frameMax: 21, room: 'no' }), false);
  link.message(JSON.stringify({ type: 'report', behind50: 999 }), false);      // (sooner than it may)
  log.tick(0.4, 1, 1); link.closed(); log.closed(conn, 1006); log.close();
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(readdirSync(dir).sort(), ['2026-12-20.jsonl', 'summary.jsonl']);
  const old = readFileSync(join(dir, 'summary.jsonl'), 'utf8'), text = readFileSync(join(dir, '2026-12-20.jsonl'), 'utf8');
  assert.ok(!old.includes('Ada') && JSON.parse(old).cities.Ankara === 1 && JSON.parse(old).rtt50 === 9 && JSON.parse(old).closes[1006] === 1);
  assert.ok(!text.includes(ADDRESS), 'no address is written'); assert.ok(!/[A-Za-z0-9_-]{22}/.test(text), 'and nothing that lets a reader into the room');
  const lines = readLines(join(dir, '2026-12-20.jsonl'));
  assert.deepEqual(lines.map((l) => l.type), ['refused', 'open', 'enter', 'report', 'line', 'closed', 'server']);
  const { rows } = digest(lines);
  assert.equal(rows.length, 1); const [r] = rows;
  assert.deepEqual([r.name, r.city, r.net, r.system, r.rttMin, r.rtt50, r.behind50, r.fps, r.end], ['Ada', 'İzmir', 'Bir Sağlayıcı', 'Linux', 10, 12, 3, 60, 'hat koptu']);
  assert.equal(summary('x', lines).sessions, 1);
  assert.ok(page(digest([{ ...lines[2], name: '<b>' }]), 't').includes('&lt;b&gt;'), 'a name is text in the report');
} finally { rmSync(dir, { recursive: true }); }

// ---- the page's own numbers over ten seconds
{
  const on = {}, sent = [], client = { bytes: { in: 0, out: 0 }, on: (t, f) => { on[t] = f; }, report: (m) => sent.push(m) };
  const track = { newest: {}, link: 'live', behind: 0.004, uneven: 0.006, guess: 0.02 }, report = createReport({ client, others: new Map([[1, { track, d: 500 }]]) });
  for (let i = 0; i <= REPORT_MS / 1000 * 60 + 1; i++) {
    const at = 5 + i / 60 + (i > 300 ? 0.1 : 0);
    if (i % 60 === 0) on.rtt(i === 120 ? 80 : 12); if (i % 2) on.states([{}]);
    track.link = i > 400 && i < 410 ? 'weak' : 'live'; report.frame(at);
  }
  assert.equal(sent.length, 1); const [m] = sent;
  assert.ok(Math.abs(m.rtt50 - 12) < 1e-9 && m.rttMax === 80 && Math.round(m.behind50) === 4 && m.weak === 1 && m.slow === 1 && m.fps > 55 && Math.round(m.missing / 10) === 5 && m.others === 1 && m.near === 500, JSON.stringify(m));
}
console.log('online-metrics ok');
