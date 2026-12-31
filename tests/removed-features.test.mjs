// Features the game no longer has must not come back through a merge: the first online rooms (their own server's address was
// built in; src/online/ is another, for the home network) and the ATC radio (tag oncesi/online-telsiz-kaldirma holds their last state). Also: settings stored by those versions still load.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter((f) => f.endsWith('.js'));
for (const f of files) {
  assert.ok(!/^audio[\\/]radio|radio-caption/.test(f), `src/${f}: removed module`);
  const s = fs.readFileSync(path.join(root, 'src', f), 'utf8');
  assert.doesNotMatch(s, /['"][^'"]*(audio\/radio|radio-caption|radio-logic)[^'"]*['"]/, `src/${f}: imports a removed module`);
  assert.doesNotMatch(s, /(from|import\() *['"](ws|[^'"\n]*\/infra\/[^'"\n]*)['"]|['"`]wss?:\/\/[^$'"`]/, `src/${f}: the page has no room server of its own, and no address of one`);
  assert.doesNotMatch(s, /Çevrimiçi|Telsiz \(ATC\)|__GK_MP_ORIGIN__/, `src/${f}: removed control`);
}

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { storedSettings, patchSettings } = await import('../src/core/settings.js');
store.set('gokyuzu.settings', JSON.stringify({ atc: true, radio: 'low', volumes: { master: 0.4, atc: 0.2 }, assist: false }));
const s = storedSettings();
assert.equal(s.volumes.master, 0.4);
assert.equal(s.assist, false);
for (const k of ['atc', 'radio']) assert.ok(!(k in s), `stored ${k} is ignored`);
assert.ok(!('atc' in s.volumes));
patchSettings({ muted: true });
assert.equal(storedSettings().volumes.master, 0.4);
console.log('PASS the first online rooms and ATC radio stay removed; older stored settings load');
