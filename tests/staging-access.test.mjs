// tools/deploy/staging_access.sh with a stand-in for ssh, curl and aws and a home folder of its own: the home's address is followed,
// and nothing is published while it is the same, the machine at home is silent or what it says is no public address.
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const script = path.resolve(import.meta.dirname, '../tools/deploy/staging_access.sh'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-access-')), bin = path.join(dir, 'bin'), conf = path.join(dir, '.config/gokyuzu');
fs.mkdirSync(bin); fs.mkdirSync(conf, { recursive: true });
const put = (name, text) => fs.writeFileSync(path.join(bin, name), '#!/bin/bash\n' + text, { mode: 0o755 }), at = (n) => path.join(dir, n), read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
put('ssh', `[ -s "${at('home')}" ] || exit 255; cat "${at('home')}"`);
put('curl', `cat "${at('here')}"`);
put('aws', `echo "$2" >> "${at('calls')}"; [ -e "${at('down')}" ] && exit 1; for a in "$@"; do case "$a" in fileb://*) cp "\${a#fileb://}" "${at('code')}";; esac; done; echo ETAG`);
const run = (...args) => spawnSync('/bin/bash', [script, ...args], { env: { HOME: dir, TMPDIR: dir, PATH: `${bin}:/usr/bin:/bin` }, encoding: 'utf8' });
const says = (ip) => fs.writeFileSync(at('home'), ip), allowed = () => JSON.parse((/ALLOW = (\[.*\])/.exec(read(at('code'))) || [, '[]'])[1].replaceAll("'", '"')).sort();
const calls = () => { const n = read(at('calls')).split('\n').filter(Boolean).length; fs.rmSync(at('calls'), { force: true }); return n; }, home = () => read(path.join(conf, 'staging_home_ip')).trim();
const hand = '198.51.100.7'; fs.writeFileSync(path.join(conf, 'staging_ips'), hand + '\n');

says('203.0.113.5\n'); let r = run('--home');
assert.equal(r.status, 0, r.stderr); assert.deepEqual(allowed(), [hand, '203.0.113.5']); assert.equal(home(), '203.0.113.5'); assert.equal(calls(), 3);
assert.ok(!r.stdout.includes('203.0.113.5'), 'the log holds no address');
run('--home'); assert.equal(calls(), 0, 'the same address: AWS is not asked');
says('203.0.113.99'); run('--home'); assert.deepEqual(allowed(), [hand, '203.0.113.99'], 'the new address takes the old one\'s place, the ones added by hand stay'); calls();
for (const odd of ['', '<html>busy</html>', '100.101.102.103', '192.168.1.4', '10.0.0.8', '172.20.1.1', '999.1.1.1', '08.8.8.8.8', "1.2.3.4','5.6.7.8"]) {
  says(odd); r = run('--home'); assert.equal(r.status, 0); assert.equal(calls(), 0, `nothing is published for "${odd}"`); assert.equal(home(), '203.0.113.99');
}
says('203.0.113.42'); fs.writeFileSync(at('down'), ''); r = run('--home'); assert.equal(r.status, 1); assert.equal(home(), '203.0.113.99', 'not published: not noted as done'); calls();
fs.rmSync(at('down')); run('--home'); assert.deepEqual(allowed(), [hand, '203.0.113.42'], 'the next run makes up for it'); calls();
fs.writeFileSync(at('here'), '203.0.113.200\n'); r = run(); assert.equal(r.status, 0, r.stderr); assert.deepEqual(allowed(), [hand, '203.0.113.200', '203.0.113.42'], 'by hand: the home stays allowed');
fs.rmSync(path.join(conf, 'staging_home_ip')); assert.equal(run().status, 0, 'by hand without a home address'); assert.equal(run('--list').stdout.trim().split('\n').length, 2); calls();
assert.equal(run('--hmoe').status, 2, 'a mistyped option adds nothing'); assert.equal(calls(), 0);
assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.lock')), 'no lock left behind');
fs.rmSync(dir, { recursive: true }); console.log('PASS staging access: the home address is followed over Tailscale, nothing else opens the gate');
