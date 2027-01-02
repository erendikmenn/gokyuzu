// What the rooms write down (infra/online/metrics.mjs), what a page may say (room.mjs cleanReport, src/online/report.js) and the
// report made of it (tools/online/report.mjs).   Run: node tests/online-metrics.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLog, device, readLines, summarize } from '../infra/online/metrics.mjs';
import { cleanReport, createRooms } from '../infra/online/room.mjs';
import { createReport } from '../src/online/report.js';
import { REPORT_MS, VERSION } from '../src/online/protocol.js';
import { digest, page } from '../tools/online/report.mjs';

// ---- a page says numbers and nothing else
assert.deepEqual(cleanReport({ rtt50: 12.34, fps: 1e9, behind50: -1.24, rtt95: -1, frameMax: NaN, name: 'x', others: '3', extra: { slow: 1 } }), { rtt50: 12.3, fps: 1000, behind50: -1.2 });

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
  await log.ready;
  assert.deepEqual(readdirSync(dir).sort(), ['2026-12-20.jsonl', 'summary.jsonl']);
  const old = readFileSync(join(dir, 'summary.jsonl'), 'utf8'), text = readFileSync(join(dir, '2026-12-20.jsonl'), 'utf8');
  assert.ok(!old.includes('Ada') && JSON.parse(old).cities.Ankara === 1 && JSON.parse(old).rtt50 === 9 && JSON.parse(old).closes[1006] === 1);
  assert.ok(!text.includes(ADDRESS), 'no address is written'); assert.ok(!/[A-Za-z0-9_-]{22}/.test(text), 'and nothing that lets a reader into the room');
  writeFileSync(join(dir, '2026-10-01.jsonl'), '{}\n'); const again = createLog({ dir, everyMs: 1e9, now: () => new Date('2026-12-20T10:00:00Z') }); await again.ready; again.close(); assert.equal(readFileSync(join(dir, 'summary.jsonl'), 'utf8'), old, 'a day brought back is not counted twice'); assert.ok(!readdirSync(dir).includes('2026-10-01.jsonl'));
  const lines = readLines(join(dir, '2026-12-20.jsonl'));
  assert.deepEqual(lines.map((l) => l.type), ['refused', 'open', 'enter', 'report', 'line', 'closed', 'server']);
  const { rows } = digest(lines);
  assert.equal(rows.length, 1); const [r] = rows;
  assert.deepEqual([r.name, r.city, r.net, r.system, r.rttMin, r.rtt50, r.behind50, r.fps, r.end], ['Ada', 'İzmir', 'Bir Sağlayıcı', 'Linux', 10, 12, 3, 60, 'hat koptu']);
  {      // a day so busy that its numbers do not fit into one call
    const day = summarize('x'); for (let i = 0; i < 400000; i++) day.add({ type: 'report', behind50: i % 100, frameMax: i % 1000 });
    const steps = day.finish(); let s = steps.next(), n = 0; while (!s.done) { s = steps.next(); n++; } assert.ok(n > 5); assert.equal(s.value.frameMax, 999); assert.equal(s.value.behind50, 50);
    assert.equal(digest([lines[2], ...Array.from({ length: 200000 }, (_, i) => ({ type: 'line', session: lines[2].session, rtt: 5 + i % 50, rttMax: i % 90 }))]).rows[0].rttMax, 89);
  }
  assert.ok(page(digest([{ ...lines[2], name: '<b>' }]), 't').includes('&lt;b&gt;'), 'a name is text in the report');
  // an old file that cannot be read goes too; a server that stops says so of everybody on it; somebody who keeps knocking is written down a few times only
  rmSync(join(dir, 'summary.jsonl')); mkdirSync(join(dir, 'summary.jsonl')); writeFileSync(join(dir, '2026-10-02.jsonl'), '{}\n'); const said = console.error; console.error = () => {};
  const log2 = createLog({ dir, everyMs: 1e9, now: () => new Date('2026-12-21T10:00:00Z') }); await log2.ready; console.error = said; assert.ok(!readdirSync(dir).includes('2026-10-02.jsonl'));
  const c2 = { ip: ADDRESS }; log2.opened(c2, { headers: {} }); for (let i = 0; i < 500; i++) log2.event('refused', c2, { why: 'gone' }); const c3 = { ip: '203.0.113.8' }; log2.opened(c3, { headers: {} }); for (let i = 0; i < 500; i++) log2.event('struck', c3, {}); log2.event('enter', c2, { room: 'r', player: 'p' }); log2.close();
  const end = readLines(join(dir, '2026-12-21.jsonl')); assert.equal(end.filter((l) => l.type === 'refused').length, 20); assert.equal(end.filter((l) => l.type === 'struck').length, 20); assert.equal(end.find((l) => l.type === 'closed').code, 1012);
  // a day has an end, also after a new start; the next one begins anew
  let when = new Date('2026-12-22T10:00:00Z'); const full = () => createLog({ dir, everyMs: 1e9, dayMax: 5000, now: () => when }), c4 = { ip: '203.0.113.9' }, fly = (log, n) => { log.opened(c4, { headers: {} }); log.event('enter', c4, { room: 'r', player: 'p' }); for (let i = 0; i < n; i++) log.event('mode', c4, { mode: 'ghost' }); }; const log3 = full(); fly(log3, 500); log3.close(); const log4 = full(); fly(log4, 500);
  when = new Date('2026-12-23T10:00:00Z'); c4.ip = '203.0.113.10'; fly(log4, 1); log4.close(); const last = readLines(join(dir, '2026-12-22.jsonl')); assert.ok(readFileSync(join(dir, '2026-12-22.jsonl')).length < 5300); assert.equal(last.at(-1).type, 'full'); assert.match(page(digest(last), 't'), /Kayıt 2026-12-22 10:00:00 \(UTC\) saatinde doldu/); assert.equal(last.filter((l) => l.type === 'full').length, 1); assert.ok(readLines(join(dir, '2026-12-23.jsonl')).some((l) => l.type === 'mode'));
  const log5 = createLog({ dir, everyMs: 1e9, now: () => new Date('2026-12-24T10:00:00Z') }); for (let i = 0; i < 10050; i++) { const c = { ip: `c${i}` }; log5.opened(c, { headers: {} }); log5.event('struck', c, {}); } log5.close(); assert.equal(readLines(join(dir, '2026-12-24.jsonl')).filter((l) => l.type === 'struck').length, 10000, 'addresses nobody counts any more write nothing');
  // how full a day may be (DAY_MAX): thirty of them fit on the disk
  writeFileSync(join(dir, '2026-12-26.jsonl'), ''); truncateSync(join(dir, '2026-12-26.jsonl'), 450e6 - 900); { const l = createLog({ dir, everyMs: 1e9, now: () => new Date('2026-12-26T10:00:00Z') }); fly(l, 1); const room = statSync(join(dir, '2026-12-26.jsonl')).size; fly(l, 50); l.close(); const at = statSync(join(dir, '2026-12-26.jsonl')).size; assert.ok(room <= 450e6 && at >= 450e6 && at < 450e6 + 600, `${at}`); truncateSync(join(dir, '2026-12-26.jsonl'), 0); }
  // one address with a house full of players does not fill the day: so many come in, and do so much, in a minute; the others are written as ever. Whoever is not written down leaves no end either
  const log6 = createLog({ dir, everyMs: 1e9, now: () => new Date('2026-12-25T10:00:00Z') }), from = (ip, n, each) => { for (let i = 0; i < n; i++) { const c = { ip }; log6.opened(c, { headers: {} }); log6.event('enter', c, { room: 'r', player: `${ip} ${i}` }); log6.rtt(c, 9); each?.(c); log6.closed(c, 1006); } };
  from('203.0.113.20', 200, (c) => { for (const t of ['report', 'leave']) log6.event(t, c, {}); }); from('203.0.113.21', 1, (c) => { for (let i = 0; i < 500; i++) log6.event('mark', c, { on: null }); for (let i = 0; i < 500; i++) log6.event('report', c, { fps: 60 }); }); const clock = performance.now.bind(performance); performance.now = () => clock() + 60000; try { from('203.0.113.20', 1); } finally { performance.now = clock; } log6.close();
  const busy = readLines(join(dir, '2026-12-25.jsonl')), n = (type) => busy.filter((l) => l.type === type).length, known = new Set(busy.filter((l) => l.type === 'enter').map((l) => l.session));
  assert.deepEqual(['enter', 'closed', 'line', 'mark', 'report', 'mode', 'leave'].map(n), [62, 62, 62, 120, 360, 0, 60], 'and in the next minute again'); assert.ok(busy.every((l) => l.type === 'server' || known.has(l.session)));
} finally { rmSync(dir, { recursive: true }); }

