// tools/perf/first-minute.mjs: the trace is read in pieces that end anywhere, and a late frame is explained by the thread that was busy in it.
import { readEvents, explain, functionsIn } from '../tools/perf/first-minute.mjs';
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

// ---- the page's own pictures, the first two seconds, the page's own functions ----
{
  const page = [...events, X(1, 1, 'Paint', 5_195_000, 200, { data: { nodeName: "DIV class='bar'" } }), X(1, 1, 'Paint', 5_010_000, 200, { data: { nodeName: "DIV class='old'" } }),
    X(2, 7, 'RasterDecoderImpl::DoEndRasterCHROMIUM', 5_200_000, 90_000), X(2, 7, 'createGraphicsPipeline', 5_201_000, 4_000, { desc: 'gradient' })];
  const x = explain(page.map((e) => ({ ...e })), [], { start: 1090 }), p = x.pages[0], gpu = x.early.find((t) => /CrGpuMain/.test(t.thread));
  check('a program the browser compiled for the page: when, how long the drawing stood, what was painted just before', x.pages.length === 1 && p.t === 1201 && p.stall === 90 && p.by === 'paint' && p.what === 'gradient' && p.of.join() === 'DIV.bar', JSON.stringify(x.pages));
  check('the first two seconds count from the start of the flight', gpu && gpu.busy === 163 && gpu.top.some((o) => o.name === 'D3DCompile' && o.ms === 50), JSON.stringify(gpu));
  const cf = (functionName, lineNumber) => ({ functionName, url: 'http://x/js/app.js?v=1', lineNumber });
  const profile = { startTime: 1000, nodes: [{ id: 1, callFrame: cf('(root)', -1), children: [2, 4] }, { id: 2, callFrame: cf('frame', 9), children: [3] }, { id: 3, callFrame: cf('cut', 19) }, { id: 4, callFrame: cf('(idle)', -1) }],
    samples: [4, 2, 3, 3, 4, 3], timeDeltas: [0, 1000, 1000, 3000, 2000, 4000] };
  const f = functionsIn(profile, 1000, 8000);
  check('functions in a stretch of the profile: own time, and with what they call', f.self.join() === '5.0 cut app.js:20,1.0 frame app.js:10' && f.all.join() === '6.0 frame app.js:10,5.0 cut app.js:20', JSON.stringify(f));
}
process.exit(bad ? 1 : 0);
