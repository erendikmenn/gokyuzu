// This is build input only. A query, invitation, room or storage value must
// never be able to select the server a browser connects to. Keep the grammar
// aligned with infra/security/headers_policy.py and tests/online-policy.test.mjs.
const EXACT = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function relayOrigin(target, value = '') {
  if (!value || (target && target !== 'local' && target !== 'staging')) return '';
  if (value === 'self') return value;
  const origin = value.replace(/\/$/, '');
  if (origin.length > 261 || !EXACT.test(origin) || new URL(origin).origin !== origin) {
    throw new Error('MP_RELAY_ORIGIN requires self or an exact lowercase HTTPS origin with no path or port');
  }
  return origin;
}
