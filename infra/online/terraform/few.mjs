// Runs before a sign-in's code is sent (few.tf): each member gets so many in an hour and in a day. Anybody may have a code sent to any member,
// so without this one address takes as many as somebody likes: a mailbox full of them, or as many that come back later. Kept is the
// member's number with a count, for two days or a few more. When the count is not to be had the code goes out all the same, and it is told.
import { DynamoDBClient, UpdateItemCommand } from '@aws-sdk/client-dynamodb';

const table = new DynamoDBClient({ maxAttempts: 2, requestHandler: { connectionTimeout: 700, requestTimeout: 1000 } }), WAIT_MS = 1700;      // (for each of the two: the pool waits five seconds)

/** One more of them in this hour or day → how many that makes */
async function another(key, hours) {
  const until = String(Math.floor(Date.now() / 1000) + hours * 3600);
  const r = await table.send(new UpdateItemCommand({ TableName: process.env.TABLE, Key: { id: { S: key } }, UpdateExpression: 'ADD n :one SET gone = :until', ExpressionAttributeValues: { ':one': { N: '1' }, ':until': { N: until } }, ReturnValues: 'UPDATED_NEW' }), { abortSignal: AbortSignal.timeout(WAIT_MS) });
  return Number(r.Attributes.n.N);
}

export async function handler(event) {
  if (event.triggerSource !== 'PreAuthentication_Authentication') return event;
  const at = new Date().toISOString(), day = at.slice(0, 10), who = `member ${event.userName}`;
  let over = null;
  try {
    if (await another(`${who} ${at.slice(0, 13)}`, 2) > Number(process.env.HOUR)) over = 'hour';      // (what was turned away in the hour uses up nothing of the day)
    else if (await another(`${who} ${day}`, 48) > Number(process.env.DAY)) over = 'day';
  } catch (e) {
    process.stdout.write(`${JSON.stringify({ uncounted: e.name, Trouble: 1, _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: process.env.NAME, Dimensions: [[]], Metrics: [{ Name: 'Trouble', Unit: 'Count' }] }] } })}\n`);
  }
  if (!over) return event;
  console.log('too many in the', over);      // (not whose)
  throw new Error('slow');      // (the pool turns the sign-in away and passes this word on: member.js knows it)
}
