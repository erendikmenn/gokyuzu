// A member who cannot sign in because their address has had all its codes of the day (infra/online/terraform/few.mjs; the mail `few-day`):
// somebody else may be asking for them. Lets that address in again.
//
//   AWS_PROFILE=… node tools/online/free.mjs <address>                            what it had this hour and today no longer counts
//                                                      --days 30 [--most 500]     and for so many days it may have so many a day, and any in an hour
//                                                      --end                      no longer: the same as everybody
// Only a digest of the address is written. Each code that is asked for is a mail to that member: so not without an end, and not for everybody.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const NAME = process.env.ONLINE_NAME || 'irtifa-online', REGION = process.env.ONLINE_REGION || 'eu-central-1', args = process.argv.slice(2), stop = (why) => { console.error(why); process.exit(2); };
const value = (n, d) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = Number(args[i + 1]); if (!Number.isInteger(v) || v < 1) stop(`--${n}: a whole number`); args.splice(i, 2); return v; };
const days = value('days', 0), most = value('most', null), end = args.includes('--end'), [address, ...rest] = args.filter((a) => a !== '--end').map((a) => a.trim());
if (!/^[^\s@]+@[^\s@]+$/.test(address || '') || rest.length || (end && days) || days > 90) stop('free.mjs <address> [--days 30 [--most 500] | --end]: at most 90 days');
if (most !== null && (!days || most <= 20 || most > 2000)) stop('--most: 21 to 2000, and with --days');      // (everybody has 20)
const who = createHash('sha256').update(address.toLowerCase()).digest('base64url'), aws = (...a) => execFileSync('aws', ['dynamodb', ...a, '--table-name', `${NAME}-codes`, '--region', REGION], { env: { ...process.env, AWS_PAGER: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
const now = Date.now(), drop = (id) => aws('delete-item', '--key', JSON.stringify({ id: { S: id } }));

if (end) drop(`free ${who}`);
else {
  if (days) aws('put-item', '--item', JSON.stringify({ id: { S: `free ${who}` }, n: { N: String(most ?? 500) }, gone: { N: String(Math.floor(now / 1000) + days * 86400) } }));
  drop(`code ${who} ${new Date(now + 3 * 3600e3).toISOString().slice(0, 10)}`); drop(`code ${who} ${new Date(now).toISOString().slice(0, 13)}`);      // (the day is Türkiye's, the hour UTC's: few.mjs)
}
console.log(end ? 'the same as everybody again' : days ? `may sign in again, up to ${most ?? 500} codes a day for ${days} days` : 'may sign in again');
