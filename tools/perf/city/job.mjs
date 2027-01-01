#!/usr/bin/env node
// One measurement of a city branch, the same on the Mac mini and on Windows (there win/agent.mjs starts it):
//   node job.mjs <job.json>
// job: { name, kind: survey | stutter | soak | crossings | scenarios | pilot | pair | refshots | matrix | stores (the fighters' loads: menu, flight, cockpit page), versions: { A: 'main', B: '<branch>' }, cities: [ { id, from, lat, lon, hdg } ],
//        quality, card: 'low' | 'high' | '', reps, minutes, seed, only, pin, stages: { A: 'stage', B: '<other data>' } }
//        stages (folders of <base>, survey): the same code twice with different World data; a city's own `poses` replace the usual four
//        job.phone (survey): the phone class on a processor slowed four times. refshots: the frozen reference pictures of San Francisco and İstanbul from A, from A
//        again (the noise) and from B, to compare with refshots.mjs compare. matrix: the phone profile there, A and B
//        survey takes a third version C too, flown after B
//        job.trace (survey), a time in ms: for every frame longer than that the uploads, new programs and long tasks around it (play.over50s), and every answer of the server (istek-A/B.jsonl)
//        job.record (survey): processor profile, Chrome trace and every frame of each flight, in resim/; versions may then be { B } alone. 'load': from the first byte of the page on. Its times are no result
//        job.frames (survey): every frame and every change of the game's frame limit, in resim/*.frames.json, without the profile
//        job.flags: more switches for the browser, e.g. --disable-gpu-shader-disk-cache (every start compiles its programs)
//        job.emptyTowns: stages that may have no town at a city's centre (the map before a region was added); missing or damaged blocks still stop the job
//        job.stacks (with trace): the code behind every upload of 1 MB or more. A city's aircraft, extra: { A, B } (added to the address) and init: { A, B } (page scripts) make a comparison of two settings
//        pair: a whole flight from the first city's `from` to its `dest` (ICAO), gate to gate, job.rate × in the cruise; job.pick: runway picked on the map
// versions are folders of <base>/surum (version.sh). Results: <base>/sonuc/<B>/<name>/ with log.txt, the tool's own files and job.json (exit code, missing
// files, who else used the machine). Survey measures A and B in turn (A B B A …), everything else B alone.
// job.alternate (survey): A B A B … instead. job.clock (Windows, AMD card): the card's own clock, temperature and power every 2 s, into clock.csv (card-clock.ps1)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldServer } from '../world-serve.mjs';

