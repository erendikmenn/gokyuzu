// The scripts the room server's machine is set up with (infra/online/terraform/boot.sh): they are whole, and a version that does not
// answer gives way to the one before it. Run with stand-ins for the machine's commands.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// as Terraform's templatefile writes it
const text = readFileSync(new URL('../infra/online/terraform/boot.sh', import.meta.url), 'utf8').replace(/(?<!\$)\$\{[a-z_0-9]+\}/g, 'x').replaceAll('$${', '${');
const whole = (s, what) => { const r = spawnSync('bash', ['-n'], { input: s, encoding: 'utf8' }); assert.equal(r.status, 0, `${what}: ${r.stderr}`); };
whole(text, 'boot.sh');
assert.ok(Buffer.byteLength(text) < 15000, 'user data may hold 16 KB');
const scripts = Object.fromEntries([...text.matchAll(/cat > \/usr\/local\/bin\/(online-\w+) <<'C'\n([\s\S]*?)\nC\n/g)].map((m) => [m[1], m[2]]));
assert.deepEqual(Object.keys(scripts).sort(), ['online-geo', 'online-keep', 'online-minute', 'online-rest', 'online-update']);
for (const [name, s] of Object.entries(scripts)) { whole(s, name); if (/\baws /.test(s)) assert.match(s, /export AWS_REGION=/, `${name}: the CLI's own guess is wrong in a Local Zone`); }

const dir = mkdtempSync(join(tmpdir(), 'online-machine-')), bin = join(dir, 'bin');
mkdirSync(bin);
const stand = (name, body) => { writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
stand('aws', 'cp "$STORE" "$4"');
stand('systemctl', 'echo "$(cat server.mjs)" >> ran; if grep -q good server.mjs; then echo 1 > up; else echo 0 > up; fi');
stand('curl', '[ "$(cat up)" = 1 ]');
stand('find', 'echo there');
stand('sleep', 'true');
const update = scripts['online-update'].replace('cd /opt/online', `cd '${dir}'`).replace('/usr/bin/node-22', `'${process.execPath}'`);
const store = join(dir, 'store'), run = (version) => {
  writeFileSync(store, version);
  const r = spawnSync('bash', ['-c', update], { encoding: 'utf8', env: { ...process.env, STORE: store, PATH: `${bin}:${process.env.PATH}` } });
  return [r.status, readFileSync(join(dir, 'server.mjs'), 'utf8'), readFileSync(join(dir, 'up'), 'utf8').trim()];
};
assert.deepEqual(run('"good 1";'), [0, '"good 1";', '1']);
assert.deepEqual(run('"bad 2";'), [1, '"good 1";', '1'], 'the one before it runs again');
assert.deepEqual(run('"good 3";'), [0, '"good 3";', '1']);
assert.deepEqual(run('not a program ('), [1, '"good 3";', '1'], 'one that cannot be read never starts');
assert.equal(readFileSync(join(dir, 'ran'), 'utf8').split('\n').filter(Boolean).length, 4);
console.log('online-machine: ok');
