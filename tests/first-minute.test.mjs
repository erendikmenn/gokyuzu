// tools/perf/first-minute.mjs: the trace is read in pieces that end anywhere, and a late frame is explained by the thread that was busy in it.
import { readEvents, explain } from '../tools/perf/first-minute.mjs';
let bad = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };

const M = (pid, tid, name, v) => ({ ph: 'M', pid, tid, name, args: { name: v } }), X = (pid, tid, name, ts, dur, args = {}) => ({ ph: 'X', pid, tid, name, ts, dur, args });
const events = [M(1, 1, 'process_name', 'Renderer'), M(1, 1, 'thread_name', 'CrRendererMain'), M(2, 7, 'process_name', 'GPU Process'), M(2, 7, 'thread_name', 'CrGpuMain'),
  { ph: 'I', pid: 1, tid: 1, name: 'first-minute', ts: 5_000_000, args: { data: { startTime: 1000 } } },
  X(2, 7, 'RunTask', 5_100_000, 70_000), X(2, 7, 'Program::link "a}b{"', 5_101_000, 60_000), X(2, 7, 'D3DCompile', 5_102_000, 50_000),   // (one inside the other)
  X(1, 1, 'RunTask', 5_110_000, 5_000), X(2, 7, 'RunTask', 5_300_000, 3_000)];
const text = `{"traceEvents":[${events.map((e) => JSON.stringify(e)).join(',\n')}],"metadata":{"traceEvents":[{"ph":"X"}]}}`;
for (const size of [1, 7, 64, 1e6]) { const out = []; let i = 0; await readEvents(async () => (i >= text.length ? null : text.slice(i, i += size)), (e) => out.push(e)); check(`pieces of ${size}: every event once, nothing after the list`, JSON.stringify(out) === JSON.stringify(events), `${out.length}/${events.length}`); }

const r = explain(events.map((e) => ({ ...e })), [{ t: 1016, dt: 16, cpu: 3 }, { t: 1175, dt: 80, cpu: 4 }, { t: 1310, dt: 17, cpu: 3 }]), f = r.late[0];
check('only the late frame is explained', r.synced && r.late.length === 1 && f.dt === 80);
check('the busiest thread comes first, by process and name', f && f.who[0].thread === 'GPU Process / CrGpuMain' && f.who[0].busy === 70, JSON.stringify(f && f.who));
check('its longest work is counted without what is inside it', f && /^50\.0 D3DCompile/.test(f.who[0].what[0]) && f.who[0].what.some((w) => /^10\.0 /.test(w)), JSON.stringify(f && f.who[0].what));
check('without the shared mark no frame is explained', explain(events.filter((e) => e.name !== 'first-minute').map((e) => ({ ...e })), [{ t: 1175, dt: 80 }]).late.length === 0);
process.exit(bad ? 1 : 0);
