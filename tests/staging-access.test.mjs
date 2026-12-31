// tools/deploy/staging_access.sh with a stand-in for ssh, curl and aws and a home folder of its own: the home's address is followed,
// and nothing is published while it is the same, the machine at home is silent or what it says is no public address.
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import vm from 'node:vm';
const script = path.resolve(import.meta.dirname, '../tools/deploy/staging_access.sh'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-access-')), bin = path.join(dir, 'bin'), conf = path.join(dir, '.config/gokyuzu');
fs.mkdirSync(bin); fs.mkdirSync(conf, { recursive: true });
const put = (name, text) => fs.writeFileSync(path.join(bin, name), '#!/bin/bash\n' + text, { mode: 0o755 }), at = (n) => path.join(dir, n), read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
put('ssh', `[ -s "${at('home')}" ] || exit 255; cat "${at('home')}"`);
put('curl', `cat "${at('here')}"`);
put('aws', `echo "$2" >> "${at('calls')}"; [ -e "${at('down')}" ] && exit 1; case "$*" in *FunctionConfig.Comment*) echo 'Gokyuzu staging IP allow-list'; exit;; esac; for a in "$@"; do case "$a" in fileb://*) cp "\${a#fileb://}" "${at('code')}";; esac; done; echo ETAG`);
const run = (...args) => spawnSync('/bin/bash', [script, ...args], { env: { HOME: dir, TMPDIR: dir, PATH: `${bin}:/usr/bin:/bin` }, encoding: 'utf8' });
const says = (ip) => fs.writeFileSync(at('home'), ip), allowed = () => JSON.parse((/ALLOW = (\[.*\])/.exec(read(at('code'))) || [, '[]'])[1].replaceAll("'", '"')).sort();
const calls = () => { const n = read(at('calls')).split('\n').filter(Boolean).length; fs.rmSync(at('calls'), { force: true }); return n; }, home = () => read(path.join(conf, 'staging_home_ip')).trim();
const hand = '198.51.100.7'; fs.writeFileSync(path.join(conf, 'staging_ips'), hand + '\n');

says('203.0.113.5\n'); let r = run('--home');
assert.equal(r.status, 0, r.stderr); assert.deepEqual(allowed(), [hand, '203.0.113.5']); assert.equal(home(), '203.0.113.5'); assert.equal(calls(), 4);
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

// The scheduled job cannot build the art. Stub the one-time build and execute the actual function it publishes.
const art = ['/js/winter.js', '/js/winter.webp', '/js/sky.webp', '/js/title.webp'];
const html = fs.readFileSync(path.join(path.dirname(script), 'winter/page.html'), 'utf8')
  .replace('SCRIPT_URL', art[0]).replace('POSTER_URL', art[1])
  .replace('SKY_URL', art[2]).replace('TITLE_URL', art[3]);
const handler = () => vm.runInNewContext(read(at('code')) + '\nhandler');
const guest = (uri, method = 'GET', querystring = {}) => ({ viewer: { ip: '192.0.2.4' }, request: { uri, method, querystring } });
assert.match(handler()(guest('/')).headers['content-type'].value, /^text\/plain/);
fs.writeFileSync(path.join(conf, 'deploy.env'), 'S3_BUCKET_STAGING=stage-fixture\n', { mode: 0o600 });
fs.writeFileSync(at('page'), 'var PAGE = ' + JSON.stringify({ art, html }) + ';\n');
put('node', `mkdir "$2/js"; touch "$2/js/winter.js" "$2/js/winter.webp" "$2/js/sky.webp" "$2/js/title.webp"; cp "${at('page')}" "$2/page.js"`);
fs.writeFileSync(at('here'), '198.51.100.66');
r = run('--page');
assert.equal(r.status, 0, r.stderr);
assert.deepEqual(allowed(), [hand, '203.0.113.200'], 'a page update never adds the publishing machine');
assert.equal(read(at('calls')), 'describe-function\ncp\ncp\ncp\ncp\ndescribe-function\ndescribe-function\nupdate-function\npublish-function\n');
calls();
const gate = handler();
const user = { viewer: { ip: hand }, request: { uri: '/api/game', method: 'POST' } };
assert.equal(gate(user), user.request);
for (const uri of art) for (const method of ['GET', 'HEAD']) {
  const event = guest(uri, method);
  assert.equal(gate(event), event.request);
}
for (const event of [guest('/'), guest('/js/game.js'), guest('/api/'), guest('/assets/plane.glb'),
  guest(art[0] + '/extra'), guest(art[0], 'POST'), guest(art[1], 'GET', { versionId: {value:'past'} })]) {
  const result = gate(event);
  assert.equal(result.statusCode, 403);
  assert.equal(result.headers['cache-control'].value, 'no-store');
  assert.equal(result.headers['content-type'].value, 'text/html; charset=utf-8');
  assert.equal(result.body.data, html);
  assert.match(result.body.data, /Nice try,/);
  assert.match(result.body.data, /href="https:\/\/fs\.erenailab\.com\/"/);
  assert.ok(!result.body.data.includes(hand));
}
assert.equal(gate(guest('/', 'HEAD')).body, undefined);
says('203.0.113.8'); assert.equal(run('--home').status, 0);
assert.equal(handler()(guest('/')).body.data, html, 'the home refresh keeps the 403');
assert.equal(calls(), 4, 'an address change does not rebuild or upload anything');
fs.writeFileSync(at('down'), '');
assert.notEqual(run('--plain').status, 0);
assert.equal(read(path.join(conf, 'staging-page.js')), read(at('page')), 'failed rollback preserves the page');
fs.rmSync(at('down'));
assert.equal(run('--plain').status, 0);
assert.equal(handler()(guest(art[0])).statusCode, 403, 'rollback also closes the art paths');
assert.match(handler()(guest('/')).headers['content-type'].value, /^text\/plain/);

// The published function that also carries the private bridge: a run by hand edits its ALLOW line only, and takes out no
// address but the one it put in itself.
const other = '198.51.100.20', bridge = `// bridge\nvar ALLOW = ["${other}"];\nvar key = 'test-key';\nfunction handler(event) { return ALLOW.indexOf(event.viewer.ip) !== -1 ? event.request : { statusCode: 403 }; }\n`;
const live = at('live.js'), dev = at('dev.js'), mine = path.join(conf, 'staging_my_ip'), backups = path.join(conf, 'backups');
fs.writeFileSync(live, bridge); fs.writeFileSync(dev, bridge); calls();
put('aws', `echo "$2" >> "${at('calls')}"; a="$*"; file=$(printf '%s\\n' "$@" | sed -n 's/^fileb:\\/\\///p'); fails=$(cat "${at('fails')}" 2>/dev/null)
tag=E$(cat "${at('tag')}"); case "$2" in update-function|test-function|publish-function) case "$a " in *"--if-match $tag "*) ;; *) exit 254;; esac;; esac
[ "$fails" = "$2" ] && exit 254; [ "$fails" = "$2 INT" ] && { kill -INT $PPID; exit 0; }
case "$2" in
  describe-function) case "$a" in *ETag*) echo "$tag";; *Comment*) cat "${at('comment')}";; *) echo '{"Comment":"kept"}';; esac;;
  get-function) for x in "$@"; do case "$x" in /*) out=$x;; esac; done; case "$a" in *LIVE*) cp "${live}" "$out";; *) cp "${dev}" "$out";; esac;;
  update-function) printf '%s\\n' "$@" | grep -qx "file://.*" || exit 254; cp "$(printf '%s\\n' "$@" | sed -n 's/^file:\\/\\///p')" "${at('config')}"; cp "$file" "${dev}"; echo $((\${tag#E} + 1)) > "${at('tag')}"; echo "E$(cat "${at('tag')}")";;
  test-function) case "$a" in *LIVE*) exit 254;; esac; [ -e "${at('broken')}" ] && { echo '{}'; exit; }; [ "$fails" = 'closes for all' ] && { echo '{"response":{"statusCode":403}}'; exit; }; [ "$fails" = 'opens for all' ] && { echo '{"request":{"uri":"/build.json"}}'; exit; }; ip=$(sed 's/.*"ip": "\\([^"]*\\)".*/\\1/' "$file"); if grep '^var ALLOW' "${dev}" | grep -qF "\\"$ip\\""; then echo '{"request":{"uri":"/build.json"}}'; else echo '{"response":{"statusCode":403}}'; fi;;
  publish-function) cp "${dev}" "${live}"; case "$fails" in 'answer lost') exit 254;; 'closed after') kill -HUP $PPID;; killed) kill -KILL $PPID;; esac;;
esac`);
fs.writeFileSync(at('comment'), 'someone else wrote this\n'); fs.writeFileSync(at('tag'), '1\n');
const here = (ip) => { fs.writeFileSync(at('here'), ip); return run(); }, inLive = () => JSON.parse(/ALLOW = (\[.*\]);/.exec(read(live))[1]), body = (t) => t.replace(/^var ALLOW.*$/m, '');
r = here('198.51.100.31'); assert.equal(r.status, 0, r.stderr); assert.deepEqual(inLive(), [other, '198.51.100.31']); assert.equal(read(mine).trim(), '198.51.100.31');
assert.equal(body(read(live)), body(bridge), 'the bridge stays byte for byte'); assert.deepEqual(fs.readdirSync(backups).filter((f) => f.endsWith('.js')).map((f) => read(path.join(backups, f))), [bridge], 'the function before is kept');
assert.equal(read(at('config')).trim(), '{"Comment":"kept"}', 'and so are its description and its key-value store');
calls(); assert.equal(here('198.51.100.31').status, 0); assert.ok(!read(at('calls')).includes('update-function'), 'the same address publishes nothing');
here('198.51.100.32'); assert.deepEqual(inLive(), [other, '198.51.100.32'], 'the new address takes the place of the one before');
here(other); assert.deepEqual(inLive(), [other]); assert.equal(read(mine), '', 'an address that was already listed is not this command\'s');
here('198.51.100.33'); assert.deepEqual(inLive(), [other, '198.51.100.33'], 'so it is not taken out later');
fs.writeFileSync(at('broken'), ''); assert.equal(here('198.51.100.34').status, 1); assert.deepEqual(inLive(), [other, '198.51.100.33'], 'a failed try is not published'); assert.equal(read(dev), read(live), 'and is taken back'); fs.rmSync(at('broken'));
assert.equal(read(mine).trim(), '198.51.100.33');
const stops = (how, ip) => { fs.writeFileSync(at('fails'), how); r = here(ip); fs.rmSync(at('fails')); assert.equal(read(dev), read(live), `no draft is left behind: ${how}`); return r.status; };
for (const how of ['update-function', 'test-function', 'opens for all', 'closes for all', 'publish-function', 'publish-function INT']) {
  assert.notEqual(stops(how, '198.51.100.34'), 0); assert.deepEqual(inLive(), [other, '198.51.100.33']); assert.equal(read(mine), '198.51.100.33\n');
}
// AWS published, but this computer never heard of it: the address is noted all the same, so the next run takes it out.
assert.equal(stops('answer lost', '198.51.100.35'), 0, r.stderr); assert.deepEqual(inLive(), [other, '198.51.100.35']); assert.equal(read(mine), '198.51.100.35\n');
assert.notEqual(stops('closed after', '198.51.100.36'), 0); assert.deepEqual(inLive(), [other, '198.51.100.36']); assert.equal(read(mine), '198.51.100.36\n');
assert.notEqual(stops('killed', '198.51.100.33'), 0); assert.equal(read(mine), '198.51.100.33\n198.51.100.36\n', 'both are noted before AWS is asked');
fs.writeFileSync(live, read(live).replace('"198.51.100.33"', '"198.51.100.36", "198.51.100.33"')); fs.writeFileSync(dev, read(live)); here('198.51.100.33'); assert.deepEqual(inLive(), [other, '198.51.100.33'], 'every address of a run that was killed goes'); assert.equal(read(mine), '198.51.100.33\n');
fs.appendFileSync(dev, '// someone is editing\n'); assert.equal(here('198.51.100.35').status, 1, 'an unpublished edit of someone else stops it'); assert.deepEqual(inLive(), [other, '198.51.100.33']);
for (const [odd, why] of [[read(live) + 'var ALLOW = ["198.51.100.1"];\n', 'two lists'], [read(live).replace(/ALLOW = .*;/, "ALLOW = ['198.51.100.1'];"), 'a list it cannot read'], [read(live) + '//' + 'x'.repeat(10240), 'no room left']]) {
  const good = read(live); fs.writeFileSync(live, odd); fs.writeFileSync(dev, odd); calls();
  assert.notEqual(here('198.51.100.37').status, 0, why); assert.equal(read(live), odd); assert.ok(!read(at('calls')).includes('update-function'), why); fs.writeFileSync(live, good); fs.writeFileSync(dev, good);
}
const lock = path.join(dir, 'com.gokyuzu.staging-home-ip.lock'); fs.mkdirSync(lock); calls(); assert.notEqual(here('198.51.100.37').status, 0, 'one run at a time'); assert.ok(!read(at('calls')).includes('get-function')); fs.rmdirSync(lock);
put('curl', 'exit 7'); r = run(); assert.notEqual(r.status, 0); assert.match(r.stderr, /Genel IP/, 'no network: it says so'); put('curl', `cat "${at('here')}"`);
const kept = read(live).replace('", "', '","'); fs.writeFileSync(live, kept); fs.writeFileSync(dev, kept); says('203.0.113.77');
for (const comment of ['someone else wrote this', 'a description of tomorrow', '']) {
  fs.writeFileSync(at('comment'), comment + '\n'); calls();
  for (const option of ['--home', '--plain', '--page']) { assert.notEqual(run(option).status, 0); assert.equal(read(live), kept, `${option} never overwrites the bridge ("${comment}")`); }
  assert.ok(!/^cp$|update|publish|create/m.test(read(at('calls')))); assert.equal(here('198.51.100.33').status, 0); assert.equal(read(live), kept, 'a function this script did not write is only edited');
}

// No function yet (a new account): the first run writes it.
put('aws', `echo "$2" >> "${at('calls')}"; case "$2" in describe-function) [ -e "${at('down')}" ] || echo 'An error occurred (NoSuchFunctionExists)' >&2; exit 254;; list-functions) echo None;; create-function) for a in "$@"; do case "$a" in fileb://*) cp "\${a#fileb://}" "${at('code')}";; esac; done; echo E1;; esac`);
fs.rmSync(at('code')); calls(); fs.writeFileSync(at('down'), ''); assert.notEqual(here('198.51.100.36').status, 0, 'no answer is not an empty account'); assert.ok(!read(at('calls')).includes('create'));
fs.rmSync(at('down')); r = here('198.51.100.36'); assert.equal(r.status, 0, r.stderr); assert.ok(allowed().includes('198.51.100.36')); assert.match(read(at('calls')), /create-function\npublish-function\n$/);

assert.ok(![...fs.readdirSync(dir), ...fs.readdirSync(conf)].some((f) => /\.lock$|^\.gate/.test(f)), 'no lock and no copy of the gate left behind');
fs.rmSync(dir, { recursive: true }); console.log('PASS staging access: the home address is followed over Tailscale, nothing else opens the gate, the private bridge is kept');
