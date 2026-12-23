// Windows measuring agent: runs inside the signed-in desktop session (scheduled task gkz-agent, LogonType Interactive), because a browser started
// over ssh lives in an invisible session and its frame rate means nothing. It takes jobs from a folder, one at a time, so that another computer
// can hand out work with scp alone (no port is opened to the network).
//   node agent.mjs <work dir>
//   <work dir>/kuyruk/<name>.json   { "script": "survey.mjs", "args": ["--plan", "x.json"], "env": {} }   (taken in name order, then moved to kuyruk/bitti)
//   <work dir>/log/<name>.log       what the job printed; <work dir>/agent.json: what the agent does now
//   <work dir>/dur                  a file with this name: the running job is stopped and the agent ends (its server and helper with it)
//   <work dir>/kes                  only the running job is stopped
// It also serves <work dir>/surum/<version> on localhost (servers.json: { "5201": "taban" }) and keeps side.ps1 running (sensors, is the player here?).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), W = path.resolve(process.argv[2] || path.join(here, '..'));
const p = (...a) => path.join(W, ...a), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const d of ['kuyruk', 'kuyruk/bitti', 'log', 'sonuc']) fs.mkdirSync(p(d), { recursive: true });
for (const f of ['dur', 'kes']) fs.rmSync(p(f), { force: true });
const say = (t) => fs.appendFileSync(p('log', 'agent.log'), `${new Date().toLocaleString('sv')} ${t}\n`);
const kill = (c) => { if (c && c.exitCode === null) try { execFileSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
const run = (cmd, args, log, env = {}) => {
  const fd = fs.openSync(p('log', log), 'a');
  const c = spawn(cmd, args, { cwd: here, stdio: ['ignore', fd, fd], windowsHide: true, env: { ...process.env, ...env } });
  c.on('error', (e) => say(`${log}: ${e.message}`)); c.on('close', () => fs.closeSync(fd)); return c;
};

const servers = new Map(); let side = null;
function keepUp() {
  let want = {}; try { want = JSON.parse(fs.readFileSync(p('servers.json'), 'utf8')); } catch { /* none yet */ }
  for (const [port, v] of Object.entries(want)) {
    const s = servers.get(port); if (s && s.v === v && s.c.exitCode === null) continue;
    if (s) kill(s.c);
    servers.set(port, { v, c: run(process.execPath, [p('bin', 'tools', 'serve.mjs'), port, '--loopback', '--root', p('surum', v)], `server-${port}.log`) }); say(`server ${port} -> ${v}`);
  }
  for (const [port, s] of servers) if (!want[port]) { kill(s.c); servers.delete(port); }
  if (!side || side.exitCode !== null) side = run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'side.ps1'), '-Out', p('side.jsonl')], 'side.log');
}

say('agent started');
for (;;) {
  keepUp();
  if (fs.existsSync(p('dur'))) break;
  const next = fs.readdirSync(p('kuyruk')).filter((f) => f.endsWith('.json')).sort()[0];
  fs.writeFileSync(p('agent.json'), JSON.stringify({ at: new Date().toISOString(), pid: process.pid, job: null, waiting: fs.readdirSync(p('kuyruk')).length - 1 }));
  if (!next) { await sleep(1000); continue; }
  const name = next.replace(/\.json$/, ''); let job;
  try { job = JSON.parse(fs.readFileSync(p('kuyruk', next), 'utf8')); } catch { await sleep(1000); try { job = JSON.parse(fs.readFileSync(p('kuyruk', next), 'utf8')); } catch (e) { say(`${name}: ${e.message}`); fs.renameSync(p('kuyruk', next), p('kuyruk/bitti', `${name}.bad`)); continue; } }
  say(`${name} started`); const t0 = Date.now();
  const c = run(process.execPath, [path.resolve(here, job.script), ...(job.args || [])], `${name}.log`, job.env);
  while (c.exitCode === null && c.signalCode === null) {
    fs.writeFileSync(p('agent.json'), JSON.stringify({ at: new Date().toISOString(), pid: process.pid, job: name, secs: Math.round((Date.now() - t0) / 1000) }));
    if (fs.existsSync(p('dur')) || fs.existsSync(p('kes'))) { fs.rmSync(p('kes'), { force: true }); kill(c); say(`${name} cut`); }
    await sleep(1000); keepUp();
  }
  say(`${name} ended with ${c.exitCode} after ${Math.round((Date.now() - t0) / 1000)} s`);
  try { fs.renameSync(p('kuyruk', next), p('kuyruk/bitti', next)); } catch { /* removed meanwhile */ }
}
for (const s of servers.values()) kill(s.c);
kill(side); say('agent ended'); fs.writeFileSync(p('agent.json'), JSON.stringify({ at: new Date().toISOString(), ended: true }));
process.exit(0);