const WIN = process.platform === 'win32', job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), here = path.dirname(fileURLToPath(import.meta.url));
const base = path.resolve(process.env.KUYRUK || job.base || path.join(here, '..', '..', '..', '..', '..')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = job.versions, root = (k) => path.join(base, 'surum', V[k]), out = path.join(base, 'sonuc', V.B, job.name), city = job.cities[0], at = (c) => `${c.lat},${c.lon}`;
fs.mkdirSync(out, { recursive: true });
const logFile = path.join(out, 'log.txt'), say = (t) => { const l = `${new Date().toLocaleString('sv')} ${t}`; console.log(l); fs.appendFileSync(logFile, l + '\n'); };

// ---- Mac: is anybody else at work? (Windows: whether a person is at it is win/free.mjs, inside the tools)
function others(own) {
  if (WIN) {   // a measurement that another session started outside the agent
    const t = execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CommandLine)\" }"], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/).filter(Boolean);
    const busy = t.filter((l) => { const [pid, up] = l.split(' ').map(Number); return pid !== process.pid && up !== process.pid && !/agent\.mjs|serve\.mjs|job\.mjs/.test(l); }); return { cpu: 0, busy: busy.length ? ['another node'] : [] };
  }
  const P = execFileSync('ps', ['-Ao', 'pid=,ppid=,pcpu=,comm='], { encoding: 'utf8', maxBuffer: 1 << 24 }).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: +m[1], up: +m[2], cpu: +m[3], name: m[4] }));
  const mine = new Set([process.pid, own]); for (let more = true; more;) { more = false; for (const p of P) if (mine.has(p.up) && !mine.has(p.pid)) { mine.add(p.pid); more = true; } }
  const F = P.filter((p) => !mine.has(p.pid) && !/WindowServer|claude/.test(p.name)), cmd = execFileSync('ps', ['-Ao', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 24 }).split('\n');
  // a film encoder or another browser shares the graphics card; another session's measuring script waits for a free machine: it goes first
  const busy = F.filter((p) => p.cpu > 10 && /ffmpeg|headless|Chrome for Testing|VTEncoder/.test(p.name)).map((p) => path.basename(p.name));
  if (cmd.some((l) => /Python.* quiet\.py|^\s*\d+\s+node (\S*\/)?(shoot|replay|run)\d*\.mjs/.test(l))) busy.push('another measurement');
  return { cpu: F.reduce((a, p) => a + p.cpu, 0), busy: [...new Set(busy)] };
}
async function quiet() { let told = '', ok = 0; while (ok < 4) { const o = others(), why = o.busy.length ? o.busy.join(', ') : o.cpu > 170 ? 'processor' : ''; if (why) { ok = 0; if (why !== told) say(`waiting: ${why}`); told = why; await sleep(15000); } else { ok++; await sleep(4000); } } }

