// The lock of tools/online/home.mjs: it never takes or removes another job's, and takes over what it left behind itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { takeLock, freeLock } from '../tools/online/home.mjs';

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

  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  fs.writeFileSync(note, `online oda ${dead} 12:00\n`);
  assert.equal(takeLock(dir), null, 'left behind by a room that was killed');
  freeLock(dir);
  assert.ok(!fs.existsSync(dir));
} finally { fs.rmSync(box, { recursive: true, force: true }); }
console.log('PASS the lock of the home room');
