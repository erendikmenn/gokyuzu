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
stand('aws', '[ ! -e away ] || { mv away back; exit 1; }; cp "$STORE" "$4"');
stand('systemctl', 'echo "$(cat server.mjs)" >> ran; if grep -q good server.mjs; then echo 1 > up; else echo 0 > up; fi');
stand('curl', '[ "$(cat up)" = 1 ]');
stand('find', 'echo there');
stand('sleep', 'true'); stand('flock', 'true');
const update = scripts['online-update'].replace('cd /opt/online', `cd '${dir}'`).replace('/run/online-update.lock', `'${join(dir, 'lock')}'`).replace('/usr/bin/node-22', `'${process.execPath}'`);
const store = join(dir, 'store'), run = (version) => {
  writeFileSync(store, version);
  const r = spawnSync('bash', ['-c', update], { encoding: 'utf8', env: { ...process.env, STORE: store, PATH: `${bin}:${process.env.PATH}` } });
  return [r.status, readFileSync(join(dir, 'server.mjs'), 'utf8'), readFileSync(join(dir, 'up'), 'utf8').trim()];
};
assert.deepEqual(run('"good 1";'), [0, '"good 1";', '1']);
writeFileSync(join(dir, 'away'), ''); assert.deepEqual(run('"good 1b";'), [0, '"good 1b";', '1'], 'the store not to be had at first');
assert.deepEqual(run('"bad 2";'), [1, '"good 1b";', '1'], 'the one before it runs again');
assert.deepEqual(run('"good 3";'), [0, '"good 3";', '1']);
assert.deepEqual(run('not a program ('), [1, '"good 3";', '1'], 'one that cannot be read never starts');
assert.equal(readFileSync(join(dir, 'ran'), 'utf8').split('\n').filter(Boolean).length, 5);

