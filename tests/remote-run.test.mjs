// tools/perf/remote_run.sh result handling (--fetch / --scrub): nothing outside the results directory is ever removed
// or written. A run id with '/' or '..', a result directory that is a symlink out of it, and a job.sh / meta.json that is
// a symlink are refused with a non-zero exit, and the files they point at stay as they were; an unreadable meta.json is
// an error too. Local only: every refused --fetch stops before ssh / rsync, and --scrub needs no MM_HOST.
// Run: node tests/remote-run.test.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
const SCRIPT = new URL('../tools/perf/remote_run.sh', import.meta.url).pathname;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-test-'));
const R = path.join(tmp, 'results'), OUT = path.join(tmp, 'outside');
fs.mkdirSync(R); fs.mkdirSync(OUT);
const BIN = path.join(tmp, 'bin');   // a fake rsync that fails (a refused --fetch must stop before it anyway)
fs.mkdirSync(BIN);
fs.writeFileSync(path.join(BIN, 'rsync'), '#!/bin/sh\necho "fake rsync: failing" >&2\nexit 12\n', { mode: 0o755 });
const run = (args, host = 'test-host.invalid') => {
  const env = { ...process.env, PATH: `${BIN}:${process.env.PATH}`, MM_RESULTS: R, MM_CONFIG: path.join(tmp, 'no-config.env'), MM_LABEL: 'macmini' };
  if (host) env.MM_HOST = host; else delete env.MM_HOST;
  return spawnSync('/bin/bash', [SCRIPT, ...args], { env, encoding: 'utf8' });   // (the script's shebang: macOS bash 3.2)
};
try {
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);

// files outside the results directory that a broken check would remove or rewrite
const OUT_META = '{"host":"real-name","command":"node x --token=abc"}';
write(path.join(OUT, 'job.sh'), 'outside job');
write(path.join(OUT, 'meta.json'), OUT_META);
write(path.join(OUT, 'escape', 'job.sh'), 'escape job');
write(path.join(OUT, 'escape', 'meta.json'), OUT_META);
write(path.join(tmp, 'job.sh'), 'parent job');
const outsideIntact = () => read(path.join(OUT, 'job.sh')) === 'outside job' && read(path.join(OUT, 'meta.json')) === OUT_META
  && read(path.join(OUT, 'escape', 'job.sh')) === 'escape job' && read(path.join(OUT, 'escape', 'meta.json')) === OUT_META
  && read(path.join(tmp, 'job.sh')) === 'parent job';

// --fetch: run ids with path components are refused before anything is created or copied
const ID = '20261208T221341Z-38ba0088cad0';
for (const id of ['..', '../outside', 'a/b', '../../x', '.hidden', 'x/../..', '', 'night-w6-mm', `${ID}/..`, `../${ID}`]) {
  const r = run(['--fetch', id]);
  check(`--fetch '${id}' refused (exit 2)`, r.status === 2, `exit ${r.status} ${r.stderr.trim().slice(0, 80)}`);
}
check('refused ids created nothing outside', !fs.existsSync(path.join(tmp, 'x')) && !fs.existsSync(path.join(R, 'a')) && outsideIntact());
// --fetch into a result name that is a symlink out of the results directory
fs.symlinkSync(path.join(OUT, 'escape'), path.join(R, ID));
const rf = run(['--fetch', ID]);
check('--fetch into a symlinked result directory refused (exit 1, before rsync)', rf.status === 1 && !/rsync|ssh/i.test(rf.stderr.replace(/refused[^\n]*/g, '')), `exit ${rf.status} ${rf.stderr.trim().slice(0, 120)}`);
check('…and the files it points at are untouched', outsideIntact());
fs.unlinkSync(path.join(R, ID));
fs.symlinkSync(path.join(OUT, 'escape'), path.join(R, 'evil'));
// a valid id whose copy fails: an error, not "results: …"
const rr = run(['--fetch', '20261208T221342Z-38ba0088cad0']);
check('--fetch with a failing rsync exits non-zero', rr.status !== 0 && /rsync failed/.test(rr.stderr), `exit ${rr.status} ${rr.stderr.trim().slice(0, 120)}`);

