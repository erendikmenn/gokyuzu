// Publish builds explicitly pin one relay origin (tools/deploy/build_dist.mjs).
// The development server and local --online launches always stay local.
// A share link contains only a fragment: it never selects a network endpoint.
import { ENDPOINT, parseCode } from './protocol.js';

export function relayAddress(origin, configured = globalThis.__GK_MP_ORIGIN__) {
  const location = new URL(origin);
  if (configured === '') return '';
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  const base = !configured || configured === 'self' || local ? location : new URL(configured);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && base === location)) return '';
  const url = new URL(ENDPOINT, base.origin);
  url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

export function inviteLink(location, map, code) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('map', map);
  url.hash = 'oda=' + code;
  return url.href;
}

export function readInvite(location) {
  const raw = new URLSearchParams(location.hash.slice(1)).get('oda');
  return parseCode(raw);
}

// Accept a pasted link without navigating to it. A URL from another site
// cannot choose the relay, import a map, change settings or run a redirect.
export function pastedInvite(value, origin) {
  if (typeof value !== 'string' || value.length > 512) return '';
  const code = parseCode(value.trim());
  if (code) return code;
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password ? readInvite(url) : '';
  } catch { return ''; }
}
