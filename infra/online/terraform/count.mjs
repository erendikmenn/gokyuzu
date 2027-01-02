// Counts the codes that came back or were called spam and that Amazon holds against the account (mail.tf). Not what it held back itself,
// an automatic answer, a full mailbox, or its own test addresses: with those anybody could stop the codes at no cost. The line in the log
// is the metric; no address is written.
const HARMLESS = ['OnAccountSuppressionList', 'OnTenantSuppressionList', 'EmailValidationSuppressed'], TEST = /@simulator\.amazonses\.com>?$/i;

/** → 'Back' | 'Spam' | null: what one event of Amazon SES counts as */
export function counts({ eventType, bounce, complaint }) {
  const what = bounce || complaint, to = (bounce ? bounce.bouncedRecipients : complaint?.complainedRecipients) || [];
  if (!what || HARMLESS.includes(what.bounceSubType || what.complaintSubType) || (to.length && to.every((r) => TEST.test(r.emailAddress)))) return null;
  if (eventType === 'Bounce') return bounce?.bounceType === 'Permanent' ? 'Back' : null;
  return eventType === 'Complaint' ? 'Spam' : null;
}

export async function handler(event) {
  for (const { Sns } of event.Records) {
    if (!Sns.Message.startsWith('{')) { console.log('no event'); continue; }      // (Amazon tries the topic with a sentence)
    const e = JSON.parse(Sns.Message), name = counts(e), what = e.bounce || e.complaint || {};
    const line = { event: e.eventType, type: what.bounceType, sub: what.bounceSubType || what.complaintSubType };
    if (name) Object.assign(line, { [name]: 1, _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: [{ Name: name, Unit: 'Count' }] }] } });
    process.stdout.write(`${JSON.stringify(line)}\n`);      // (console.log would put words before it, and it would be no metric)
  }
}
