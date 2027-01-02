// Counts the codes (mail.tf): how many arrived, how many came back or were called spam so that Amazon holds them against the account, and
// how many never arrived without that: held back by Amazon itself, refused, a full mailbox. An automatic answer is neither, and its own test
// addresses count as nothing: with those anybody could close signing up at no cost. A sign-in code that came back counts as `BackIn` too: it went
// to an address somebody had proved, and only those may stop the members' codes; each address once, however many were under way when the first
// came back (`BackInAll` is every one of them, `BackInFrom` how many addresses they were lately: once each in twenty hours). The line in the log is the metric; no address is written there.
import { createHash, randomUUID } from 'node:crypto';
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

const table = new DynamoDBClient({ maxAttempts: 2, requestHandler: { connectionTimeout: 1000, requestTimeout: 1300, throwOnRequestTimeout: true } }), WEEK = 7 * 86400, DAY = 86400, LATELY = 20 * 3600;
const digest = (address) => createHash('sha256').update(String(address).replace(/^.*<([^>]*)>\s*$/, '$1').trim().toLowerCase()).digest('base64url');
/** The first time in so many seconds? `call`: the same call asking once more, its answer lost on the way, is no second time. */
async function first(id, seconds, call) {
  const t = Math.floor(Date.now() / 1000);
  try { await table.send(new PutItemCommand({ TableName: process.env.TABLE, Item: { id: { S: id }, gone: { N: String(t + seconds) }, call: { S: call } }, ConditionExpression: 'attribute_not_exists(id) OR gone < :now OR #call = :call', ExpressionAttributeNames: { '#call': 'call' }, ExpressionAttributeValues: { ':now': { N: String(t) }, ':call': { S: call } } }), { abortSignal: AbortSignal.timeout(3000) }); return true; } catch (e) { if (e.name === 'ConditionalCheckFailedException') return false; throw e; }
}

const seen = new Set();      // (the same may come twice: each machine of this function keeps what it had last, and the table what counts against the game)

/** What a mail that came back or was called spam counts as, [] when it was counted before. The table not to be had: it is told, and it counts, but for nothing
 * that stops the members' codes: one address alone could do that then. */
async function against(name, { mail, ...e }, signedIn, call) {
  const back = name === 'Back' && signedIn, names = back ? [name, 'BackInAll'] : [name];
  try {
    if (mail?.messageId && !await first(`mail ${mail.messageId} ${name}`, DAY, call)) return [];
    if (back) { const who = digest(toWhom({ mail, ...e })[0]); if (await first(`back ${who}`, WEEK, call)) names.push('BackIn'); if (await first(`lately ${who}`, LATELY, call)) names.push('BackInFrom'); }
    return names;
  } catch (x) { return { names: [...new Set([...names, 'Trouble'])], uncounted: x.name }; }
}

export async function handler(event, context) {
  for (const { Sns } of event.Records) {
    if (!Sns.Message.startsWith('{')) { console.log('no event'); continue; }      // (Amazon tries the topic with a sentence)
    const e = JSON.parse(Sns.Message), name = counts(e), what = e.bounce || e.complaint || {}, id = name && e.mail?.messageId && `${e.mail.messageId} ${name}`;
    if (id && seen.has(id)) continue;
    const line = { event: e.eventType, type: what.bounceType, sub: what.bounceSubType || what.complaintSubType, signIn: signIn(e.mail) };
    const all = name === 'Back' || name === 'Spam' ? await against(name, e, line.signIn, context?.awsRequestId || randomUUID()) : [name], names = all.names || all;
    if (name && names.length) Object.assign(line, all.uncounted && { uncounted: all.uncounted }, Object.fromEntries(names.map((n) => [n, 1])), { _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: names.map((n) => ({ Name: n, Unit: 'Count' })) }] } });
    if (!name || names.length) process.stdout.write(`${JSON.stringify(line)}\n`);      // (console.log would put words before it, and it would be no metric)
    if (id) { seen.add(id); if (seen.size > 5000) seen.delete(seen.values().next().value); }
  }
}
