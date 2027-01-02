// Members for tests on the real server, where nobody gets in without an account. Only somebody with the rights of the AWS account can make
// them: no mail is sent, each gets a random password that is kept nowhere, and remove() deletes them. Their addresses end in .invalid.
//
//   AWS_PROFILE=… node tools/online/test-members.mjs <count> <file>     writes their sessions (good for an hour) to a file for another computer; --pages: as a page keeps them (players.mjs), good until --remove
//   AWS_PROFILE=… node tools/online/test-members.mjs --remove           deletes every test member that is left
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, chmodSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REGION = process.env.ONLINE_REGION || 'eu-central-1', END = '@test.irtifa.invalid';
const aws = (what, input) => { const out = execFileSync('aws', ['cognito-idp', what, '--region', REGION, '--output', 'json', '--cli-input-json', JSON.stringify(input)], { encoding: 'utf8', env: { ...process.env, AWS_PAGER: '' }, stdio: ['ignore', 'pipe', 'inherit'] }); return out ? JSON.parse(out) : {}; };
const poolOf = (name) => { const p = aws('list-user-pools', { MaxResults: 60 }).UserPools.find((x) => x.Name === name); if (!p) throw new Error(`no pool ${name}`); return p.Id; };

export async function testMembers(count, { pool = poolOf('irtifa-online') } = {}) {
  const client = aws('list-user-pool-clients', { UserPoolId: pool, MaxResults: 10 }).UserPoolClients.find((c) => c.ClientName === 'game').ClientId, run = randomBytes(4).toString('hex'), made = [];
  for (let i = 0; i < count; i++) {
    const Username = `${run}-${i}${END}`, Password = `${randomBytes(18).toString('base64url')}aA1!`;
    aws('admin-create-user', { UserPoolId: pool, Username, MessageAction: 'SUPPRESS', UserAttributes: [{ Name: 'email', Value: Username }, { Name: 'email_verified', Value: 'true' }, { Name: 'nickname', Value: `Deneme ${i + 1}` }] }); made.push({ name: Username });
    aws('admin-set-user-password', { UserPoolId: pool, Username, Password, Permanent: true });
    const r = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, { method: 'POST', headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth' }, body: JSON.stringify({ ClientId: client, AuthFlow: 'USER_AUTH', AuthParameters: { USERNAME: Username, PREFERRED_CHALLENGE: 'PASSWORD', PASSWORD: Password } }) }), a = await r.json();
    if (!a.AuthenticationResult) throw new Error(`${a.__type || a.ChallengeName}: ${a.message || ''}`);
    made.at(-1).session = a.AuthenticationResult.IdToken; made.at(-1).kept = { client, id: a.AuthenticationResult.IdToken, access: a.AuthenticationResult.AccessToken, refresh: a.AuthenticationResult.RefreshToken, until: Date.now() + a.AuthenticationResult.ExpiresIn * 1000, name: `Deneme ${i + 1}` };
  }
  return { sessions: made.map((m) => m.session), kept: made.map((m) => m.kept), remove() { for (const m of made) aws('admin-delete-user', { UserPoolId: pool, Username: m.name }); } };
}
export function removeAll(pool = poolOf('irtifa-online')) {
  const all = aws('list-users', { UserPoolId: pool }).Users.filter((u) => u.Attributes.some((a) => a.Name === 'email' && a.Value.endsWith(END)));
  for (const u of all) aws('admin-delete-user', { UserPoolId: pool, Username: u.Username });
  return all.length;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--remove') console.log(`${removeAll()} removed`);
  else { const m = await testMembers(Number(process.argv[2])); if (existsSync(process.argv[3])) chmodSync(process.argv[3], 0o600); writeFileSync(process.argv[3], JSON.stringify(process.argv.includes('--pages') ? m.kept : m.sessions), { mode: 0o600 }); console.log(`${m.sessions.length} sessions`); }
}
