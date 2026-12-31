// tools/online/home.mjs: its lock never takes or removes another job's, and whichever way the room ends nothing stays behind.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { takeLock, freeLock, roomOpen } from '../tools/online/home.mjs';

const box = fs.mkdtempSync(path.join(os.tmpdir(), 'online-home-')), dir = path.join(box, 'lock'), note = path.join(dir, 'sahip');
try {
  assert.equal(takeLock(dir), null);
  assert.match(takeLock(dir), /^online oda \d+ /, 'open twice');
  freeLock(dir, process.pid + 1);
  assert.ok(fs.existsSync(dir), 'another room keeps its lock');
  freeLock(dir);
  assert.ok(!fs.existsSync(dir));

  fs.mkdirSync(dir);
  assert.ok(takeLock(dir), 'a lock without a name is somebody\'s');
  fs.writeFileSync(note, 'suite 1 12:00\n');
  assert.equal(takeLock(dir), 'suite 1 12:00');
  freeLock(dir);
  assert.equal(fs.readFileSync(note, 'utf8'), 'suite 1 12:00\n');
  fs.rmSync(note); fs.writeFileSync(path.join(dir, 'who'), 'under another name\n');
  assert.equal(takeLock(dir), 'under another name');
  assert.ok(roomOpen(`online oda ${process.pid} 1.1.2026 12:00:00`).alive && !roomOpen('online oda: a job about it').pid && !roomOpen('online oda 8 players').pid && !roomOpen(null).pid);

  // The script itself, on a game of three files without packages, with a lock of its own (the real one belongs to this computer's jobs).
  const game = path.join(box, 'game'), tmp = path.join(box, 'tmp'), lock = path.join(box, 'shared'), script = path.join(box, 'home.mjs'), port = 20000 + process.pid % 10000;
  const source = fs.readFileSync(new URL('../tools/online/home.mjs', import.meta.url), 'utf8'), own = source.replace("'/tmp/irtifa-agir-is'", JSON.stringify(lock));
  assert.notEqual(own, source, 'never the real lock');
  fs.writeFileSync(script, own); fs.mkdirSync(tmp); fs.mkdirSync(path.join(game, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(game, 'tools/serve.mjs'), `import http from 'node:http'; http.createServer((q, r) => r.end('{"online":true}')).listen(Number(process.argv[2]));`);
  fs.writeFileSync(path.join(game, 'package.json'), '{"name":"game","version":"1.0.0","type":"module"}');
  fs.writeFileSync(path.join(game, 'package-lock.json'), '{"name":"game","version":"1.0.0","lockfileVersion":3,"packages":{"":{"name":"game","version":"1.0.0"}}}');
  for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'game']]) execFileSync('git', a, { cwd: game });
  setTimeout(() => { console.error('the room did not end'); process.exit(1); }, 120e3).unref();
  const until = async (what, is) => { for (let i = 0; i < 300; i++) { if (await is()) return; await new Promise((yes) => setTimeout(yes, 100)); } assert.fail(`never: ${what}`); };
  const start = (...more) => {
    const c = spawn(process.execPath, [script, '--ref', 'HEAD', '--port', String(port), ...more], { cwd: game, env: { ...process.env, TMPDIR: tmp, npm_config_offline: 'true', npm_config_update_notifier: 'false', npm_config_cache: path.join(box, 'npm') } });
    c.said = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { c.said += d; });
    c.over = new Promise((yes) => c.once('close', yes));
    return c;
  };
  const opened = (c) => until(`open: ${c.said}`, () => c.said.includes('Oda sunucusu açık'));
  const nothingLeft = () => until('nothing left', async () => !fs.readdirSync(tmp).some((f) => f.startsWith('irtifa-oda-')) && !(await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)));

  const first = start(); await opened(first);
  assert.ok(fs.readFileSync(path.join(lock, 'sahip'), 'utf8').startsWith(`online oda ${first.pid} `));
  const second = start(); assert.equal(await second.over, 1); assert.match(second.said, /zaten açık/);
  first.stdin.write('\n'); assert.equal(await first.over, 0); await nothingLeft(); assert.ok(!fs.existsSync(lock), 'Enter');

  const killed = start(); await opened(killed); killed.kill('SIGKILL'); await killed.over;
  await nothingLeft(); await until('the lock of a killed room', () => !fs.existsSync(lock));

  fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'sahip'), `online oda ${killed.pid} 1.1.2026 12:00:00\n`);
  const after = start(); await opened(after); after.kill('SIGHUP'); assert.equal(await after.over, 0, 'a closed window'); await nothingLeft(); assert.ok(!fs.existsSync(lock), 'a lock left behind by a room that is gone');

  fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'sahip'), 'suite 1 12:00\n');
  const asked = start(); assert.equal(await asked.over, 1); assert.match(asked.said, /suite 1 12:00/); assert.ok(!asked.said.includes('Oda sunucusu açık'));
  for (const stop of [(c) => c.stdin.end(), (c) => c.kill('SIGKILL')]) {
    const forced = start('--force'); await opened(forced); stop(forced); await forced.over; await nothingLeft();
    assert.equal(fs.readFileSync(path.join(lock, 'sahip'), 'utf8'), 'suite 1 12:00\n', 'another job\'s lock, also after a forced room');
  }
} finally { fs.rmSync(box, { recursive: true, force: true }); }
console.log('PASS the home room: its lock, and nothing left behind');
