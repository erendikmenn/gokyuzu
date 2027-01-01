// A stand-in for the members' pool (Amazon Cognito) with the calls src/online/member.js makes, for the tests and for a look at the sign-in
// windows without an account at Amazon. Codes are kept in `mails` instead of being sent. Not a security model of the real one.
import { createSign, generateKeyPairSync, randomUUID } from 'node:crypto';

export function fakePool({ issuer, client = 'app', now = Date.now }) {
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 }), users = new Map(), mails = [], sessions = new Map(), refresh = new Map(), access = new Map(), calls = [];
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const no = (type, message = type) => { throw Object.assign(new Error(message), { type }); };
  const mail = (to, digits) => { const code = String(mails.length + 1).padStart(digits, '7'); mails.push({ to, code }); return code; };
  const tokens = (u, again) => {
    const text = `${b64({ alg: 'RS256', kid: 'a' })}.${b64({ iss: issuer, aud: client, token_use: 'id', sub: u.sub, nickname: u.nickname, email: u.email, exp: Math.floor(now() / 1000) + 3600 })}`;
    const a = randomUUID(), r = again || randomUUID(); access.set(a, { u, until: now() + 3600e3 }); refresh.set(r, u);
    return { AuthenticationResult: { IdToken: `${text}.${createSign('RSA-SHA256').update(text).sign(key.privateKey).toString('base64url')}`, AccessToken: a, ...(!again && { RefreshToken: r }) } };
  };
  const open = (o) => { const s = randomUUID(); sessions.set(s, { ...o, until: now() + 15 * 60e3 }); return s; };
  const live = (s) => { const o = sessions.get(s); if (!o || o.until < now()) no('NotAuthorizedException'); return o; };
  const holder = (b) => { const a = access.get(b.AccessToken); if (!a || a.until <= now()) no('NotAuthorizedException'); return users.get(a.u.email) === a.u ? a.u : no('UserNotFoundException'); };
  const attrs = (list) => Object.fromEntries(list.map((a) => [a.Name, a.Value]));
  const does = {
    SignUp(b) { if (users.has(b.Username)) no('UsernameExistsException'); const u = { sub: randomUUID(), ...attrs(b.UserAttributes), confirmed: false, code: mail(b.Username, 6) }; users.set(b.Username, u); return { Session: open({ u }) }; },
    ResendConfirmationCode(b) { const u = users.get(b.Username); if (!u || u.confirmed) no('InvalidParameterException'); u.code = mail(b.Username, 6); return {}; },
    ConfirmSignUp(b) { const u = users.get(b.Username); if (b.Session) live(b.Session); if (u?.confirmed) no('NotAuthorizedException'); if (!u || u.code !== b.ConfirmationCode) no('CodeMismatchException'); u.confirmed = true; return { Session: b.Session ? open({ u, proved: true }) : undefined }; },
    InitiateAuth(b) {
      if (b.AuthFlow === 'REFRESH_TOKEN_AUTH') { const u = refresh.get(b.AuthParameters.REFRESH_TOKEN); return !u ? no('NotAuthorizedException') : users.get(u.email) !== u ? no('NotAuthorizedException', 'The user has been deleted for the associated refresh token') : tokens(u, b.AuthParameters.REFRESH_TOKEN); }
      const u = users.get(b.AuthParameters.USERNAME); if (!u) no('UserNotFoundException'); if (!u.confirmed) no('UserNotConfirmedException');
      if (b.Session) { const s = live(b.Session); sessions.delete(b.Session); if (s.proved) return tokens(u); }
      return { ChallengeName: 'EMAIL_OTP', Session: open({ u, otp: mail(u.email, 8) }) };
    },
    RespondToAuthChallenge(b) { const s = live(b.Session); if (s.otp !== b.ChallengeResponses.EMAIL_OTP_CODE) no('CodeMismatchException'); sessions.delete(b.Session); return tokens(s.u); },
    UpdateUserAttributes(b) { Object.assign(holder(b), attrs(b.UserAttributes)); return {}; },
    RevokeToken(b) { refresh.delete(b.Token); return {}; },
    DeleteUser(b) { const u = holder(b); users.delete(u.email); return {}; },
  };
  return {
    users, mails, refresh, calls, keys: () => ({ keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'a', alg: 'RS256', use: 'sig' }] }),
    /** One call → { status, body } */
    call(target, body) { const what = String(target).split('.').at(-1); calls.push(what); try { if (body.ClientId !== undefined && body.ClientId !== client) no('ResourceNotFoundException'); return { status: 200, body: does[what](body) }; } catch (e) { if (!e.type) throw e; return { status: 400, body: { __type: e.type, message: e.message } }; } },
  };
}
