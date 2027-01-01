// Who a player is: the session a member signed in with (Cognito's ID token, an RS256 JWT), checked on this server with the pool's
// public keys. Nothing else is asked of Cognito, so a room opens while it does not answer.
//
//   verify = createVerifier({ issuer, client })      await verify(token) → { id, name } or null; throws while the keys cannot be had
//   await verify.ready()                             fetches the keys beforehand
import { createPublicKey, verify as check } from 'node:crypto';

const AGAIN_MS = 60000, FAILED_MS = 2000, SLACK_S = 60, LONGEST = 3500;
const part = (s) => JSON.parse(Buffer.from(s, 'base64url').toString());

export function createVerifier({ issuer, client, fetch: get = globalThis.fetch, now = Date.now }) {
  let keys = new Map(), askedAt = -Infinity, asking = null, failed = false;
  async function load() {
    const r = await get(`${issuer}/.well-known/jwks.json`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`keys: ${r.status}`);
    keys = new Map((await r.json()).keys.filter((k) => k.kty === 'RSA').map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
  }
  const fetchKeys = () => (asking ||= (askedAt = now(), load().then(() => { failed = false; }, (e) => { failed = true; askedAt = now() - AGAIN_MS + FAILED_MS; console.error('[online] auth:', e.message); }).finally(() => { asking = null; })));
  async function key(kid) {
    // (an unknown key: the pool has changed them. Once a minute, or anybody could make this server ask without end)
    if (!keys.has(kid) && (asking || now() - askedAt > AGAIN_MS)) await fetchKeys();
    if (!keys.has(kid) && failed) throw new Error('keys');      // (it may well be a good session: nobody is signed out for this)
    return keys.get(kid);
  }
  const verify = async (token) => {
    if (typeof token !== 'string' || token.length > LONGEST) return null;
    const [head, body, sign, more] = token.split('.');
    if (!sign || more !== undefined) return null;
    let h; try { h = part(head); } catch { return null; }
    if (h?.alg !== 'RS256' || typeof h.kid !== 'string') return null;
    const k = await key(h.kid);
    try {
      if (!k || !check('RSA-SHA256', Buffer.from(`${head}.${body}`), k, Buffer.from(sign, 'base64url'))) return null;
      const c = part(body), t = now() / 1000;
      if (c.iss !== issuer || c.aud !== client || c.token_use !== 'id' || !(c.exp > t - SLACK_S) || typeof c.sub !== 'string') return null;
      return { id: c.sub, name: typeof c.nickname === 'string' ? c.nickname : '' };
    } catch { return null; }
  };
  verify.ready = fetchKeys;
  return verify;
}
