// Members of the online rooms: an e-mail address and a code sent to it, no password (an Amazon Cognito user pool, infra/online/terraform/
// members.tf). Flying alone asks for none of this. Nothing but this file talks to the pool.
//
//   members = createMembers({ url, client })      as the room server names them (GET /online)
//   await members.join(email, name)               somebody new: a code is on its way        → rejects with { why }
//   await members.signIn(email)                   a member: a code is on its way            → rejects with { why }
//   await members.code(text)                      the code: signed in                       → rejects with { why }
//   members.waiting                               the address a code is on its way to (also after the page was loaded again), or null
//   members.now                                   { name } or null
//   members.wanted                                the name typed at the sign-up when it could not be set, or null; members.content(): nobody wants it any more
//   await members.session(anew)                   what the room server is shown, fresh; null: has to sign in again. anew: whatever its age
//   await members.rename(name)  members.signOut()  await members.remove()      remove: rejects when it was not deleted, also when the session has ended (now: null)
// why: 'taken' (the address has an account) | 'code' | 'old-code' | 'slow' (too many tries) | 'today' (the address has had its codes of the day) | 'ours' (the pool answers, but not as it should) | 'mail' | 'unknown' | 'name-bad' | 'line' | 'closed' (nobody can sign up or change their name for now) | 'unfinished' (the same, for somebody who never typed the first code)
const KEY = 'gokyuzu.online.member', STEP = 'gokyuzu.online.code', FRESH_MS = 300000, WAIT_MS = 5000,      // (shorter than the room's line waits, client.js: a session that is still good goes out when its renewal is not answered)
  STEP_MS = 15 * 60e3;      // (a code's time: members.tf)
const WHY = {
  UsernameExistsException: 'taken', CodeMismatchException: 'code', ExpiredCodeException: 'old-code', LimitExceededException: 'slow', TooManyRequestsException: 'slow', TooManyFailedAttemptsException: 'slow',
  CodeDeliveryFailureException: 'mail', InvalidParameterException: 'mail', InvalidEmailRoleAccessPolicyException: 'mail', ForbiddenException: 'slow', UserNotFoundException: 'unknown', UserNotConfirmedException: 'unconfirmed', DayFull: 'today', SignUpsStoppedException: 'closed', NotAuthorizedException: 'old-code',
};
const claims = (token) => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); } catch { return {}; } };
const fail = (why) => Object.assign(new Error(`member: ${why}`), { why });

