#!/usr/bin/env node
// A member who cannot sign in because their address has had all its codes of the day (infra/online/terraform/few.mjs; the mail `few-day`):
// somebody else may be asking for them. Lets that address in again. Only when the request came from that very address.
//
//   AWS_PROFILE=… node tools/online/free.mjs <address>                            what it had this hour and today no longer counts: try this first
//                                                      --days 30 [--most 150]     and for so many days (90 at most) it may have so many a day, and any in an hour
//                                                      --end                      no longer: the same as everybody
// Only a digest of the address is written. Each code that is asked for is a mail to that member. --most stays under the 200 mails that
// stop everybody's codes when they all come back (mail.tf).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const NAME = process.env.ONLINE_NAME || 'irtifa-online', REGION = process.env.ONLINE_REGION || 'eu-central-1', args = process.argv.slice(2), stop = (why, code = 2) => { console.error(why); process.exit(code); };
const value = (n, d) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = Number(args[i + 1]); if (!Number.isInteger(v) || v < 1) stop(`--${n}: a whole number`); args.splice(i, 2); return v; };
const days = value('days', 0), given = value('most', null), most = given ?? 150, end = args.includes('--end'), [address, ...rest] = args.filter((a) => a !== '--end').map((a) => a.trim());
if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;.]+$/.test(address || '') || rest.length || (end && days) || days > 90) stop('free.mjs <address> [--days 30 [--most 150] | --end]: at most 90 days');
if (given !== null && (!days || most <= 20 || most > 190)) stop('--most: 21 to 190, and with --days');      // (everybody has 20)
const who = createHash('sha256').update(address.toLowerCase()).digest('base64url'), now = Date.now();
/** → what was there before, or null */
const aws = (what, ...a) => {
  const r = spawnSync('aws', ['dynamodb', what, ...a, '--table-name', `${NAME}-codes`, '--region', REGION, '--return-values', 'ALL_OLD', '--output', 'json'], { encoding: 'utf8', env: { ...process.env, AWS_PAGER: '' } });
  if (r.status !== 0) stop(`${String(r.stderr || r.error?.message).trim()}\nNot finished (${what}): run it again.`, 1);
  return JSON.parse(r.stdout.trim() || '{}').Attributes || null;
};
const drop = (id) => aws('delete-item', '--key', JSON.stringify({ id: { S: id } })), until = (row) => new Date(Number(row.gone.N) * 1000).toISOString().slice(0, 10), before = (row) => (Number(row?.gone?.N) > now / 1000 ? `${row.n.N} a day until ${until(row)}` : null);

if (end) console.log(before(drop(`free ${who}`)) ? 'The same as everybody again. What it had today still counts: without --end it may sign in at once.' : 'This address was not freed: is it written right?');
else {
  if (days) { const had = before(aws('put-item', '--item', JSON.stringify({ id: { S: `free ${who}` }, n: { N: String(most) }, gone: { N: String(Math.floor(now / 1000) + days * 86400) } }))); console.log(`Up to ${most} codes a day for ${days} days${had ? ` (before: ${had})` : ''}.`); }
  const today = drop(`code ${who} ${new Date(now + 3 * 3600e3).toISOString().slice(0, 10)}`), hour = drop(`code ${who} ${new Date(now).toISOString().slice(0, 13)}`);      // (the day is Türkiye's, the hour UTC's: few.mjs)
  console.log(today || hour ? `May sign in again: had asked ${today?.n.N ?? 0} times today.` : 'Nothing was counted for this address today: is it written right?');
}
