// Runs when the pool is about to write a sign-in's mail (few.tf): each address gets so many in an hour and in a day, whoever is the member
// behind it: one who deletes the membership and signs up again starts no new count. Anybody may have a code sent to any member, so without
// this one address takes as many as somebody likes: a mailbox full of them, or as many that come back later. Counted here and not before the
// sign-in (PreAuthentication): that runs for a sign-in with a password too, which sends nothing, and so a stranger could use up a member's
// codes of the day without a single mail (tried), and WAF is not shown which of the two it is. Kept is a digest of the address with a count,
// for two days or a few more, and longer for who was freed (tools/online/free.mjs, 90 days at most). When the count is not to be had the code
// goes out all the same, and it is told; not for somebody who is known to be over it already.
import { createHash } from 'node:crypto';
import { DynamoDBClient, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';

const table = new DynamoDBClient({ maxAttempts: 2, requestHandler: { connectionTimeout: 700, requestTimeout: 1000, throwOnRequestTimeout: true } }), WAIT_MS = 1700, ALL_MS = 4200;      // (for each, and for all of them, up to four: the pool waits five seconds. An answer that is lost may count one code twice)

/** What is told (a metric by the log's line), without whose it was. */
const tell = (name, more) => process.stdout.write(`${JSON.stringify({ ...more, [name]: 1, _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: [{ Name: name, Unit: 'Count' }] }] } })}\n`);

/** One more of them in this hour or day (or none: only looked up) → how many that makes */
async function another(end, key, hours, more = 1) {
  const until = String(Math.floor(Date.now() / 1000) + hours * 3600);
  const r = await table.send(new UpdateItemCommand({ TableName: process.env.TABLE, Key: { id: { S: key } }, UpdateExpression: 'ADD n :more SET gone = :until', ExpressionAttributeValues: { ':more': { N: String(more) }, ':until': { N: until } }, ReturnValues: 'UPDATED_NEW' }), { abortSignal: AbortSignal.any([end, AbortSignal.timeout(WAIT_MS)]) });
  return Number(r.Attributes.n.N);
}

/** How many a day an address may have that somebody keeps out on purpose (tools/online/free.mjs), or 0: it has no more than the others. */
async function freed(end, who) {
  const r = await table.send(new GetItemCommand({ TableName: process.env.TABLE, Key: { id: { S: who.replace('code', 'free') } } }), { abortSignal: AbortSignal.any([end, AbortSignal.timeout(WAIT_MS)]) });
  return Number(r.Item?.gone?.N) > Date.now() / 1000 ? Number(r.Item.n.N) : 0;      // (what is over may still be in the table)
}

export async function handler(event) {
  if (event.triggerSource !== 'CustomMessage_Authentication') return event;      // (sign-ups have limits of their own: signup.tf. What is returned as it came keeps the pool's own text)
  const at = new Date().toISOString(), day = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), email = event.request?.userAttributes?.email, address = String(email || event.userName).trim().toLowerCase(), who = `code ${createHash('sha256').update(address).digest('base64url')}`;
  let over = null, hourly = false; const end = AbortSignal.timeout(ALL_MS);      // (the day is Türkiye's: whoever is told "tomorrow" there reads it on their own clock)
  if (!email) tell('Trouble', { uncounted: 'no address' });      // (by the member's number then)
  try {
    if (await another(end, `${who} ${at.slice(0, 13)}`, 2) > Number(process.env.HOUR)) { over = 'hour'; hourly = true; if (await another(end, `${who} ${day}`, 48, 0) >= Number(process.env.DAY)) over = 'day'; }      // (what was turned away in the hour uses up nothing of the day, but when that is used up too the next hour helps nobody)
    else if (await another(end, `${who} ${day}`, 48) > Number(process.env.DAY)) over = 'day';
    const most = over && await freed(end, who);
    if (most) over = await another(end, `${who} ${day}`, 48, hourly ? 1 : 0) > most ? 'day' : null;      // (no limit by the hour; each that goes out counts once in the day)
  } catch (e) {
    tell('Trouble', { uncounted: e.name });
  }
  if (!over) { tell('Counted'); return event; }      // (few.tf: when none of these comes and others fail, nobody gets in)
  console.log('too many in the', over);      // (not whose)
  if (over === 'day') tell('DayFull');      // (that member cannot sign in before tomorrow, and somebody else may have brought it about)
  throw new Error(over === 'day' ? 'slow today' : 'slow');      // (the pool sends nothing, turns the sign-in away and passes these words on: member.js knows them)
}
