// Runs when too many codes came back (mail.tf): the calls that send a mail to an address somebody typed are turned away, before Amazon stops
// all of the account's mail. tools/online/signups.mjs lets them through again.
import { GetRegexPatternSetCommand, UpdateRegexPatternSetCommand, WAFV2Client } from '@aws-sdk/client-wafv2';

const waf = new WAFV2Client({});

export async function handler(event) {
  const it = { Name: process.env.NAME, Id: process.env.SET, Scope: 'REGIONAL' }, { LockToken } = await waf.send(new GetRegexPatternSetCommand(it));
  await waf.send(new UpdateRegexPatternSetCommand({ ...it, LockToken, RegularExpressionList: [{ RegexString: process.env.CALLS }] }));
  console.log('stopped', event?.alarmData?.alarmName ?? 'by hand');
}
