// Runs before a sign-in's code is sent (few.tf): each address gets so many in an hour and in a day, whoever is
// the member behind it: one who deletes the membership and signs up again starts no new count. Anybody may have a code sent to any member, so
// without this one address takes as many as somebody likes: a mailbox full of them, or as many that come back later. Kept is a digest of the
// address with a count, for two days or a few more. When the count is not to be had the code goes out all the same, and it is told.
import { createHash } from 'node:crypto';
import { DynamoDBClient, UpdateItemCommand } from '@aws-sdk/client-dynamodb';

const table = new DynamoDBClient({ maxAttempts: 2, requestHandler: { connectionTimeout: 700, requestTimeout: 1000 } }), WAIT_MS = 1500;      // (for each of three at most: the pool waits five seconds)

/** What is told (a metric by the log's line), without whose it was. */
const tell = (name, more) => process.stdout.write(`${JSON.stringify({ ...more, [name]: 1, _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: [{ Name: name, Unit: 'Count' }] }] } })}\n`);

/** One more of them in this hour or day (or none: only looked up) → how many that makes */
async function another(key, hours, more = 1) {
  const until = String(Math.floor(Date.now() / 1000) + hours * 3600);
  const r = await table.send(new UpdateItemCommand({ TableName: process.env.TABLE, Key: { id: { S: key } }, UpdateExpression: 'ADD n :more SET gone = :until', ExpressionAttributeValues: { ':more': { N: String(more) }, ':until': { N: until } }, ReturnValues: 'UPDATED_NEW' }), { abortSignal: AbortSignal.timeout(WAIT_MS) });
  return Number(r.Attributes.n.N);
}

export async function handler(event) {
  if (event.triggerSource !== 'PreAuthentication_Authentication') return event;
  const at = new Date().toISOString(), day = at.slice(0, 10), address = String(event.request?.userAttributes?.email || event.userName).trim().toLowerCase(), who = `code ${createHash('sha256').update(address).digest('base64url')}`;
  let over = null;
  try {
    if (await another(`${who} ${at.slice(0, 13)}`, 2) > Number(process.env.HOUR)) { over = 'hour'; if (await another(`${who} ${day}`, 48, 0) >= Number(process.env.DAY)) over = 'day'; }      // (what was turned away in the hour uses up nothing of the day, but when that is used up too the next hour helps nobody)
    else if (await another(`${who} ${day}`, 48) > Number(process.env.DAY)) over = 'day';
  } catch (e) {
    tell('Trouble', { uncounted: e.name });
  }
  if (!over) return event;
  console.log('too many in the', over);      // (not whose)
  if (over === 'day') tell('DayFull');      // (that member cannot sign in before tomorrow, and somebody else may have brought it about)
  throw new Error(over === 'day' ? 'slow today' : 'slow');      // (the pool turns the sign-in away and passes these words on: member.js knows them)
}