export function createMembers({ url, client, waitMs = WAIT_MS, fetch: get = (...a) => globalThis.fetch(...a), store, tab, now = Date.now }) {
  // (a browser may forbid both stores: then it holds for this page only)
  try { store ??= globalThis.localStorage; } catch { /* none */ }
  try { tab ??= globalThis.sessionStorage; } catch { /* none */ }
  const LONG = 4 * waitMs;      // (for what sends a code or uses one up: an answer that is not waited for costs a second code)
  let kept = null, step = null, renewing = null, stored = false, deleted = false, wanted = null;      // wanted: { name, old, sub }, for that member and instead of that name only: another tab may have changed either. step: { email, kind: 'new' | 'in', session, at, proof: the address is proved }
  const read = () => { try { const k = JSON.parse(store.getItem(KEY) || 'null'); return k?.client === client ? k : null; } catch { return null; } };
  const keep = (k) => { kept = k; try { if (k) store.setItem(KEY, JSON.stringify(k)); else store.removeItem(KEY); stored = !!k; } catch { stored = false; } };
  /** What another tab did meanwhile holds here too: signed in anew, renewed, signed out. */
  const sync = () => { const k = read(); if (k || stored) { kept = k; stored = !!k; } };
  const go = (s) => { step = s && { at: now(), ...s }; try { if (step) tab.setItem(STEP, JSON.stringify(step)); else tab.removeItem(STEP); } catch { /* for this page only */ } };
  sync();
  try { const s = JSON.parse(tab.getItem(STEP) || 'null'); if (s && now() - s.at < STEP_MS) step = s; } catch { /* asks for another code */ }

  async function ask(what, body, wait = waitMs) {
    let r, answer;
    try {
      r = await get(url, { method: 'POST', headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${what}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(wait) });
      const text = await r.text(); try { answer = JSON.parse(text); } catch { answer = {}; }      // (some answers are empty)
    } catch { throw fail('line'); }
    if (r.ok) return answer;
    let type = String(answer.__type || '').split('#').at(-1);
    if (type === 'NotAuthorizedException' && /deleted/i.test(answer.message)) type = 'UserNotFoundException';      // (a renewal says it in words only)
    if (type === 'NotAuthorizedException' && /temporarily locked|attempts exceeded/i.test(answer.message)) type = 'TooManyFailedAttemptsException';      // (five wrong codes, perhaps somebody else's: for some seconds, later minutes, the right one is refused too, and stays good)
    if (type === 'UserLambdaValidationException' && /^(CustomMessage|PreAuthentication).*slow/.test(answer.message)) type = /slow today/.test(answer.message) ? 'DayFull' : 'TooManyRequestsException';      // (so many codes for one address: few.mjs)
    if (type === 'ForbiddenException' && answer.message === 'stopped') type = 'SignUpsStoppedException';      // (turned away before the pool, which keeps the words only: signup.tf)
    throw Object.assign(fail(type === 'InvalidParameterException' && /nickname/i.test(answer.message) ? 'name-bad' : WHY[type] || (type ? 'ours' : 'line')), { type });
  }
  function signed(result) {
    if (!result?.IdToken) throw fail('code');
    const c = claims(result.IdToken);
    keep({ client, id: result.IdToken, access: result.AccessToken, refresh: result.RefreshToken || kept?.refresh, until: (c.exp || 0) * 1000, name: c.nickname || '' });
    go(null);
  }
  /** The name typed now, not the one of an earlier sign-up that was never finished (perhaps somebody else's). Refused: the next window has it in its field, and says why when it is refused again. */
  async function named(result) { const name = step?.name; signed(result); wanted = null; if (name && kept.name !== name) await members.rename(name).catch(() => { if (kept && kept.name !== name) wanted = { name, old: kept.name, sub: claims(kept.id).sub }; }); }
  const gone = (e) => ['NotAuthorizedException', 'UserNotFoundException'].includes(e.type);
  const begin = async (email, session) => {
    const a = await ask('InitiateAuth', { ClientId: client, AuthFlow: 'USER_AUTH', AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: 'EMAIL_OTP' }, ...(session && { Session: session }) }, LONG);
    if (!a.AuthenticationResult && a.ChallengeName !== 'EMAIL_OTP') throw fail('mail');      // (no code was sent)
    return a;
  };
  function renew() {
    const { refresh } = kept;
    return renewing ||= ask('InitiateAuth', { ClientId: client, AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: refresh } })
      .then((a) => { sync(); if (kept?.refresh === refresh) signed(a.AuthenticationResult); })      // (signed out, or somebody else in, meanwhile)
      .finally(() => { renewing = null; });
  }
  const clean = (email) => String(email).trim().toLowerCase();

  const members = {
    get waiting() { return step && now() - step.at < STEP_MS ? step.email : null; },
    get now() { sync(); return kept ? { name: kept.name } : null; },
    get wanted() { const n = members.now; return wanted && n?.name === wanted.old && claims(kept.id).sub === wanted.sub ? wanted.name : null; },
    content() { wanted = null; },
    async join(email, name) {
      const to = clean(email);
      try {
        const a = await ask('SignUp', { ClientId: client, Username: to, UserAttributes: [{ Name: 'email', Value: to }, { Name: 'nickname', Value: name }] }, LONG);
        go({ email: to, name, kind: 'new', session: a.Session });
      } catch (e) {
        if (e.why !== 'taken') throw e;
        // (somebody who never typed the first code: another one. A real member is told to sign in)
        try { await ask('ResendConfirmationCode', { ClientId: client, Username: to }, LONG); } catch (x) { throw x.type === 'CodeDeliveryFailureException' || ['slow', 'line', 'ours', 'closed'].includes(x.why) ? x : e; }
        go({ email: to, name, kind: 'new', session: null });
      }
    },
    async signIn(email) {
      const to = clean(email);
      try { const a = await begin(to); go({ email: to, kind: 'in', session: a.Session }); } catch (e) {
        if (e.why !== 'unconfirmed') throw e;
        await ask('ResendConfirmationCode', { ClientId: client, Username: to }, LONG).catch((x) => { throw x.why === 'closed' ? fail('unfinished') : x; }); go({ email: to, kind: 'new', session: null });
      }
    },
    /** → true: signed in; false: another code was sent (the first one had proved the address without signing in) */
    async code(text) {
      const code = String(text).replace(/\D/g, '');
      if (!step) throw fail('old-code');
      if (step.kind === 'new') {
        const { email } = step, confirm = (session) => ask('ConfirmSignUp', { ClientId: client, Username: email, ConfirmationCode: code, ...(session && { Session: session }) }, LONG);
        // (the code outlives its session; and an address that is proved already, its answer lost on the way, needs no proof again)
        if (!step.proof) {
          let a; try { a = await confirm(step.session); } catch (e) { if (e.type !== 'NotAuthorizedException') throw e; a = step.session ? await confirm().catch((x) => { if (x.type !== 'NotAuthorizedException') throw x; return {}; }) : {}; }
          go({ ...step, proof: true, session: a.Session || null });
        }
        let b; try { b = await begin(email, step.session); } catch (e) { if (!step.session || e.type !== 'NotAuthorizedException') throw e; b = await begin(email); }
        if (b.AuthenticationResult) { await named(b.AuthenticationResult); return true; }
        go({ email, name: step.name, kind: 'in', session: b.Session }); return false;
      }
      try {
        const a = await ask('RespondToAuthChallenge', { ClientId: client, ChallengeName: 'EMAIL_OTP', Session: step.session, ChallengeResponses: { USERNAME: step.email, EMAIL_OTP_CODE: code } }, LONG);      // (the pool sets a new password first, proved.mjs)
        if (!a.AuthenticationResult) { go({ ...step, session: a.Session || step.session }); throw fail('code'); }
        await named(a.AuthenticationResult); return true;
      } catch (e) { if (e.type === 'NotAuthorizedException') go(null); throw e; }
    },
    async session(anew = false) {
      sync();
      if (!kept) return null;
      if (!anew && kept.until - now() > FRESH_MS) return kept.id;
      const { refresh } = kept;
      try { await renew(); } catch (e) {
        if (gone(e)) { deleted = e.type === 'UserNotFoundException'; sync(); if (!kept || kept.refresh === refresh) keep(null); else return members.session(anew); }      // (not the one another tab has signed in with since)
        else if (!anew && kept && kept.until > now()) return kept.id; else if (kept) throw e;
      }
      return kept ? kept.id : null;
    },
    async rename(name) {
      if (!await members.session()) throw fail('old-code');
      const put = () => ask('UpdateUserAttributes', { AccessToken: kept.access, UserAttributes: [{ Name: 'nickname', Value: name }] });
      try { await put(); } catch (e) { if (!gone(e)) throw e; if (!await members.session(true)) throw fail('old-code'); await put(); }
      wanted = null; keep({ ...kept, name, until: 0 });      // (the session has the old name until it is renewed)
      await members.session();
    },
    signOut() { const k = kept; keep(null); if (k?.refresh) ask('RevokeToken', { ClientId: client, Token: k.refresh }).catch(() => {}); },
    async remove() {
      deleted = false;
      if (!await members.session()) { if (deleted) return; throw fail('old-code'); }
      const drop = () => ask('DeleteUser', { AccessToken: kept.access }).catch((e) => { if (e.type !== 'UserNotFoundException') throw e; });      // (deleted elsewhere already)
      try { await drop(); } catch (e) { if (!gone(e)) throw e; if (!await members.session(true)) { if (deleted) return; throw fail('old-code'); } const { refresh } = kept; await drop().catch((x) => { if (gone(x)) { sync(); if (kept?.refresh === refresh) keep(null); } throw x; }); }      // (refused with a new session too: that one is no good, and signing in again is the way)
      keep(null);
    },
  };
  return members;
}
