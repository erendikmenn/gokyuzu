// Runs when too many codes came back (mail.tf): the calls that send a mail to an address somebody typed are turned away, before Amazon stops
// all of the account's mail. When they go on coming back (the alarms `all-…`, or { all: true } by hand), no code is sent at all, the members'
// neither. tools/online/signups.mjs lets everything through again.
import { PutConfigurationSetSendingOptionsCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { GetRegexPatternSetCommand, UpdateRegexPatternSetCommand, WAFV2Client } from '@aws-sdk/client-wafv2';

const waf = new WAFV2Client({}), ses = new SESv2Client({});

export async function handler(event) {
  const alarm = event?.alarmData?.alarmName, all = !!event?.all || !!alarm?.startsWith(`${process.env.CODES}-all-`);
  if (all) await ses.send(new PutConfigurationSetSendingOptionsCommand({ ConfigurationSetName: process.env.CODES, SendingEnabled: false }));      // (first: what follows may fail)
  const it = { Name: process.env.NAME, Id: process.env.SET, Scope: 'REGIONAL' };
  for (let left = 3; ; left--) {
    const { LockToken, RegexPatternSet } = await waf.send(new GetRegexPatternSetCommand(it));
    try { await waf.send(new UpdateRegexPatternSetCommand({ ...it, LockToken, Description: RegexPatternSet.Description, RegularExpressionList: [{ RegexString: process.env.CALLS }] })); break; } catch (e) { if (e.name !== 'WAFOptimisticLockException' || !left) throw e; }      // (two alarms at once)
  }
  console.log(all ? 'stopped all' : 'stopped', alarm ?? 'by hand');
}
