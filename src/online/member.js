// Members of the online rooms: an e-mail address and a code sent to it, no password (an Amazon Cognito user pool, infra/online/terraform/
// members.tf). Flying alone asks for none of this. Nothing but this file talks to the pool.
//
//   members = createMembers({ url, client })      as the room server names them (GET /online)
//   await members.join(email, name)               somebody new: a code is on its way        → rejects with { why }
//   await members.signIn(email)                   a member: a code is on its way            → rejects with { why }
//   await members.code(text)                      the code: signed in                       → rejects with { why }
//   members.now                                   { name } or null
//   await members.session()                       what the room server is shown, fresh; null: has to sign in again
//   await members.rename(name)  members.signOut()  await members.remove()
// why: 'taken' (the address has an account) | 'code' | 'old-code' | 'slow' (too many tries) | 'mail' | 'unknown' | 'line'
const KEY = 'gokyuzu.online.member', FRESH_MS = 300000;
const WHY = {
  UsernameExistsException: 'taken', CodeMismatchException: 'code', ExpiredCodeException: 'old-code', LimitExceededException: 'slow', TooManyRequestsException: 'slow', TooManyFailedAttemptsException: 'slow',
  CodeDeliveryFailureException: 'mail', InvalidParameterException: 'mail', UserNotFoundException: 'unknown', UserNotConfirmedException: 'unconfirmed', NotAuthorizedException: 'old-code',
};
const claims = (token) => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); } catch { return {}; } };
const fail = (why) => Object.assign(new Error(`member: ${why}`), { why });

export function createMembers({ url, client, fetch: get = (...a) => globalThis.fetch(...a), store = globalThis.localStorage, now = Date.now }) {
  let kept = null, step = null, renewing = null;      // step: { email, kind: 'new' | 'in', session }
  try { const k = JSON.parse(store.getItem(KEY) || 'null'); if (k?.client === client) kept = k; } catch { /* signs in again */ }
  const keep = (k) => { kept = k; try { if (k) store.setItem(KEY, JSON.stringify(k)); else store.removeItem(KEY); } catch { /* for this page only */ } };

  async function ask(what, body) {
    let r, answer;
    try {
      r = await get(url, { method: 'POST', headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${what}` }, body: JSON.stringify(body) });
      answer = await r.json().catch(() => ({}));
    } catch { throw fail('line'); }
    if (r.ok) return answer;
    const type = String(answer.__type || '').split('#').at(-1);
    throw Object.assign(fail(WHY[type] || 'line'), { type });
  }
  function signed(result) {
    if (!result?.IdToken) throw fail('code');
    const c = claims(result.IdToken);
    keep({ client, id: result.IdToken, access: result.AccessToken, refresh: result.RefreshToken || kept?.refresh, until: (c.exp || 0) * 1000, name: c.nickname || '' });
    step = null;
  }
  const begin = (email, session) => ask('InitiateAuth', { ClientId: client, AuthFlow: 'USER_AUTH', AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: 'EMAIL_OTP' }, ...(session && { Session: session }) });
  function renew() {
    return renewing ||= ask('InitiateAuth', { ClientId: client, AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: kept.refresh } })
      .then((a) => { if (kept) signed(a.AuthenticationResult); })
      .finally(() => { renewing = null; });
  }
  const clean = (email) => String(email).trim().toLowerCase();

  const members = {
    get now() { return kept ? { name: kept.name } : null; },
    async join(email, name) {
      const to = clean(email);
      try {
        const a = await ask('SignUp', { ClientId: client, Username: to, UserAttributes: [{ Name: 'email', Value: to }, { Name: 'nickname', Value: name }] });
        step = { email: to, kind: 'new', session: a.Session };
      } catch (e) {
        if (e.why !== 'taken') throw e;
        // (somebody who never typed the first code: another one. A real member is told to sign in)
        try { await ask('ResendConfirmationCode', { ClientId: client, Username: to }); } catch { throw e; }
        step = { email: to, kind: 'new', session: null };
      }
    },
    async signIn(email) {
      const to = clean(email);
      try { const a = await begin(to); step = { email: to, kind: 'in', session: a.Session }; } catch (e) {
        if (e.why !== 'unconfirmed') throw e;
        await ask('ResendConfirmationCode', { ClientId: client, Username: to }); step = { email: to, kind: 'new', session: null };
      }
    },
    /** → true: signed in; false: another code was sent (the first one had proved the address without signing in) */
    async code(text) {
      const code = String(text).replace(/\D/g, '');
      if (!step) throw fail('old-code');
      if (step.kind === 'new') {
        const a = await ask('ConfirmSignUp', { ClientId: client, Username: step.email, ConfirmationCode: code, ...(step.session && { Session: step.session }) });
        const b = await begin(step.email, a.Session);
        if (b.AuthenticationResult) { signed(b.AuthenticationResult); return true; }
        step = { email: step.email, kind: 'in', session: b.Session }; return false;
      }
      try {
        const a = await ask('RespondToAuthChallenge', { ClientId: client, ChallengeName: 'EMAIL_OTP', Session: step.session, ChallengeResponses: { USERNAME: step.email, EMAIL_OTP_CODE: code } });
        if (!a.AuthenticationResult) { step.session = a.Session || step.session; throw fail('code'); }
        signed(a.AuthenticationResult); return true;
      } catch (e) { if (e.type === 'NotAuthorizedException') step = null; throw e; }
    },
    async session() {
      if (!kept) return null;
      if (kept.until - now() > FRESH_MS) return kept.id;
      try { await renew(); } catch (e) { if (e.type === 'NotAuthorizedException' || e.type === 'UserNotFoundException') keep(null); else if (kept && kept.until > now()) return kept.id; else if (kept) throw e; }
      return kept ? kept.id : null;
    },
    async rename(name) {
      if (!await members.session()) throw fail('old-code');
      await ask('UpdateUserAttributes', { AccessToken: kept.access, UserAttributes: [{ Name: 'nickname', Value: name }] });
      keep({ ...kept, name, until: 0 });      // (the session has the old name until it is renewed)
      await members.session();
    },
    signOut() { const k = kept; keep(null); if (k?.refresh) ask('RevokeToken', { ClientId: client, Token: k.refresh }).catch(() => {}); },
    async remove() {
      if (!await members.session()) throw fail('old-code');
      await ask('DeleteUser', { AccessToken: kept.access }); keep(null);
    },
  };
  return members;
}