// ---- the page's own numbers over ten seconds, on a display of 60 and of 144 pictures a second
for (const hz of [60, 144]) {
  const on = {}, sent = [], client = { link: 'on', bytes: { in: 0, out: 0 }, on: (t, f) => { on[t] = f; }, report: (m) => { sent.push(m); return true; } };
  const track = { newest: {}, link: 'live', behind: 0.004, uneven: 0.006, guess: 0.02, came: 0, missed: 0, wrong: null }, others = new Map(Array.from({ length: 7 }, (_, k) => [k + 1, { track, d: 500 }])), report = createReport({ client, others });
  for (let i = 0; i <= REPORT_MS / 1000 * hz + 1; i++) {
    const s = i / hz, at = 5 + s + (s > 5 ? 0.1 : 0);
    if (i % hz === 0) on.rtt(i === 2 * hz ? 80 : 12);
    if (i % 2) track.came++; else track.missed++;
    track.wrong?.(s < 9 ? 0.2 : 3); track.behind = s > 6 ? 0.2 : -0.004; track.link = s > 6.7 && s < 6.8 ? 'weak' : 'live'; report.frame(at);
  }
  assert.equal(sent.length, 1); const [m] = sent;
  assert.ok(Math.abs(m.rtt50 - 12) < 1e-9 && m.rttMax === 80 && m.behind50 === -4 && m.behind95 === 200 && m.weak === 7 && m.slow === 1 && m.fps > hz * 0.9 && Math.round(m.missing / 10) === 5 && m.others === 7 && m.near === 500 && Math.abs(m.off50 - 0.2) < 1e-9 && Math.abs(m.off95 - 3) < 1e-9, JSON.stringify(m));
}
// ---- a long time at the back is one report, and weighs as much as it lasted
{
  const base = { session: 's', at: '2026-12-21T10:00:00Z' }, r = (m) => ({ ...base, type: 'report', ...cleanReport(m) });
  const { rows } = digest([{ ...base, type: 'enter', player: 'p', room: 'r', name: 'Ada' }, r({ secs: 10, hidden: 0, paced: 50 }), r({ secs: 300, hidden: 100, paced: 0 })]); assert.equal(rows[0].hidden, 97); assert.equal(rows[0].paced, 2);
}
// ---- what is no frame of its own: drawn slowly on purpose, the page at the back; a picture that stands still in front is the longest one
{
  const sent = [], report = createReport({ client: { link: 'on', bytes: { in: 0, out: 0 }, on() {}, report: (m) => { sent.push(m); return true; } }, others: new Map() }); let at = 1;
  const go = (n, hz, paced) => { for (let i = 0; i < n; i++) report.frame(at += 1 / hz, paced); };
  go(120, 60); go(30, 15, true); go(60, 60); report.frame(at += 1.5); go(60, 60); report.hide(); report.frame(at += 2); go(120, 60);
  const [m] = sent; assert.ok(Math.abs(m.frameMax - 1500) < 1 && m.slow === 1 && Math.abs(m.hidden - 20) < 3 && Math.abs(m.paced - 20) < 3 && m.fps < 60 && m.fps > 40, JSON.stringify(m));
}
// ---- a line that goes down for longer than a report: told when it is back, with the break in it
{
  const on = {}, sent = [], client = { link: 'on', bytes: { in: 0, out: 0 }, on: (t, f) => { on[t] = f; }, report: (m) => { if (client.link !== 'on') return false; sent.push(m); return true; } }, report = createReport({ client, others: new Map() });
  for (let i = 0; i < 60 * 30; i++) { const s = i / 60; if (i === 480) { client.link = 'off'; on.link('off'); } if (i === 1320) { client.link = 'on'; on.link('on'); } report.frame(s + 1); if (i === 1319) assert.equal(sent.length, 0); }
  assert.deepEqual(sent.map((m) => m.cuts), [1]);
}
console.log('online-metrics ok');