// ---- the tool and its arguments
const URLS = { A: 'http://127.0.0.1:5511/', B: 'http://127.0.0.1:5512/', C: 'http://127.0.0.1:5513/' };
function surveyPlan() {
  const pages = [], poses = (c) => { const h = c.hdg ?? 45, p = { lat: c.lat, lon: c.lon }; return [
    { id: 'alcak', ...p, hdg: h, back: 1200, agl: 130, v: 120, ms: 15000 }, { id: 'orta', ...p, hdg: h + 90, back: 2500, agl: 450, v: 160, ms: 15000 },
    { id: 'hizli', ...p, hdg: h, back: 10000, agl: 600, v: 250, ms: 40000 }, { id: 'duran', ...p, hdg: h, back: 700, agl: 90, v: 0, ms: 8000 }]; };
  const turn = Array.from({ length: job.reps || 2 }, (_, i) => (i % 2 && !job.alternate ? ['C', 'B', 'A'] : ['A', 'B', 'C'])).flat().filter((k) => V[k]), n = {};
  for (const c of job.cities) for (const k of turn) { const key = c.id + k; n[key] = (n[key] || 0) + 1; pages.push({ id: `${c.id}-${k}${n[key]}`, base: URLS[k], map: 'world', spawn: '', aircraft: c.aircraft || 'f16', ...(job.phone ? { quality: 'auto', w: 844, h: 390, dpr: 3, touch: true, cpu: 4 } : { quality: job.quality, w: 1920, h: 1080, dpr: 1 }), extra: `&live=0&from=${c.from}${job.phone ? '&device=phone&touch=1' : ''}${c.extra?.[k] || ''}`, ...(c.init?.[k] ? { init: c.init[k] } : {}), timeout: 240000, settle: 45000, ...(job.pin ? { pr: job.pin } : {}), ...(job.trace ? { trace: job.trace } : {}), ...(job.stacks ? { stacks: 1 } : {}), ...(job.record ? { record: job.record } : {}), ...(job.frames ? { frames: 1 } : {}), poses: c.poses ? c.poses.map((p) => ({ lat: c.lat, lon: c.lon, hdg: c.hdg, ...p })) : poses(c) }); }
  return { base: URLS.B, label: '', gpu: job.card || 'default', browser: job.flags ? { flags: job.flags } : {}, pages };
}
const T = {
  refshots: () => [['A', 'A1'], ['A', 'A2'], ['B', 'B1']].map(([k, d]) => ['tools/perf/refshots.mjs', 'capture', '--out', path.join(out, d), '--base', URLS[k]]),
  matrix: () => ['A', 'B'].map((k) => ['tools/perf/matrix.mjs', '--profiles', 'phone-cpu4', '--maps', 'sf,ist', '--aircraft', 'f16', '--fly', '30', '--startup', '15', '--base', URLS[k], '--tag', k]),
  survey: () => { const f = path.join(out, 'plan.json'); fs.writeFileSync(f, JSON.stringify(surveyPlan(), null, 1)); return ['tools/perf/survey.mjs', '--plan', f, '--out', path.join(out, 'survey.jsonl'), '--shots', path.join(out, 'resim')]; },
  stutter: () => ['tools/perf/stutter.mjs', '--map', 'world', '--from', city.from, '--city', at(city), '--preset', job.quality, '--size', '1920x1080', '--legs', 'start,takeoff,city,cameras,approach,tour', '--base', URLS.B, '--tag', 'stutter'],
  soak: () => ['tools/perf/soak.mjs', '--map', 'world', '--from', city.from, '--city', at(city), '--preset', job.quality, '--route', 'orbit', '--minutes', String(job.minutes || 10), '--base', URLS.B, '--tag', 'soak'],
  crossings: () => ['tools/perf/world-crossings.mjs', '--city', job.cities.map(at).join(';'), '--profiles', WIN ? (job.card === 'high' ? 'high' : 'low') : 'high'],
  scenarios: () => ['tools/qa/scenarios.mjs', '--from', city.from, '--city', at(city), '--quality', job.quality, '--base', URLS.B, '--out', path.join(out, 'scenarios.jsonl'), ...(job.only ? ['--only', job.only] : [])],
  stores: () => ['tools/qa/stores.mjs', '--from', city.from, '--quality', job.quality, '--base', URLS.B, '--out', path.join(out, 'stores.jsonl'), ...(job.card ? [`--${job.card}`] : []), ...(job.only ? ['--only', job.only] : [])],
  pair: () => ['tools/qa/world-pair.mjs', city.from, city.dest, URLS.B],
  pilot: () => ['tools/qa/random-pilot.mjs', '--map', 'world', '--extra', `&live=0&from=${city.from}`, '--seed', String(job.seed || 1), '--minutes', String(job.minutes || 15), '--quality', job.quality, '--base', URLS.B, '--out', path.join(out, 'pilot')],
};
const timed = ['survey', 'stutter', 'soak', 'crossings', 'pair'].includes(job.kind), tries = job.tries || (!WIN && timed ? 3 : 1), meta = { job, started: new Date().toISOString(), versions: Object.fromEntries(Object.keys(V).map((k) => [k, JSON.parse(fs.readFileSync(path.join(root(k), '.world', 'version.json'), 'utf8'))])), stages: job.stages, runs: [] };
const servers = Object.entries(URLS).filter(([k]) => V[k] && (k === 'B' || ['survey', 'refshots', 'matrix'].includes(job.kind))).map(([k, u]) => { const log = job.trace ? [] : null, s = worldServer(root(k), job.stages?.[k] ? path.join(base, job.stages[k]) : undefined, log); s.log = log; s.listen(+new URL(u).port, '127.0.0.1'); s.key = k; return s; });
let code = 1;
// The World's blocks for these cities: all here, and whole? Without them a flight goes over an unfinished country and its times say nothing (31 Dec, Arabia): the job does not start.
const world = job.cities?.every((c) => Number.isFinite(c.lat)) && !['matrix', 'stores'].includes(job.kind), lack = [];
if (world) for (const st of new Set(servers.map((s) => (job.stages?.[s.key] ? path.join(base, job.stages[s.key]) : path.join(root(s.key), '.cache', 'world-stage'))))) {
  const f = path.join(out, 'cities.json'); fs.writeFileSync(f, JSON.stringify(job.cities)); let t; try { t = execFileSync(process.execPath, [path.join(here, 'blocks.mjs'), st, f, '--check', path.join(base, 'bloklar.json')], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 24 }); } catch (e) { t = String(e.stdout || e.message); if (!(job.emptyTowns?.includes(path.basename(st)) && / blocks needed, 0 missing, 0 damaged/.test(t))) lack.push(t.trim()); } say(`data ${path.basename(st)}: ${t.trim()}`);
}
if (lack.length) { meta.lack = lack; meta.code = 5; fs.writeFileSync(path.join(out, 'job.json'), JSON.stringify(meta, null, 1)); say('DATA MISSING, not started'); process.exit(5); }
const clock = WIN && job.clock && spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'card-clock.ps1'), path.join(out, 'clock.csv')], { stdio: 'ignore', windowsHide: true });
for (let i = 0; i < tries; i++) {
  if (!job.anyway) await quiet(); const t0 = Date.now(), todo = T[job.kind](), list = Array.isArray(todo[0]) ? todo : [todo]; if (i && job.kind === 'survey') list[0].push('--again');
  say(`${job.name} (${job.kind}), try ${i + 1}`); const fd = fs.openSync(logFile, 'a'), seen = []; code = 0;
  for (const args of list) {
  const c = spawn(process.execPath, args, { cwd: root('B'), stdio: ['ignore', fd, fd], windowsHide: true, env: { ...process.env, PERF_BASE: URLS.B, PERF_OUT: out, STAGE_DIR: '.cache/world-stage', ...(job.kind === 'pair' ? { QA_OUT: out, QA_NOSHOTS: 'few', QA_RATE: String(job.rate || 16), QA_AIRCRAFT: job.aircraft || 'a350', QA_QUALITY: job.quality, QA_PICK: job.pick ? '1' : '' } : {}), ...(job.card ? { PERF_CARD: job.card } : {}) } });
  let left = false; const end = new Promise((r) => c.on('close', (x) => { left = true; r(x); })); (async () => { while (!left) { await sleep(3000); if (!left && !WIN) seen.push(others(c.pid)); } })();
  code = (await end) || code; }
  fs.closeSync(fd); const cpu = seen.map((s) => s.cpu).sort((a, b) => a - b), med = cpu[cpu.length >> 1] || 0, p90 = cpu[Math.floor(cpu.length * 0.9)] || 0, busy = seen.filter((s) => s.busy.length).length / Math.max(1, seen.length);
  const disturbed = timed && (med > 200 || p90 > 400 || busy > 0.05); meta.runs.push({ secs: Math.round((Date.now() - t0) / 1000), code, othersCpu: Math.round(med), othersP90: Math.round(p90), busyShare: +busy.toFixed(2), disturbed });
  if (!disturbed) break; say(`disturbed (others ${Math.round(med)} %, p90 ${Math.round(p90)} %, busy ${busy.toFixed(2)})`);
}
if (clock) clock.kill(); for (const s of servers) if (s.log) fs.writeFileSync(path.join(out, `istek-${s.key}.jsonl`), s.log.map((l) => JSON.stringify(l)).join('\n') + '\n');
meta.missing = Object.fromEntries(servers.map((s) => [s.key, [...s.missing].sort((a, b) => b[1] - a[1]).slice(0, 40)])); meta.ended = new Date().toISOString();
const asked = Object.values(meta.missing).flat().filter(([f]) => /\/map\/[0-9a-f]{24}\.bin$/.test(f)); if (asked.length) { say(`DATA MISSING: ${asked.length} blocks were asked for and are not here`); code ||= 5; } meta.code = code;
fs.writeFileSync(path.join(out, 'job.json'), JSON.stringify(meta, null, 1)); say(`ended with ${code}`);
for (const s of servers) { s.closeAllConnections(); s.close(); } process.exit(code ?? 1);
