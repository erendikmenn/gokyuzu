// The scripts the room server's machine is set up with (infra/online/terraform/boot.sh): they are whole, and a version that does not
// answer gives way to the one before it. Run with stand-ins for the machine's commands.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// as Terraform's templatefile writes it
const text = readFileSync(new URL('../infra/online/terraform/boot.sh', import.meta.url), 'utf8').replace(/(?<!\$)\$\{[a-z_0-9]+\}/g, 'x').replaceAll('$${', '${');
const whole = (s, what) => { const r = spawnSync('bash', ['-n'], { input: s, encoding: 'utf8' }); assert.equal(r.status, 0, `${what}: ${r.stderr}`); };
whole(text, 'boot.sh');
assert.ok(Buffer.byteLength(text) < 15000, 'user data may hold 16 KB');
const scripts = Object.fromEntries([...text.matchAll(/cat > \/usr\/local\/bin\/(online-\w+) <<'C'\n([\s\S]*?)\nC\n/g)].map((m) => [m[1], m[2]]));
// (the start itself: an address of its own is asked for again, and a day that is broken in the store is put aside, told, and read as far as it goes)
for (const what of ['T', 'ID']) assert.match(text, new RegExp(`^${what}=\\$\\(try curl `, 'm'));
{
  const at = mkdtempSync(join(tmpdir(), 'online-start-')), bin = join(at, 'bin'), part = text.match(/for F in \/var\/lib\/online\/log\/\*\.gz; do\n[\s\S]*?\ndone\n/)[0].replaceAll('/var/lib/online/log', at); mkdirSync(bin);
  writeFileSync(join(bin, 'aws'), `#!/bin/bash\necho "$@" >> '${join(at, 'did')}'\n`); chmodSync(join(bin, 'aws'), 0o755);
  const packed = (s) => spawnSync('gzip', ['-c'], { input: s }).stdout, long = Array.from({ length: 20000 }, (_, i) => `line ${i * 7919 % 100003}`).join('\n'), go = () => spawnSync('bash', ['-euc', `try() { "$@"; }\n${part}`], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(go().status, 0, 'none yet'); writeFileSync(join(at, 'a.jsonl.gz'), packed('whole\n')); const whole = packed(long); writeFileSync(join(at, 'b.jsonl.gz'), whole.subarray(0, whole.length / 2));
  const r = go(); assert.equal(r.status, 0, r.stderr); assert.equal(readFileSync(join(at, 'a.jsonl'), 'utf8'), 'whole\n'); const half = readFileSync(join(at, 'b.jsonl'), 'utf8'); assert.ok(half.length > 1000 && long.startsWith(half)); assert.deepEqual(readdirSync(at).filter((f) => f.endsWith('.gz')), []);
  const did = readFileSync(join(at, 'did'), 'utf8').trim().split('\n'); assert.equal(did.length, 2); assert.match(did[0], /s3 cp .*b\.jsonl\.gz s3:\/\/x\/logs\/journal\/unread-[\d-]+-b\.jsonl\.gz/); assert.match(did[1], /--metric-name Trouble --value 1/);
}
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
  stand('runuser', 'shift 3; case $1 in gzip|cat) echo half; exit 1;; esac; "$@"'); const again = spawnSync('bash', ['-c', keep, 'online-keep'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }); assert.equal(again.status, 1); assert.equal(open(`${day}.jsonl.gz`), 'today\n', 'half a file never takes the place of a whole one'); assert.equal(readFileSync(join(kept, 'summary.jsonl'), 'utf8'), 'all\n'); stand('runuser', 'shift 3; "$@"');
  stand('aws', 'exit 1'); assert.equal(spawnSync('bash', ['-c', keep, 'online-keep'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }).status, 1, 'a store that takes nothing is no success');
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
// ---- every minute: a program that could not be fetched when the machine was set up is fetched then, and only then
{
  const opt = mkdtempSync(join(tmpdir(), 'online-minute-')), log = join(opt, 'did'); stand('online-update', `echo update >> '${log}'`); stand('timeout', `echo "timeout $1" >> '${log}'; shift; "$@"`); stand('curl', 'exit 1'); stand('date', 'echo 07');
  const minute = scripts['online-minute'].replaceAll('/opt/online/', `${opt}/`).replaceAll('/run/online-silent', join(opt, 'silent')).replaceAll('/run/online-restarts', join(opt, 'restarts')).replaceAll('/usr/local/bin/', ''), go = () => { writeFileSync(log, ''); spawnSync('bash', ['-c', minute], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }); return readFileSync(log, 'utf8'); };
  const starts = (n) => stand('systemctl', `echo ${n}`), kept = (code) => stand('online-keep', `exit ${code}`), told = () => go().split('\n').filter((l) => l.includes('Trouble')).length; starts(0); kept(0);
  assert.equal(go(), 'timeout 120\nupdate\n'); writeFileSync(join(opt, 'server.mjs'), ''); assert.equal(go(), '');
  // it ended by itself and was started again: said once; so are measurements that were not put away, every quarter of an hour
  stand('aws', `echo "aws $*" >> '${log}'`); assert.equal(told(), 0); starts(2); assert.equal(told(), 1); assert.equal(told(), 0); starts(0); assert.equal(told(), 0, 'started anew by hand'); starts(1); assert.equal(told(), 1);
  stand('aws', `echo "aws $*" >> '${log}'; exit 1`); starts(3); assert.equal(told(), 1); stand('aws', `echo "aws $*" >> '${log}'`); assert.equal(told(), 1, 'said again when it could not be said'); assert.equal(told(), 0);
  kept(1); assert.equal(told(), 0); stand('date', 'echo 15'); assert.equal(told(), 1); kept(0); assert.equal(told(), 0);
}
// ---- the codes (mail.tf): what counts as what, twice the same only once, and no address is written (count.mjs)
const mail = readFileSync(new URL('../infra/online/terraform/mail.tf', import.meta.url), 'utf8'), signup = readFileSync(new URL('../infra/online/terraform/signup.tf', import.meta.url), 'utf8');
{
  process.env.NAME = 'irtifa-online'; const { handler, counts } = await import('../infra/online/terraform/count.mjs'), to = (a) => [{ emailAddress: a }];
  const back = (bounceType, bounceSubType, a = 'x@mail.example') => ({ eventType: 'Bounce', bounce: { bounceType, bounceSubType, bouncedRecipients: to(a) } }), spam = (complaintSubType, a = 'x@mail.example') => ({ eventType: 'Complaint', complaint: { complaintSubType, complainedRecipients: to(a) } }), sent = (a, eventType = 'Delivery') => ({ eventType, mail: { destination: [a] } });
  for (const [what, list] of Object.entries({
    Back: [back('Permanent', 'General'), back('Permanent', 'NoEmail'), back('Permanent', 'Suppressed'), back('Permanent', 'General', 'x@simulator.amazonses.com.evil.example')], Spam: [spam(null)], Arrived: [sent('x@mail.example')],
    Lost: [back('Permanent', 'OnAccountSuppressionList'), back('Permanent', 'OnTenantSuppressionList'), back('Permanent', 'EmailValidationSuppressed'), back('Transient', 'MailboxFull'), back('Undetermined', 'Undetermined'), spam('OnAccountSuppressionList'), sent('x@mail.example', 'Reject')],
    null: [back('Transient', 'AutoReply'), back('Permanent', 'General', 'bounce+1@simulator.amazonses.com'), spam(null, 'complaint@simulator.amazonses.com'), sent('success@simulator.amazonses.com'), sent('x@mail.example', 'Send')],
  })) for (const e of list) assert.equal(String(counts(e)), what, JSON.stringify(e));
  const out = [], log = [], say = async (...events) => { const write = process.stdout.write, old = console.log; out.length = log.length = 0; process.stdout.write = (x) => { out.push(x); return true; }; console.log = (x) => log.push(x); try { await handler({ Records: events.map((e) => ({ Sns: { Message: typeof e === 'string' ? e : JSON.stringify(e) } })) }); } finally { process.stdout.write = write; console.log = old; } return out.map((x) => JSON.parse(x)); };
  const [a, b, c] = await say(back('Permanent', 'General'), back('Transient', 'AutoReply'), spam(null)); assert.equal(out.length, 3); assert.ok(out.every((x) => x.endsWith('}\n') && !x.includes('@'))); assert.equal(a.Back, 1); assert.equal(c.Spam, 1); assert.ok(!('_aws' in b)); assert.equal(a._aws.CloudWatchMetrics[0].Namespace, 'irtifa-online'); assert.deepEqual(a._aws.CloudWatchMetrics[0].Metrics, [{ Name: 'Back', Unit: 'Count' }]); assert.deepEqual(a._aws.CloudWatchMetrics[0].Dimensions, [[]]);
  assert.deepEqual(await say('Successfully validated SNS topic.'), []); assert.deepEqual(log, ['no event']);
  const one = { ...back('Permanent', 'General'), mail: { messageId: 'm1' } }; assert.equal((await say(one, one)).length, 1, 'told twice'); assert.equal((await say(one)).length, 0, 'also in another call'); assert.equal((await say({ ...one, mail: { messageId: 'm2' } }, { ...sent('x@mail.example'), mail: { messageId: 'm1', destination: ['x@mail.example'] } })).length, 2, 'another mail, and another thing about the same one');
  const m3 = { mail: { messageId: 'm3' } }; await say({ ...back('Transient', 'AutoReply'), ...m3 }); assert.equal((await say({ ...back('Permanent', 'General'), ...m3 }))[0].Back, 1, 'an automatic answer hides nothing');
  for (const n of ['Arrived', 'Back', 'Spam', 'Lost']) assert.match(mail, new RegExp(`"${n}"`)); assert.match(mail, /matching_event_types = \["DELIVERY", "REJECT", "BOUNCE", "COMPLAINT"\]/);
}
// ---- too many: the alarm calls stop.mjs, which turns away the calls that mail an address somebody typed and no others, until somebody opens it again
{
  const did = []; globalThis.__waf = did;
  const sdk = `data:text/javascript,${encodeURIComponent("const c = (n) => class { constructor(a) { Object.assign(this, { n, a }); } }; export const GetRegexPatternSetCommand = c('get'), UpdateRegexPatternSetCommand = c('put'); export class WAFV2Client { async send(x) { globalThis.__waf.push([x.n, x.a]); if (x.n === 'put' && globalThis.__busy-- > 0) throw Object.assign(new Error('x'), { name: 'WAFOptimisticLockException' }); return { LockToken: 'lock', RegexPatternSet: { Description: 'what it is' } }; } }; export const PutConfigurationSetSendingOptionsCommand = c('mail'); export const SESv2Client = WAFV2Client;").replaceAll("'", '%27')}`;
  const source = readFileSync(new URL('../infra/online/terraform/stop.mjs', import.meta.url), 'utf8'), { handler } = await import(`data:text/javascript,${encodeURIComponent(source.replace('@aws-sdk/client-wafv2', sdk).replace('@aws-sdk/client-sesv2', sdk))}`);
  const calls = mail.match(/mails = "([^"]+)"/)[1], CALLS = JSON.parse(`"${mail.match(/CALLS = "([^"]+)"/)[1].replace('${local.mails}', calls)}"`); Object.assign(process.env, { SET: 'id', NAME: 'set', CALLS, CODES: 'irtifa-online-codes' });
  const log = console.log, said = []; console.log = (...a) => said.push(a.join(' ')); await handler({ alarmData: { alarmName: 'irtifa-online-codes-bounces-hour' } }); await handler({}); globalThis.__busy = 2; await handler({}); assert.equal(said.pop(), 'stopped by hand', 'two at once'); globalThis.__busy = 9; await assert.rejects(handler({})); globalThis.__busy = 0; console.log = log;
  assert.deepEqual(did.slice(0, 2), [['get', { Name: 'set', Id: 'id', Scope: 'REGIONAL' }], ['put', { Name: 'set', Id: 'id', Scope: 'REGIONAL', LockToken: 'lock', Description: 'what it is', RegularExpressionList: [{ RegexString: CALLS }] }]]); assert.deepEqual(said, ['stopped irtifa-online-codes-bounces-hour', 'stopped by hand']);
  // they go on coming back: no code at all, and only then
  assert.ok(did.every(([n]) => n !== 'mail')); did.length = 0; console.log = (...a) => said.push(a.join(' ')); for (const ev of [{ alarmData: { alarmName: 'irtifa-online-codes-all-hour' } }, { alarmData: { alarmName: 'irtifa-online-codes-all-day' } }, { all: true }]) await handler(ev); console.log = log;
  assert.deepEqual(did.map(([n]) => n), ['mail', 'get', 'put', 'mail', 'get', 'put', 'mail', 'get', 'put']); assert.deepEqual(did[0][1], { ConfigurationSetName: 'irtifa-online-codes', SendingEnabled: false }); assert.equal(said.at(-1), 'stopped all by hand');
  const away = (what) => new RegExp(CALLS).test(`AWSCognitoIdentityProviderService.${what}`.toLowerCase());
  const page = [...readFileSync(new URL('../src/online/member.js', import.meta.url), 'utf8').matchAll(/ask\('(\w+)'/g)].map((m) => m[1]); assert.deepEqual([...new Set(page.filter(away))].sort(), ['ResendConfirmationCode', 'SignUp', 'UpdateUserAttributes']); for (const w of ['InitiateAuth', 'RespondToAuthChallenge', 'ConfirmSignUp', 'RevokeToken', 'DeleteUser']) assert.ok(page.includes(w) && !away(w), w);
  // the links between them, which no plan looks at: alarm, leave to call, the set, the rule, and that no apply opens it again
  const block = (text, head) => { const i = text.indexOf(head); assert.ok(i >= 0, head); return text.slice(i, text.indexOf('\n}\n', i)); };
  const alarm = block(mail, 'resource "aws_cloudwatch_metric_alarm" "codes"'), leave = block(mail, 'resource "aws_lambda_permission" "stop"'), set = block(mail, 'resource "aws_wafv2_regex_pattern_set" "stopped"'), rule = signup.slice(signup.indexOf('name     = "stopped"'), signup.indexOf('metric_name                = "${var.name}-stopped"'));
  assert.match(alarm, /alarm_name = "\$\{var\.name\}-codes-\$\{each\.key\}"/); assert.match(alarm, /each\.value\.stop \? \[aws_lambda_function\.mail\["stop"\]\.arn\] : \[\]/); assert.match(leave, /function_name\s*= aws_lambda_function\.mail\["stop"\]/); assert.match(leave, /lambda\.alarms\.cloudwatch\.amazonaws\.com/); assert.match(leave, /:alarm:\$\{var\.name\}-codes-\*"/);
  const words = set.match(/description = "([^"]*)"/)[1]; assert.match(words, /^[\w+=:#@/\-,.][\w+=:#@/\-,.\s]+[\w+=:#@/\-,.]$/, 'WAF takes no other letters, and no plan says so');
  // the share: 30 back and 570 held back close it, 16 back and 584 that arrived do not
  const sum = alarm.match(/expression\s*= "(IF.*)"\n/)[1].replace('${each.value.share}', '0.05'), many = (some, arrived) => Function('IF', 'FILL', 'some', 'arrived', `return ${sum}`)((a, b, c) => (a ? b : c), (a) => a, some, arrived); assert.equal(many(30, 0), 30); assert.equal(many(16, 584), 0); assert.equal(many(31, 569), 31);
  assert.match(set, /ignore_changes = \[regular_expression\]/); assert.match(rule, /block \{/); assert.match(rule, /arn = aws_wafv2_regex_pattern_set\.stopped\.arn/); assert.match(rule, /x-amz-target/); assert.match(rule, /"LOWERCASE"/); assert.match(rule, /Access-Control-Allow-Origin/); assert.match(signup, /SignUpsStoppedException", message = "stopped"/);
  const open = set.match(/regex_string = "([^"]+)"/)[1]; assert.ok(readFileSync(new URL('../tools/online/signups.mjs', import.meta.url), 'utf8').includes(`OPEN = '${open}'`)); for (const w of page) assert.ok(!new RegExp(open).test(`awscognitoidentityproviderservice.${w}`.toLowerCase()));
}
// ---- every warning: what it looks at, from how many on, and that somebody hears of it. A wrong name or number stops nothing else.
{
  const read = (f) => readFileSync(new URL(`../infra/online/terraform/${f}`, import.meta.url), 'utf8'), watch = read('watch.tf'), vars = read('variables.tf'), boot = read('boot.sh');
  const found = {}; for (const text of [mail, signup, watch]) for (const m of text.matchAll(/resource "aws_cloudwatch_metric_alarm" "(\w+)" \{\n([\s\S]*?)\n\}\n/g)) found[m[1]] = m[2];
  const is = (body, key) => body.match(new RegExp(`^  ${key}\\s*= (.+?)(?: #.*)?$`, 'm'))?.[1];
  const table = {      // namespace, metric, what of, sum or highest, seconds, how many times, more (or less) than, and when nothing comes
    silent: ['var.name', '"Answers"', undefined, '"Sum"', '60', '5', '1', '"breaching"'], trouble: ['var.name', '"Trouble"', undefined, '"Sum"', '1200', '1', '0', '"notBreaching"'],
    bounces: ['"AWS/SES"', '"Reputation.BounceRate"', undefined, '"Maximum"', '3600', '1', '0.02', '"ignore"'], bounces_many: ['"AWS/SES"', '"Reputation.BounceRate"', undefined, '"Maximum"', '3600', '1', '0.04', '"ignore"'], complaints: ['"AWS/SES"', '"Reputation.ComplaintRate"', undefined, '"Maximum"', '3600', '1', '0.001', '"ignore"'],
    crowded: ['"AWS/WAFV2"', '"BlockedRequests"', '{ WebACL = aws_wafv2_web_acl.members.name, Region = var.region, Rule = "${var.name}-mail-all" }', '"Sum"', '300', '1', '0', '"notBreaching"'],
    signups: ['"AWS/Cognito"', '"SignUpSuccesses"', '{ UserPool = aws_cognito_user_pool.members.id, UserPoolClient = aws_cognito_user_pool_client.game.id }', '"Sum"', '86400', '1', '1000', '"notBreaching"'],
    proved: ['"AWS/Lambda"', 'each.key', '{ FunctionName = aws_lambda_function.proved.function_name }', '"Sum"', '300', '1', '0', '"notBreaching"'], mail: ['"AWS/Lambda"', '"Errors"', '{ FunctionName = aws_lambda_function.mail[each.key].function_name }', '"Sum"', '300', '1', '0', '"notBreaching"'],
    uncounted: ['each.value.namespace', 'each.value.metric', 'each.value.of', '"Sum"', '300', '1', '0', '"notBreaching"'], codes: [undefined, undefined, undefined, undefined, undefined, '1', 'each.value.most', '"notBreaching"'],
  };
  assert.deepEqual(Object.keys(found).sort(), Object.keys(table).sort(), 'a new warning belongs in this table');
  for (const [name, want] of Object.entries(table)) {
    const b = found[name]; assert.deepEqual(['namespace', 'metric_name', 'dimensions', 'statistic', 'period', 'evaluation_periods', 'threshold', 'treat_missing_data'].map((k) => is(b, k)), want, name);
    assert.equal(is(b, 'comparison_operator'), name === 'silent' ? '"LessThanThreshold"' : '"GreaterThanThreshold"', name); assert.match(is(b, 'alarm_actions'), name === 'codes' ? /, \[aws_sns_topic\.warn\.arn\]\)$/ : /^\[aws_sns_topic\.warn\.arn\]$/, name); assert.doesNotMatch(b, /actions_enabled/, name);
  }
  assert.match(found.silent, /count\s*= var\.running \? 1 : 0/); assert.match(found.proved, /toset\(\["Errors", "Throttles"\]\)/); assert.match(found.mail, /for_each\s*= local\.mail$/m);
  assert.match(found.uncounted, /for f in keys\(local\.mail\) : "\$\{f\}-throttles" => \{ namespace = "AWS\/Lambda", metric = "Throttles", of = \{ FunctionName = aws_lambda_function\.mail\[f\]\.function_name \} \}/); assert.match(found.uncounted, /namespace = "AWS\/SNS", metric = "NumberOfNotificationsFailed", of = \{ TopicName = aws_sns_topic\.codes\.name \}/);
  assert.match(watch, /resource "aws_sns_topic_subscription" "mail" \{\n  topic_arn = aws_sns_topic\.warn\.arn\n  protocol  = "email"\n  endpoint  = var\.mail\n/);
  // what is counted is what is said
  for (const n of ['Answers', 'Trouble']) assert.match(boot, new RegExp(`--namespace \\$\\{namespace\\} --metric-name ${n} --value 1`));
  // the codes: from how many on, over which share, and whether that closes anything
  const rows = Object.fromEntries([...mail.matchAll(/^    ([\w-]+)\s*= \{ metric = "(\w+)", hours = (\d+), most = (.+?), share = ([\d.]+), stop = (true|false) \}$/gm)].map(([, k, ...v]) => [k, v])), least = JSON.parse(vars.match(/variable "bounces" \{[\s\S]*?default\s*= (\{.*\})/)[1].replace(/(\w+) =/g, '"$1":'));
  assert.deepEqual(rows, { 'bounces-hour': ['Back', '1', 'var.bounces.hour', '0.05', 'true'], 'bounces-day': ['Back', '24', 'var.bounces.day', '0.04', 'true'], complaints: ['Spam', '24', '2', '0.001', 'true'], 'all-hour': ['Back', '1', 'var.bounces.all_hour', '0.1', 'true'], 'all-day': ['Back', '24', 'var.bounces.all_day', '0.1', 'true'], half: ['Back', '24', 'floor(var.bounces.day / 2)', '0.02', 'false'], lost: ['Lost', '1', '5', '0.1', 'false'] });
  assert.deepEqual(least, { hour: 15, day: 25, all_hour: 60, all_day: 100 }); assert.match(found.codes, /for_each\s*= local\.codes$/m); assert.match(found.codes, /for_each = \{ some = each\.value\.metric, arrived = "Arrived" \}/); assert.match(found.codes, /period\s*= each\.value\.hours \* 3600/); assert.match(found.codes, /metric_name = metric_query\.value\n\s*stat\s*= "Sum"/); assert.match(found.codes, /namespace\s*= var\.name/);
  // the switch for all codes: the function may turn it and it alone, and no apply turns it back; the topic reaches the function that counts
  assert.match(mail, /actions\s*= \["ses:PutConfigurationSetSendingOptions"\]\n\s*resources = \[aws_sesv2_configuration_set\.codes\.arn\]/); assert.match(mail, /ignore_changes = \[delivery_options, sending_options\]/); assert.match(mail, /CODES = aws_sesv2_configuration_set\.codes\.configuration_set_name/);
  assert.match(mail, /resource "aws_sns_topic_subscription" "count" \{\n  topic_arn = aws_sns_topic\.codes\.arn\n  protocol  = "lambda"\n  endpoint  = aws_lambda_function\.mail\["count"\]\.arn/); assert.match(mail, /sns_destination \{ topic_arn = aws_sns_topic\.codes\.arn \}/);
  // the order before the pool: what is stopped, what nobody asks for, the limits; and the limits themselves
  assert.match(signup, /name     = "stopped"\n    priority = 0\n/); assert.match(signup, /name     = "others"\n    priority = 1\n/); assert.match(signup, /place = i \+ 2/); assert.match(signup, /metric_name\s*= "\$\{var\.name\}-\$\{rule\.key\}"/);
  assert.deepEqual([...signup.matchAll(/\{ name = "([\w-]+)", by = "(\w+)", what = (local\.mails|"[\w|]+"), limit = ([\w.]+) \}/g)].map((m) => m.slice(1)), [['mail', 'IP', 'local.mails', '30'], ['mail-all', 'CONSTANT', 'local.mails', 'var.signups'], ['sign-in', 'IP', '"initiateauth|respondtoauthchallenge|confirmsignup|revoketoken|deleteuser"', '200']]); assert.match(signup, /web_acl_arn  = aws_wafv2_web_acl\.members\.arn/);
}
console.log('online-machine: ok');
