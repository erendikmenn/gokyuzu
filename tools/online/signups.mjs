// Is signing up open? It closes by itself when too many codes come back (infra/online/terraform/mail.tf): nobody can sign up, ask for the
// sign-up's code once more, or change their name or address; members still sign in. When too many of the members' sign-in codes come back, no
// code is sent at all.
//
//   AWS_PROFILE=… node tools/online/signups.mjs [state]
//                                               close          signing up
//                                               close all      every code, the members' too
//                                               open codes     the members' codes; signing up stays as it is
//                                               open           both. Add --anyway while an alarm is still on
// An alarm acts only when it changes: one that is still on would not close a second time, so nothing is opened until then.
import { execFileSync } from 'node:child_process';

const NAME = process.env.ONLINE_NAME || 'irtifa-online', REGION = process.env.ONLINE_REGION || 'eu-central-1', OPEN = '^-$', anyway = process.argv.includes('--anyway'), what = process.argv.slice(2).filter((a) => a !== '--anyway').join(' ') || 'state';
const aws = (...a) => JSON.parse(execFileSync('aws', [...a, '--region', REGION, '--output', 'json'], { encoding: 'utf8', env: { ...process.env, AWS_PAGER: '' }, stdio: ['ignore', 'pipe', 'inherit'] }) || '{}');
if (!['state', 'open', 'open codes', 'close', 'close all'].includes(what)) { console.error('signups.mjs [state | open | open codes | close | close all] [--anyway]'); process.exit(2); }

const set = aws('wafv2', 'list-regex-pattern-sets', '--scope', 'REGIONAL').RegexPatternSets.find((s) => s.Name === `${NAME}-stopped`);
if (!set) { console.error(`no ${NAME}-stopped in ${REGION}: another account, or not set up`); process.exit(1); }
const it = ['--scope', 'REGIONAL', '--name', set.Name, '--id', set.Id], codes = ['--configuration-set-name', `${NAME}-codes`];
const still = aws('cloudwatch', 'describe-alarms', '--alarm-name-prefix', `${NAME}-codes-`).MetricAlarms.filter((a) => a.StateValue === 'ALARM' && a.AlarmActions.some((x) => x.includes(':lambda:'))).map((a) => a.AlarmName);
if (what.startsWith('open')) {
  const on = still.filter((a) => what === 'open' || a.startsWith(`${NAME}-codes-all-`));
  if (on.length && !anyway) { console.error(`not opened: still on: ${on.join(', ')}. Wait until it is OK, or --anyway${what === 'open' ? " (the members' codes alone: open codes)" : ''}`); process.exit(1); }
  aws('sesv2', 'put-configuration-set-sending-options', ...codes, '--sending-enabled');
  if (what === 'open') { const had = aws('wafv2', 'get-regex-pattern-set', ...it); aws('wafv2', 'update-regex-pattern-set', ...it, '--lock-token', had.LockToken, '--description', had.RegexPatternSet.Description, '--regular-expression-list', JSON.stringify([{ RegexString: OPEN }])); }
}
if (what.startsWith('close')) { const r = aws('lambda', 'invoke', '--function-name', `${NAME}-stop`, '--cli-binary-format', 'raw-in-base64-out', '--payload', JSON.stringify(what === 'close all' ? { all: true } : {}), '/dev/null'); if (r.FunctionError) throw new Error(r.FunctionError); }      // (as the alarm does it)
const now = aws('wafv2', 'get-regex-pattern-set', ...it).RegexPatternSet.RegularExpressionList.map((r) => r.RegexString);
console.log(now.every((r) => r === OPEN) ? 'open' : 'closed');
if (!aws('sesv2', 'get-configuration-set', ...codes).SendingOptions.SendingEnabled) console.log('no code is sent at all: members cannot sign in either');
for (const a of still) console.log(`${a} is still on: until it is OK it closes nothing by itself`);
