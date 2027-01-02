// Runs when too many codes came back (mail.tf): the calls that send a mail to an address somebody typed are turned away, before Amazon stops
// all of the account's mail. tools/online/signups.mjs lets them through again.
import { GetRegexPatternSetCommand, UpdateRegexPatternSetCommand, WAFV2Client } from '@aws-sdk/client-wafv2';

const waf = new WAFV2Client({});

export async function handler(event) {
  const it = { Name: process.env.NAME, Id: process.env.SET, Scope: 'REGIONAL' };
  for (let left = 3; ; left--) {
    const { LockToken, RegexPatternSet } = await waf.send(new GetRegexPatternSetCommand(it));
    try { await waf.send(new UpdateRegexPatternSetCommand({ ...it, LockToken, Description: RegexPatternSet.Description, RegularExpressionList: [{ RegexString: process.env.CALLS }] })); break; } catch (e) { if (e.name !== 'WAFOptimisticLockException' || !left) throw e; }      // (two alarms at once)
  }
  console.log('stopped', event?.alarmData?.alarmName ?? 'by hand');
}
