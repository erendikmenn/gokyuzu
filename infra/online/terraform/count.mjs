// Counts the codes (mail.tf): how many arrived, how many came back or were called spam so that Amazon holds them against the account, and
// how many never arrived without that: held back by Amazon itself, refused, a full mailbox. An automatic answer is neither, and its own test
// addresses count as nothing: with those anybody could close signing up at no cost. The line in the log is the metric; no address is written.
const HELD = ['OnAccountSuppressionList', 'OnTenantSuppressionList', 'EmailValidationSuppressed'], ANSWERS = ['AutoReply', 'OutOfOffice'], TEST = /@simulator\.amazonses\.com>?$/i;

/** → 'Arrived' | 'Back' | 'Spam' | 'Lost' | null: what one event of Amazon SES counts as */
export function counts({ eventType, bounce, complaint, mail }) {
  const to = (bounce?.bouncedRecipients || complaint?.complainedRecipients)?.map((r) => r.emailAddress) || mail?.destination || [], sub = bounce?.bounceSubType || complaint?.complaintSubType;
  if (to.length && to.every((a) => TEST.test(a))) return null;
  if (eventType === 'Delivery') return 'Arrived';
  if (eventType === 'Reject') return 'Lost';
  if (eventType === 'Bounce') return HELD.includes(sub) ? 'Lost' : bounce?.bounceType === 'Permanent' ? 'Back' : ANSWERS.includes(sub) ? null : 'Lost';
  return eventType !== 'Complaint' ? null : HELD.includes(sub) ? 'Lost' : 'Spam';
}

const seen = new Set();      // (the same may come twice; this function is one or two machines, and each keeps what it had last)

export async function handler(event) {
  for (const { Sns } of event.Records) {
    if (!Sns.Message.startsWith('{')) { console.log('no event'); continue; }      // (Amazon tries the topic with a sentence)
    const e = JSON.parse(Sns.Message), name = counts(e), what = e.bounce || e.complaint || {}, id = name && e.mail?.messageId && `${e.mail.messageId} ${name}`;
    if (id && seen.has(id)) continue;
    const line = { event: e.eventType, type: what.bounceType, sub: what.bounceSubType || what.complaintSubType };
    if (name) Object.assign(line, { [name]: 1, _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: [{ Name: name, Unit: 'Count' }] }] } });
    process.stdout.write(`${JSON.stringify(line)}\n`);      // (console.log would put words before it, and it would be no metric)
    if (id) { seen.add(id); if (seen.size > 5000) seen.delete(seen.values().next().value); }
  }
}
