// Is signing up open? It closes by itself when too many codes come back (infra/online/terraform/mail.tf): nobody can sign up, ask for the
// sign-up's code once more, or change their name or address; members still sign in.
//
//   AWS_PROFILE=… node tools/online/signups.mjs [state | open | close]
import { execFileSync } from 'node:child_process';

const NAME = process.env.ONLINE_NAME || 'irtifa-online', REGION = process.env.ONLINE_REGION || 'eu-central-1', OPEN = '^-$', what = process.argv[2] || 'state';
const aws = (...a) => JSON.parse(execFileSync('aws', [...a, '--region', REGION, '--output', 'json'], { encoding: 'utf8', env: { ...process.env, AWS_PAGER: '' }, stdio: ['ignore', 'pipe', 'inherit'] }) || '{}');
if (!['state', 'open', 'close'].includes(what)) { console.error('signups.mjs [state | open | close]'); process.exit(2); }

const set = aws('wafv2', 'list-regex-pattern-sets', '--scope', 'REGIONAL').RegexPatternSets.find((s) => s.Name === `${NAME}-stopped`);
if (!set) { console.error(`no ${NAME}-stopped in ${REGION}: another account, or not set up`); process.exit(1); }
const it = ['--scope', 'REGIONAL', '--name', set.Name, '--id', set.Id];
const alarms = () => aws('cloudwatch', 'describe-alarms', '--alarm-name-prefix', `${NAME}-codes-`).MetricAlarms.filter((a) => a.StateValue === 'ALARM' && a.AlarmActions.some((x) => x.includes(':lambda:'))).map((a) => a.AlarmName);
if (what === 'close') { const r = aws('lambda', 'invoke', '--function-name', `${NAME}-stop`, '/dev/null'); if (r.FunctionError) throw new Error(r.FunctionError); }      // (as the alarm does it)
if (what === 'open') { const had = aws('wafv2', 'get-regex-pattern-set', ...it); aws('wafv2', 'update-regex-pattern-set', ...it, '--lock-token', had.LockToken, '--description', had.RegexPatternSet.Description, '--regular-expression-list', JSON.stringify([{ RegexString: OPEN }])); }
const now = aws('wafv2', 'get-regex-pattern-set', ...it).RegexPatternSet.RegularExpressionList.map((r) => r.RegexString);
console.log(now.every((r) => r === OPEN) ? 'open' : 'closed');
// (an alarm acts only when it changes: one that is still on would not close it a second time)
for (const a of alarms()) console.log(`${a} is still on: until it is OK nothing closes signing up by itself`);