// ---- what is kept: the rooms' own files are read as their user, never by root, which would follow a link there
{
  const logs = join(dir, 'log'), kept = join(dir, 'kept'), day = new Date().toISOString().slice(0, 10); mkdirSync(logs); mkdirSync(kept);
  writeFileSync(join(logs, `${day}.jsonl`), 'today\n'); writeFileSync(join(logs, 'summary.jsonl'), 'all\n');
  stand('timeout', 'shift; "$@"'); stand('runuser', `echo "$@" >> '${join(dir, 'asked')}'; [ "$1 $2 $3" = "-u online --" ] || exit 1; shift 3; "$@"`);
  stand('aws', `echo "$@" >> '${join(dir, 'aws')}'; [ "$2" != cp ] || cp "$3" "${kept}/$(basename "$4")"`); stand('journalctl', 'echo said');
  const keep = scripts['online-keep'].replaceAll('/var/lib/online/log', logs); assert.doesNotMatch(keep.replace(/own (test|gzip|cat)[^&;]*/g, '').replace(/[FS]=[^;]*;/g, ''), new RegExp(`${logs}|\\$F|\\$S`), 'nothing else touches them');
  const r = spawnSync('bash', ['-c', keep, 'online-keep', 'journal'], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }); assert.equal(r.status, 0, r.stderr);
  const open = (f) => spawnSync('gzip', ['-dc', join(kept, f)], { encoding: 'utf8' }).stdout; assert.equal(open(`${day}.jsonl.gz`), 'today\n'); assert.equal(readFileSync(join(kept, 'summary.jsonl'), 'utf8'), 'all\n');
  assert.match(readFileSync(join(dir, 'aws'), 'utf8'), /s3 sync \/var\/lib\/caddy\/ .*--no-follow-symlinks/);
  const unit = text.match(/online-geo\.service <<'C'\n([\s\S]*?)\nC\n/)[1]; assert.match(unit, /^User=online$/m); assert.doesNotMatch(scripts['online-geo'], /chown/);
}
// ---- whoever proves an address gets a password nobody knows (proved.mjs), with a stand-in for Amazon's library
{
  const did = []; globalThis.__did = did;
  const sdk = `data:text/javascript,${encodeURIComponent("const c = (n) => class { constructor(a) { Object.assign(this, { n, a }); } }; export const AdminSetUserPasswordCommand = c('password'), AdminUserGlobalSignOutCommand = c('out'); export class CognitoIdentityProviderClient { async send(x) { globalThis.__did.push([x.n, x.a]); await globalThis.__then?.(x); } }").replaceAll("'", '%27')}`;
  const source = readFileSync(new URL('../infra/online/terraform/proved.mjs', import.meta.url), 'utf8').replace('@aws-sdk/client-cognito-identity-provider', sdk), { handler } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  const e = (triggerSource) => ({ triggerSource, userPoolId: 'p', userName: 'u' }), run1 = async (t) => { did.length = 0; const ev = e(t), at = performance.now(); assert.equal(await handler(ev), ev); return [did.map(([n]) => n), performance.now() - at]; };
  const [up, took] = await run1('PostConfirmation_ConfirmSignUp'); assert.deepEqual(up, ['password', 'out']); assert.ok(took > 900 && took < 4000); const first = did[0][1]; assert.ok(first.Permanent && first.Password.length > 60 && first.UserPoolId === 'p' && first.Username === 'u');
  assert.deepEqual((await run1('PostAuthentication_Authentication'))[0], ['password'], 'its own session goes on'); assert.notEqual(did[0][1].Password, first.Password); assert.deepEqual((await run1('PostConfirmation_ConfirmForgotPassword'))[0], []);
  // it fails, or nobody answers: whose it was is in the log, and the sign-in hears of a failure
  const said = [], err = console.error; console.error = (...a) => said.push(a.join(' ')); globalThis.__then = () => { throw Object.assign(new Error('no'), { name: 'TooManyRequestsException' }); }; await assert.rejects(handler(e('PostAuthentication_Authentication'))); assert.deepEqual(said, ['PostAuthentication_Authentication u TooManyRequestsException']);
  said.length = 0; globalThis.__then = () => new Promise((r) => setTimeout(r, 4300)); await handler(e('PostAuthentication_Authentication')); assert.deepEqual(said, ['PostAuthentication_Authentication u no answer']); console.error = err; globalThis.__then = null;
  const pool = readFileSync(new URL('../infra/online/terraform/members.tf', import.meta.url), 'utf8'); for (const t of ['post_confirmation', 'post_authentication']) assert.match(pool, new RegExp(`${t}\\s*= aws_lambda_function\\.proved\\.arn`)); assert.match(pool, /configuration_set\s*= aws_sesv2_configuration_set\.codes/);
}
// ---- what came back: only what Amazon holds against the account counts, and no address is written (count.mjs)
{
  process.env.NAME = 'irtifa-online'; const { handler, counts } = await import('../infra/online/terraform/count.mjs'), to = (a) => [{ emailAddress: a }];
  const back = (bounceType, bounceSubType, a = 'x@mail.example') => ({ eventType: 'Bounce', bounce: { bounceType, bounceSubType, bouncedRecipients: to(a) } }), spam = (complaintSubType, a = 'x@mail.example') => ({ eventType: 'Complaint', complaint: { complaintSubType, complainedRecipients: to(a) } });
  for (const s of ['General', 'NoEmail', 'Suppressed']) assert.equal(counts(back('Permanent', s)), 'Back'); assert.equal(counts(spam(null)), 'Spam');
  for (const e of [back('Permanent', 'OnAccountSuppressionList'), back('Permanent', 'OnTenantSuppressionList'), back('Permanent', 'EmailValidationSuppressed'), back('Transient', 'AutoReply'), back('Transient', 'MailboxFull'), back('Undetermined', 'Undetermined'), back('Permanent', 'General', 'bounce+1@simulator.amazonses.com'), spam('OnAccountSuppressionList'), spam(null, 'complaint@simulator.amazonses.com'), { eventType: 'Delivery' }]) assert.equal(counts(e), null, JSON.stringify(e));
  assert.equal(counts(back('Permanent', 'General', 'x@simulator.amazonses.com.evil.example')), 'Back');
  const out = [], write = process.stdout.write; process.stdout.write = (x) => { out.push(x); return true; }; try { await handler({ Records: [back('Permanent', 'General'), back('Transient', 'AutoReply'), spam(null)].map((e) => ({ Sns: { Message: JSON.stringify(e) } })) }); const log = console.log; console.log = () => {}; await handler({ Records: [{ Sns: { Message: 'Successfully validated SNS topic.' } }] }); console.log = log; assert.equal(out.length, 3); } finally { process.stdout.write = write; }
  const [a, b, c] = out.map((x) => JSON.parse(x)); assert.ok(out.every((x) => x.endsWith('}\n') && !x.includes('@'))); assert.equal(a.Back, 1); assert.equal(c.Spam, 1); assert.ok(!('_aws' in b)); assert.equal(a._aws.CloudWatchMetrics[0].Namespace, 'irtifa-online'); assert.deepEqual(a._aws.CloudWatchMetrics[0].Metrics, [{ Name: 'Back', Unit: 'Count' }]);
  const mail = readFileSync(new URL('../infra/online/terraform/mail.tf', import.meta.url), 'utf8'); for (const n of ['Back', 'Spam']) assert.match(mail, new RegExp(`metric = "${n}"`));
}
console.log('online-machine: ok');
