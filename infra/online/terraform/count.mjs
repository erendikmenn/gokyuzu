// Counts the codes (mail.tf): how many arrived, how many came back or were called spam so that Amazon holds them against the account, and
// how many never arrived without that: held back by Amazon itself, refused, a full mailbox. An automatic answer is neither, and its own test
// addresses count as nothing: with those anybody could close signing up at no cost. A sign-in code that came back counts as `BackIn` too: it went
// to an address somebody had proved, and only those may stop the members' codes; each address once, however many were under way when the first
// came back (`BackInAll` is every one of them). The line in the log is the metric; no address is written there.
import { createHash } from 'node:crypto';
import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';

const HELD = ['OnAccountSuppressionList', 'OnTenantSuppressionList', 'EmailValidationSuppressed'], ANSWERS = ['AutoReply', 'OutOfOffice'], TEST = /@simulator\.amazonses\.com>?$/i;

/** Whom it was sent to. Not whom the report names, when that is to be had: of a mail that comes back late the other side's server writes the report. */
const toWhom = ({ bounce, complaint, mail }) => (mail?.destination?.length ? mail.destination : (bounce?.bouncedRecipients || complaint?.complainedRecipients || []).map((r) => r.emailAddress));

/** → 'Sent' | 'Arrived' | 'Back' | 'Spam' | 'Lost' | null: what one event of Amazon SES counts as */
export function counts({ eventType, bounce, complaint, mail }) {
  const to = toWhom({ bounce, complaint, mail }), sub = bounce?.bounceSubType || complaint?.complaintSubType;
  if (to.length && to.every((a) => TEST.test(a))) return null;
  if (eventType === 'Send') return 'Sent';
  if (eventType === 'Delivery') return 'Arrived';
  if (eventType === 'Reject') return 'Lost';
  if (eventType === 'Bounce') return HELD.includes(sub) ? 'Lost' : bounce?.bounceType === 'Permanent' ? 'Back' : ANSWERS.includes(sub) ? null : 'Lost';
  return eventType !== 'Complaint' ? null : HELD.includes(sub) ? 'Lost' : 'Spam';
}

/** A sign-in's code, not a sign-up's: by its subject (members.tf), which may come as it is or encoded for the mail's head. */
export function signIn(mail) {
  const plain = String(mail?.commonHeaders?.subject ?? '').replace(/\?=\s+=\?/g, '?==?').replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, how, text) => (how.toLowerCase() === 'b' ? Buffer.from(text, 'base64').toString('latin1') : text.replaceAll('_', ' ').replace(/=([0-9a-f]{2})/gi, (_x, n) => String.fromCharCode(parseInt(n, 16)))));
  return plain.includes('sign-in');
}

const table = new DynamoDBClient({ maxAttempts: 2, requestHandler: { connectionTimeout: 1000, requestTimeout: 2000 } }), WEEK = 7 * 86400;
/** The first code of this address that came back? Kept a week, as a digest: later ones are not sent any more. Not to be had: it counts. */
async function first(address) {
  const t = Math.floor(Date.now() / 1000), plain = String(address).replace(/^.*<([^>]*)>\s*$/, '$1').trim().toLowerCase(), id = `back ${createHash('sha256').update(plain).digest('base64url')}`;
  try { await table.send(new PutItemCommand({ TableName: process.env.TABLE, Item: { id: { S: id }, gone: { N: String(t + WEEK) } }, ConditionExpression: 'attribute_not_exists(id) OR gone < :now', ExpressionAttributeValues: { ':now': { N: String(t) } } }), { abortSignal: AbortSignal.timeout(3000) }); return true; } catch (e) { if (e.name === 'ConditionalCheckFailedException') return false; process.stdout.write(`${JSON.stringify({ uncounted: e.name, Trouble: 1, _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: [{ Name: 'Trouble', Unit: 'Count' }] }] } })}\n`); return true; }
}

const seen = new Set();      // (the same may come twice; this function is one or two machines, and each keeps what it had last)

export async function handler(event) {
  for (const { Sns } of event.Records) {
    if (!Sns.Message.startsWith('{')) { console.log('no event'); continue; }      // (Amazon tries the topic with a sentence)
    const e = JSON.parse(Sns.Message), name = counts(e), what = e.bounce || e.complaint || {}, id = name && e.mail?.messageId && `${e.mail.messageId} ${name}`;
    if (id && seen.has(id)) continue;
    const line = { event: e.eventType, type: what.bounceType, sub: what.bounceSubType || what.complaintSubType, signIn: signIn(e.mail) }, names = name === 'Back' && line.signIn ? [name, 'BackInAll', ...(await first(toWhom(e)[0]) ? ['BackIn'] : [])] : [name];
    if (name) Object.assign(line, Object.fromEntries(names.map((n) => [n, 1])), { _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: names.map((n) => ({ Name: n, Unit: 'Count' })) }] } });
    process.stdout.write(`${JSON.stringify(line)}\n`);      // (console.log would put words before it, and it would be no metric)
    if (id) { seen.add(id); if (seen.size > 5000) seen.delete(seen.values().next().value); }
  }
}
