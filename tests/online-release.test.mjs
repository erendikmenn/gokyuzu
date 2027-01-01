// The rooms' address in a release (tools/deploy/rooms.mjs, infra/security/headers_policy.py): only the site it is set for gets it, and only
// that site's pages may connect there.   Run: node tests/online-release.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'online-release-')), file = join(dir, 'deploy.env'), root = fileURLToPath(new URL('..', import.meta.url)), env = { ...process.env, GOKYUZU_DEPLOY_ENV: file, PYTHONDONTWRITEBYTECODE: '1' };
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, env, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr }; };
const rooms = (target) => run(process.execPath, ['--input-type=module', '-e', `import { roomsFor } from './tools/deploy/rooms.mjs'; console.log(roomsFor(${JSON.stringify(target)}));`]);
const csp = (target) => run('python3', ['-c', `import sys; sys.path.insert(0, 'infra/security'); import headers_policy as h; print(h.csp_for(${JSON.stringify(target)}))`]);
const connects = (r) => r.out.split('; ').find((d) => d.startsWith('connect-src '));
try {
  writeFileSync(file, ''); assert.deepEqual([rooms('staging').out, rooms('production').out], ['', '']); const plain = csp('staging'); assert.ok(plain.ok, plain.err); assert.equal(csp('production').out, plain.out);
  writeFileSync(file, 'ROOMS_STAGING=https://rooms.example.com\nROOMS_MEMBERS=https://members.example.com\n');
  assert.equal(rooms('staging').out, 'https://rooms.example.com'); assert.equal(rooms('production').out, ''); assert.equal(rooms('local').out, '');
  assert.equal(csp('production').out, plain.out, 'the other site is as it was');
  assert.equal(connects(csp('staging')), `${connects(plain)} https://rooms.example.com wss://rooms.example.com https://members.example.com`);
  assert.equal(csp('staging').out.replace(connects(csp('staging')), ''), plain.out.replace(connects(plain), ''), 'nothing else is opened');
  writeFileSync(file, 'ROOMS_STAGING=https://rooms.example.com\n'); assert.equal(csp('staging').ok, false, 'rooms nobody could sign in to');
  for (const bad of ['http://rooms.example.com', 'https://rooms.example.com/x', 'https://*.example.com', "https://a.example.com; script-src *"]) { writeFileSync(file, `ROOMS_STAGING=${bad}\nROOMS_MEMBERS=https://members.example.com\n`); assert.equal(rooms('staging').ok, false, bad); assert.equal(csp('staging').ok, false, bad); }
} finally { rmSync(dir, { recursive: true }); }
console.log('online-release ok');
