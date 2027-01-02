// Runs when too many codes came back (mail.tf): the calls that send a mail to an address somebody typed are turned away, before Amazon stops
// all of the account's mail. When members' sign-in codes do (the alarms `all-…`, or { all: true } by hand), no code is sent at all.
// tools/online/signups.mjs lets them through again.
import { PutConfigurationSetSendingOptionsCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { GetRegexPatternSetCommand, UpdateRegexPatternSetCommand, WAFV2Client } from '@aws-sdk/client-wafv2';

const waf = new WAFV2Client({}), ses = new SESv2Client({});

async function signUps() {
  const it = { Name: process.env.NAME, Id: process.env.SET, Scope: 'REGIONAL' };
  for (let left = 3; ; left--) {
    const { LockToken, RegexPatternSet } = await waf.send(new GetRegexPatternSetCommand(it));
    try { await waf.send(new UpdateRegexPatternSetCommand({ ...it, LockToken, Description: RegexPatternSet.Description, RegularExpressionList: [{ RegexString: process.env.CALLS }] })); break; } catch (e) { if (e.name !== 'WAFOptimisticLockException' || !left) throw e; }      // (two alarms at once)
  }
}

export async function handler(event) {
  const alarm = event?.alarmData?.alarmName, all = !!event?.all || !!alarm?.startsWith(`${process.env.CODES}-all-`);
  const done = await Promise.allSettled([signUps(), all && ses.send(new PutConfigurationSetSendingOptionsCommand({ ConfigurationSetName: process.env.CODES, SendingEnabled: false }))]), bad = done.find((d) => d.reason);
  if (bad) throw bad.reason;      // (one that fails does not keep the other from being done)
  console.log(all ? 'stopped all' : 'stopped', alarm ?? 'by hand');
}