// --scrub (no MM_HOST): a symlinked result directory, a meta.json / job.sh symlinked out, a clean one, a broken one
write(path.join(R, 'ok', 'job.sh'), 'cmd');
write(path.join(R, 'ok', 'meta.json'), JSON.stringify({ host: 'real-name', command: 'TOKEN=abc npm test --x ', sha: 'abc' }));
write(path.join(R, 'ok', 'run.log'), 'log');
fs.mkdirSync(path.join(R, 'metalink'));
fs.symlinkSync(path.join(OUT, 'meta.json'), path.join(R, 'metalink', 'meta.json'));
fs.mkdirSync(path.join(R, 'joblink'));
fs.symlinkSync(path.join(OUT, 'job.sh'), path.join(R, 'joblink', 'job.sh'));
write(path.join(R, 'broken', 'meta.json'), '{ not json');
write(path.join(R, 'broken', 'job.sh'), 'cmd');
write(path.join(R, 'locked', 'job.sh'), 'cmd');   // job.sh that cannot be removed (read-only directory)
fs.chmodSync(path.join(R, 'locked'), 0o555);
const rs = run(['--scrub'], null);
check('--scrub runs without MM_HOST and exits 1 when it refused something', rs.status === 1, `exit ${rs.status} ${rs.stderr.trim().slice(0, 160)}`);
check('--scrub left every file outside the results directory as it was', outsideIntact());
check('the symlinks themselves are left in place (refused, not followed)', fs.lstatSync(path.join(R, 'evil')).isSymbolicLink()
  && fs.lstatSync(path.join(R, 'metalink', 'meta.json')).isSymbolicLink() && fs.lstatSync(path.join(R, 'joblink', 'job.sh')).isSymbolicLink());
const ok = JSON.parse(read(path.join(R, 'ok', 'meta.json')));
check('a regular result is still cleaned: job.sh gone, host labelled, command masked, other keys kept',
  !fs.existsSync(path.join(R, 'ok', 'job.sh')) && ok.host === 'macmini' && /^env \[3 args, sha256 [0-9a-f]{12}\]$/.test(ok.command) && ok.sha === 'abc' && read(path.join(R, 'ok', 'run.log')) === 'log', JSON.stringify(ok));
check('a job.sh that cannot be removed is reported', fs.existsSync(path.join(R, 'locked', 'job.sh')) && /job\.sh not removed: .*locked/.test(rs.stderr), rs.stderr.trim().slice(0, 200));
check('an unreadable meta.json is reported and left as it is', read(path.join(R, 'broken', 'meta.json')) === '{ not json' && /not cleaned/.test(rs.stderr));
const rs2 = run(['--scrub'], null);
check('a second --scrub changes nothing on the cleaned result', JSON.stringify(JSON.parse(read(path.join(R, 'ok', 'meta.json')))) === JSON.stringify(ok) && rs2.status === 1);
// only the refused entries removed: a clean tree scrubs with exit 0
fs.chmodSync(path.join(R, 'locked'), 0o755);
for (const d of ['evil', 'metalink', 'joblink', 'broken', 'locked', '20261208T221342Z-38ba0088cad0']) fs.rmSync(path.join(R, d), { recursive: true, force: true });
const rs3 = run(['--scrub'], null);
check('a clean results directory scrubs with exit 0', rs3.status === 0 && outsideIntact(), `exit ${rs3.status} ${rs3.stderr.trim()}`);
// remote modes still need MM_HOST
const rh = run(['--status'], null);
check('--status without MM_HOST: exit 2, no ssh', rh.status === 2 && /MM_HOST/.test(rh.stderr), `exit ${rh.status}`);
} catch (e) {
  check('test ran to the end', false, String(e && e.stack || e).slice(0, 300));
} finally {
  try { fs.chmodSync(path.join(R, 'locked'), 0o755); } catch {}
  fs.rmSync(tmp, { recursive: true, force: true });
}
let fail = 0;
for (const r of results) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? '  ' + r.detail : ''}`); }
console.log(`\nremote-run: ${results.length - fail}/${results.length} passed`);
if (fail) process.exit(1);
