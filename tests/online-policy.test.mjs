// No live credentials, SDK, public requests or resource changes. Exercise the
// exact same list of build inputs against the JS client and Python header tool.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { relayOrigin } from '../tools/deploy/relay-origin.mjs';
import { relayAddress, inviteLink, readInvite, pastedInvite } from '../src/online/address.js';

const allowed = 'https://session-staging.example.workers.dev';
const url = new URL('https://example.com/game/?aircraft=b737&spawn=LTBA-05&token=unused#old');
assert.equal(relayAddress(url.origin, allowed), 'wss://session-staging.example.workers.dev/mp/v1');
assert.equal(relayAddress(url.origin, 'self'), 'wss://example.com/mp/v1');
assert.equal(relayAddress(url.origin, ''), '');
assert.equal(relayAddress('http://localhost:45000', allowed), 'ws://localhost:45000/mp/v1');
const link = inviteLink(url, 'tr', 'QWERTY2345');
assert.equal(link, 'https://example.com/game/?map=tr#oda=QWERTY2345');
assert.equal(readInvite(new URL(link)), 'QWERTY2345');
assert.equal(readInvite(new URL(link + 'foo')), '');
assert.equal(pastedInvite(' qwert-y2345 ', url.origin), 'QWERTY2345');
assert.equal(pastedInvite(link, url.origin), 'QWERTY2345');
for (const input of [null, '#oda=QWERTY2345', 'https://other.com/#oda=QWERTY2345', link + 'q',
  'https://me@example.com/#oda=QWERTY2345', 'https://example.com@elsewhere.com/#oda=QWERTY2345']) {
  assert.equal(pastedInvite(input, url.origin), '');
}
const bad = ['*', 'http://host.example', 'https://*.example', 'https://a.example:789',
  'https://me@a.example', 'https://a.example/mp', 'https://a.example?x=1',
  'https://a.example#flag', 'https://a.example; media-src https:', 'https://.example',
  'https://127.0.0.1', 'https://example.invalid//', 'https://example.invalid\n', 'https://-a.example'];
assert.equal(relayOrigin('staging', allowed + '/'), allowed);
assert.equal(relayOrigin('production', allowed), '');
assert.equal(relayOrigin('production', 'self'), '');
assert.equal(relayOrigin('staging'), '');
assert.equal(relayOrigin('local', 'self'), 'self');
for (const item of bad) assert.throws(() => relayOrigin('staging', item));
const script = [
  'import json, sys, headers_policy as h',
  'host, bad = json.load(sys.stdin)',
  'h.deploy_config.get = lambda k: "https://staging.example.com"',
  'assert "wss://staging.example.com/mp/v1" in h.with_relay(h.CSP, "staging", "self")',
  'for mode in ["enforce", "report-only"]:',
  '    assert h.policy_config("production", mode, 600, host) == h.policy_config("production", mode, 600)',
  '    base = h.policy_config("staging", mode, 600)',
  '    new = h.policy_config("staging", mode, 600, host + "/")',
  '    wss = host.replace("https:", "wss:") + "/mp/v1"',
  '    assert json.dumps(new).replace(" " + wss, "") == json.dumps(base)',
  '    assert json.dumps(new).count(wss) == 1',
  '    assert "connect-src \'self\' data: blob: " + wss in json.dumps(new)',
  'for value in bad:',
  '    try: h.with_relay(h.CSP, "staging", value)',
  '    except ValueError: continue',
  '    raise AssertionError(value)',
].join('\n');
const check = spawnSync('python3', ['-B', '-c', script], {
  cwd: fileURLToPath(new URL('../infra/security/', import.meta.url)), input: JSON.stringify([allowed, bad]), encoding: 'utf8',
});
if (check.error?.code === 'ENOENT') console.log('SKIP online Python CSP comparison (python3 unavailable)');
else assert.equal(check.status, 0, check.stderr);
console.log('PASS exact staging relay origin gate, production unchanged');
